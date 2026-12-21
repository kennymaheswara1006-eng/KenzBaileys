import NodeCache from '@cacheable/node-cache';
import { Boom } from '@hapi/boom';
import { EventEmitter } from 'events';
import { LRUCache } from 'lru-cache';
import makeWASocket from '../Socket/index.js';
import { DisconnectReason } from '../Types/index.js';
import { delay } from '../Utils/generics.js';
const FATAL_BY_STATUS = {
    [DisconnectReason.loggedOut]: 'logged-out',
    [DisconnectReason.forbidden]: 'forbidden',
    [DisconnectReason.connectionReplaced]: 'replaced',
    [DisconnectReason.multideviceMismatch]: 'multidevice-mismatch'
};
/** Digits only, country code first. Throws a 400 Boom for numbers that WhatsApp would refuse. */
export const normalizePhoneNumber = (input) => {
    const digits = input.replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 15) {
        throw new Boom('Phone number must have 8 to 15 digits including the country code', { statusCode: 400 });
    }
    if (digits.startsWith('0')) {
        throw new Boom('Phone number must start with the country code, not 0', { statusCode: 400 });
    }
    return digits;
};
export const normalizeCustomPairingCode = (input) => {
    const code = input.replace(/[\s-]/g, '').toUpperCase();
    if (!/^[1-9A-HJ-NP-TV-Z]{8}$/.test(code)) {
        throw new Boom('Custom pairing code must be 8 characters: letters and digits, without 0, I, O and U', {
            statusCode: 400
        });
    }
    return code;
};
export const formatPairingCode = (code) => (code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code);
const messageCacheKey = (key) => `${key.remoteJid}:${key.id}`;
/**
 * Builds a socket that keeps itself connected and links with a pairing code without waiting.
 *
 * - Uses the socket's own `autoConnect: false` mode, so one socket object and its listeners
 *   survive every reconnect. Transient failures (408, 428, 500, 503, network errors) retry with
 *   capped exponential backoff and never give up. Restart-required (515, after pairing) retries at once.
 * - Stops, and emits `fatal`, only where retrying cannot help: logged out, forbidden, replaced by
 *   another client, multi-device mismatch. Hammering WhatsApp in those cases risks the account.
 * - Asks for the phone number up front, so the pairing code is requested the moment the first QR
 *   event shows the connection is ready, instead of after a prompt.
 * - Keeps recent messages and group metadata in memory so retries and sends stay fast.
 */
