import { LRUCache } from 'lru-cache';
import { getAggregateVotesInPollMessage, downloadMediaMessage } from '../Utils/messages.js';
import { jidNormalizedUser } from '../WABinary/index.js';
import { parseMessage } from './message-parser.js';
const toError = (e) => (e instanceof Error ? e : new Error(String(e)));
const withTimeout = async (work, ms, label) => {
    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    });
    try {
        return await Promise.race([work, timeout]);
    }
    finally {
        clearTimeout(timer);
    }
};
export const parseCommand = (text, prefixes) => {
    const trimmed = text.trimStart();
    for (const prefix of prefixes) {
        if (!trimmed.startsWith(prefix)) {
            continue;
        }
        const rest = trimmed.slice(prefix.length);
        const match = /^(\S+)(?:\s+([\s\S]*))?$/.exec(rest);
        if (!match?.[1]) {
            continue;
        }
        const argText = (match[2] ?? '').trim();
        return {
            prefix,
            name: match[1].toLowerCase(),
            args: argText ? argText.split(/\s+/) : [],
            argText
        };
    }
};
/**
 * Receives every message the socket gets, parses it, and runs it through your middleware and
 * listeners. Messages of one chat run one after another so replies stay in order; different
 * chats run in parallel. A throwing listener never stops the others or the socket.
 */