export const makeConnectionManager = (options) => {
    const { config } = options;
    const initialMs = options.backoff?.initialMs ?? 1000;
    const maxMs = options.backoff?.maxMs ?? 15000;
    const factor = options.backoff?.factor ?? 2;
    const jitterMs = options.backoff?.jitterMs ?? 500;
    const maxPairingRequests = options.pairing?.maxRequests ?? 5;
    const pairingRetryDelayMs = options.pairing?.retryDelayMs ?? 1500;
    const phoneNumber = options.phoneNumber ? normalizePhoneNumber(options.phoneNumber) : undefined;
    const customCode = options.pairing?.customCode ? normalizeCustomPairingCode(options.pairing.customCode) : undefined;
    const emitter = new EventEmitter();
    emitter.setMaxListeners(50);
    const messageCache = new LRUCache({
        max: options.messageCacheSize ?? 5000,
        ttl: 24 * 60 * 60000
    });
    const groupCache = new LRUCache({ max: 1000, ttl: 5 * 60000 });
    const msgRetryCounterCache = (config.msgRetryCounterCache ?? new NodeCache());
    let stopped = false;
    let fatalReason;
    let pairingRequests = 0;
    let requestedThisConnection = false;
    let closedSince;
    let watchdog;
    let lastReconnectDelay = 0;
    const stats = { opened: 0, reconnects: 0, lastOpenAt: undefined };
    const emit = (name, ...args) => emitter.emit(name, ...args);
    const raiseFatal = (reason, error) => {
        if (fatalReason) {
            return;
        }
        fatalReason = reason;
        clearInterval(watchdog);
        sock.logger.warn({ reason }, 'connection manager stopped: reconnecting cannot help');
        emit('fatal', { reason, error });
    };
    const policy = ({ statusCode, error, attempt, isLoggedIn }) => {
        if (stopped || fatalReason) {
            return false;
        }
        // sent by the server right after pairing: reconnect with the new credentials at once
        if (statusCode === DisconnectReason.restartRequired) {
            lastReconnectDelay = 0;
            emit('reconnecting', { attempt, delayMs: 0, statusCode });
            return 0;
        }
        const fatal = statusCode === undefined ? undefined : FATAL_BY_STATUS[statusCode];
        if (fatal) {
            raiseFatal(fatal, error);
            return false;
        }
        if (!isLoggedIn && !phoneNumber) {
            raiseFatal('qr-expired', error);
            return false;
        }
        if (!isLoggedIn || !sock.authState.creds.registered) {
            if (phoneNumber && pairingRequests >= maxPairingRequests) {
                raiseFatal('pairing-exhausted', error);
                return false;
            }
        }
        const base = Math.min(maxMs, initialMs * factor ** Math.min(attempt - 1, 10));
        const delayMs = base + Math.floor(Math.random() * jitterMs);
        lastReconnectDelay = delayMs;
        stats.reconnects += 1;
        emit('reconnecting', { attempt, delayMs, statusCode });
        return delayMs;
    };
    const sock = makeWASocket({
        // a longer connect timeout survives slow networks and busy servers
        connectTimeoutMs: 30000,
        keepAliveIntervalMs: 25000,
        // the bot sees new messages live; full history is a large download it rarely needs
        syncFullHistory: false,
        markOnlineOnConnect: false,
        ...config,
        msgRetryCounterCache,
        getMessage: async (key) => messageCache.get(messageCacheKey(key)) ?? (await config.getMessage?.(key)),
        cachedGroupMetadata: async (jid) => groupCache.get(jid) ?? (await config.cachedGroupMetadata?.(jid)),
        autoConnect: false,
        reconnect: policy
    });
    const log = sock.logger;
    const requestPairingCodeNow = async () => {
        if (!phoneNumber) {
            return;
        }
        for (let retry = 1; retry <= 3; retry++) {
            if (pairingRequests >= maxPairingRequests) {
                raiseFatal('pairing-exhausted');
                return;
            }
            pairingRequests += 1;
            try {
                const code = await sock.requestPairingCode(phoneNumber, customCode);
                emit('pairing-code', { code, formatted: formatPairingCode(code), phoneNumber });
                return;
            }
            catch (err) {
                log.warn({ err, retry, phoneNumber: `${phoneNumber.slice(0, 3)}***` }, 'pairing code request refused');
                // if the connection is gone, the next one asks again by itself
                const status = sock.status;
                if (status !== 'connecting' && status !== 'open') {
                    return;
                }
                await delay(pairingRetryDelayMs * retry);
            }
        }
    };
    sock.ev.on('creds.update', () => {
        if (!options.saveCreds) {
            return;
        }
        Promise.resolve(options.saveCreds()).catch(err => log.error({ err }, 'saving credentials failed'));
    });
    sock.ev.on('connection.update', update => {
        const { connection, qr, lastDisconnect, isNewLogin } = update;
        if (connection === 'connecting') {
            requestedThisConnection = false;
            closedSince = undefined;
            emit('connecting');
        }
        if (isNewLogin) {
            emit('paired');
        }
        if (connection === 'open') {
            stats.opened += 1;
            stats.lastOpenAt = Date.now();
            pairingRequests = 0;
            closedSince = undefined;
            emit('open');
        }
        if (connection === 'close') {
            requestedThisConnection = false;
            closedSince = Date.now();
            const error = lastDisconnect?.error;
            emit('close', { statusCode: error?.output?.statusCode, error });
        }
        // the QR event is the first moment WhatsApp accepts the companion hello; once per connection is enough
        if (qr && phoneNumber && !requestedThisConnection && !sock.authState.creds.registered) {
            requestedThisConnection = true;
            void requestPairingCodeNow();
        }
    });
    sock.ev.on('messages.upsert', ({ messages }) => {
        for (const m of messages) {
            if (m.message && m.key.id) {
                messageCache.set(messageCacheKey(m.key), m.message);
            }
        }
    });
    const refreshGroup = async (jid) => {
        try {
            groupCache.set(jid, await sock.groupMetadata(jid));
        }
        catch (err) {
            groupCache.delete(jid);
            log.debug({ err, jid }, 'group metadata refresh failed');
        }
    };
    sock.ev.on('groups.upsert', groups => {
        for (const g of groups) {
            groupCache.set(g.id, g);
        }
    });
    sock.ev.on('groups.update', updates => {
        for (const u of updates) {
            if (u.id) {
                void refreshGroup(u.id);
            }
        }
    });
    sock.ev.on('group-participants.update', ({ id }) => {
        void refreshGroup(id);
    });
    const connectOnce = () => {
        sock.connect().catch(err => {
            // connect() rejects when the connection ends and no reconnect follows; the policy already decided that
            log.debug({ err }, 'connect() settled with an error');
        });
    };
    return {
        sock,
        /** starts connecting and returns at once. Use `waitForOpen()` to wait for a login. */
        start() {
            if (stopped || fatalReason) {
                throw new Boom('The connection manager was stopped', { statusCode: DisconnectReason.connectionClosed });
            }
            clearInterval(watchdog);
            // a safety net: if the socket sits closed with no reconnect scheduled, start it again
            watchdog = setInterval(() => {
                if (stopped || fatalReason) {
                    return;
                }
                if (sock.status === 'closed') {
                    closedSince ?? (closedSince = Date.now());
                    if (Date.now() - closedSince > Math.max(10000, lastReconnectDelay * 2)) {
                        log.warn('socket stayed closed without a scheduled reconnect, connecting again');
                        closedSince = undefined;
                        connectOnce();
                    }
                }
            }, 10000);
            watchdog.unref();
            connectOnce();
            return this;
        },
        /** resolves when the socket is logged in, rejects after `timeoutMs` or on a fatal stop */
        waitForOpen(timeoutMs = 0) {
            return new Promise((resolve, reject) => {
                if (sock.status === 'open') {
                    resolve();
                    return;
                }
                let timer;
                const cleanup = () => {
                    clearTimeout(timer);
                    emitter.off('open', onOpen);
                    emitter.off('fatal', onFatal);
                };
                const onOpen = () => {
                    cleanup();
                    resolve();
                };
                const onFatal = (info) => {
                    cleanup();
                    reject(info.error ?? new Boom(`Connection stopped: ${info.reason}`, { statusCode: 401 }));
                };
                emitter.on('open', onOpen);
                emitter.on('fatal', onFatal);
                if (timeoutMs > 0) {
                    timer = setTimeout(() => {
                        cleanup();
                        reject(new Boom('Timed out waiting for the connection to open', { statusCode: DisconnectReason.timedOut }));
                    }, timeoutMs);
                }
            });
        },
        /** closes the connection and stays closed. `start()` is not allowed afterwards; build a new manager. */
        async stop() {
            stopped = true;
            clearInterval(watchdog);
            await sock.destroy();
        },
        /** unlinks this device from the account */
        async logout(reason) {
            stopped = true;
            clearInterval(watchdog);
            await sock.logout(reason);
        },
        on(name, listener) {
            emitter.on(name, listener);
            return this;
        },
        off(name, listener) {
            emitter.off(name, listener);
            return this;
        },
        /** a recent message by key, or undefined. Useful as a poll source for the message handler. */
        getCachedMessage(key) {
            return messageCache.get(messageCacheKey(key));
        },
        get stats() {
            return { ...stats, pairingRequests, status: sock.status, fatalReason };
        }
    };
};