export const makeMessageHandler = (sock, options = {}) => {
    const logger = options.logger ?? sock.logger;
    const prefixes = options.prefixes ?? ['!', '/', '.'];
    const includeOwn = options.includeOwn ?? false;
    const includeAppend = options.includeAppend ?? false;
    const ignoreStatus = options.ignoreStatus ?? true;
    const handlerTimeoutMs = options.handlerTimeoutMs ?? 60000;
    const middleware = [];
    const kindListeners = new Map();
    const commands = [];
    const eventListeners = {};
    const chatQueues = new Map();
    const handled = new LRUCache({ max: options.dedupeSize ?? 5000, ttl: 10 * 60000 });
    let started = false;
    let pollSource;
    const emit = (name, ...args) => {
        const list = eventListeners[name];
        for (const fn of list ?? []) {
            try {
                fn(...args);
            }
            catch (err) {
                logger.error({ err, event: name }, 'event listener threw');
            }
        }
    };
    const reportError = (err, ctx) => {
        const hasListener = !!eventListeners.error?.length;
        if (hasListener) {
            emit('error', err, ctx);
        }
        else {
            logger.error({ err: toError(err), msgId: ctx?.id, kind: ctx?.kind }, 'message handler failed');
        }
    };
    const buildContext = (parsed) => {
        const msg = parsed.raw;
        const send = (content, opts) => sock.sendMessage(parsed.chatId, content, opts);
        const ctx = {
            ...parsed,
            sock,
            command: parsed.text ? parseCommand(parsed.text, prefixes) : undefined,
            state: new Map(),
            send,
            reply: (content, opts) => sock.sendMessage(parsed.chatId, content, { quoted: msg, ...opts }),
            react: emoji => sock.sendMessage(parsed.chatId, { react: { text: emoji, key: msg.key } }),
            markRead: async () => {
                await sock.readMessages([msg.key]);
            },
            typing: () => sock.sendPresenceUpdate('composing', parsed.chatId),
            download: async (opts) => {
                let target = msg;
                if (opts?.quoted) {
                    const q = parsed.quoted;
                    if (!q?.content) {
                        throw new Error('message has no quoted message to download');
                    }
                    target = {
                        key: { remoteJid: parsed.chatId, id: q.id ?? '', fromMe: false, participant: q.sender },
                        message: q.content
                    };
                }
                return downloadMediaMessage(target, 'buffer', {}, { logger: sock.logger, reuploadRequest: sock.updateMediaMessage });
            }
        };
        return ctx;
    };
    const dispatch = async (ctx) => {
        const run = async (listener) => {
            try {
                await withTimeout(Promise.resolve(listener(ctx)), handlerTimeoutMs, 'message listener');
            }
            catch (err) {
                reportError(err, ctx);
            }
        };
        for (const l of kindListeners.get('message') ?? []) {
            await run(l);
        }
        for (const l of kindListeners.get(ctx.kind) ?? []) {
            await run(l);
        }
        if (ctx.command) {
            for (const entry of commands) {
                if (entry.names.includes(ctx.command.name)) {
                    await run(entry.listener);
                }
            }
        }
    };
    const runPipeline = async (ctx) => {
        let index = -1;
        const step = async (i) => {
            if (i <= index) {
                throw new Error('next() called more than once in a middleware');
            }
            index = i;
            const mw = middleware[i];
            if (!mw) {
                await dispatch(ctx);
                return;
            }
            await mw(ctx, () => step(i + 1));
        };
        try {
            await withTimeout(step(0), handlerTimeoutMs, 'middleware chain');
        }
        catch (err) {
            reportError(err, ctx);
        }
    };
    const enqueue = (chatId, job) => {
        const previous = chatQueues.get(chatId) ?? Promise.resolve();
        const next = previous.then(job, job).finally(() => {
            if (chatQueues.get(chatId) === next) {
                chatQueues.delete(chatId);
            }
        });
        chatQueues.set(chatId, next);
    };
    /** Parses and queues one raw message. `start()` calls this for you; it is public for replaying stored messages. */
    const handle = (msg) => {
        if (!msg.key?.remoteJid) {
            return;
        }
        let parsed;
        try {
            parsed = parseMessage(msg, { meId: sock.user?.id, meLid: sock.user?.lid });
        }
        catch (err) {
            reportError(err);
            return;
        }
        if (parsed.fromMe && !includeOwn) {
            return;
        }
        if (parsed.isStatus && ignoreStatus) {
            return;
        }
        if (options.maxMessageAgeSec && parsed.timestamp) {
            if (Date.now() / 1000 - parsed.timestamp > options.maxMessageAgeSec) {
                return;
            }
        }
        // an undecryptable message is retried by WhatsApp under the same id, so it must not be marked as handled
        const dedupeKey = `${parsed.chatId}:${parsed.id}:${parsed.fromMe ? 1 : 0}:${parsed.kind === 'edit' ? 'e' + parsed.timestamp : ''}`;
        if (!parsed.undecryptable) {
            if (handled.has(dedupeKey)) {
                return;
            }
            handled.set(dedupeKey, true);
        }
        enqueue(parsed.chatId, () => runPipeline(buildContext(parsed)));
    };
    const onUpsert = ({ messages, type }) => {
        if (type !== 'notify' && !includeAppend) {
            return;
        }
        for (const msg of messages) {
            handle(msg);
        }
    };
    const onUpdate = (updates) => {
        for (const { key, update } of updates) {
            if (!update.pollUpdates?.length) {
                continue;
            }
            // the poll itself is needed to map hashed votes back to option names
            void (async () => {
                try {
                    const original = await pollSource?.(key);
                    if (!original) {
                        return;
                    }
                    const votes = getAggregateVotesInPollMessage({ message: original, pollUpdates: update.pollUpdates }, sock.user?.id ? jidNormalizedUser(sock.user.id) : undefined);
                    emit('poll.vote', { key, votes: votes.map(v => ({ name: v.name, voters: v.voters })) });
                }
                catch (err) {
                    reportError(err);
                }
            })();
        }
    };
    const onReaction = (list) => {
        for (const r of list) {
            emit('reaction', r);
        }
    };
    const onDelete = (event) => emit('delete', event);
    const onCall = (calls) => {
        for (const c of calls) {
            emit('call', c);
        }
    };
    return {
        /** add a middleware; they run in the order added and must call `next()` to continue */
        use(mw) {
            middleware.push(mw);
            return this;
        },
        /** listen for one kind of message, or `'message'` for every message */
        on(kind, listener) {
            const list = kindListeners.get(kind) ?? [];
            list.push(listener);
            kindListeners.set(kind, list);
            return this;
        },
        /** run `listener` when a message starts with a prefix followed by one of `names` */
        command(names, listener) {
            commands.push({ names: (Array.isArray(names) ? names : [names]).map(n => n.toLowerCase()), listener });
            return this;
        },
        onEvent(name, listener) {
            const list = (eventListeners[name] ?? []);
            list.push(listener);
            eventListeners[name] = list;
            return this;
        },
        /**
         * Lets poll votes be mapped to option names. Give it a lookup that returns the poll creation
         * message for a key, for example from the message cache of the connection manager.
         */
        setPollSource(fn) {
            pollSource = fn;
            return this;
        },
        handle,
        start() {
            if (started) {
                return this;
            }
            started = true;
            sock.ev.on('messages.upsert', onUpsert);
            sock.ev.on('messages.update', onUpdate);
            sock.ev.on('messages.reaction', onReaction);
            sock.ev.on('messages.delete', onDelete);
            sock.ev.on('call', onCall);
            return this;
        },
        stop() {
            if (!started) {
                return this;
            }
            started = false;
            sock.ev.off('messages.upsert', onUpsert);
            sock.ev.off('messages.update', onUpdate);
            sock.ev.off('messages.reaction', onReaction);
            sock.ev.off('messages.delete', onDelete);
            sock.ev.off('call', onCall);
            return this;
        }
    };
};
