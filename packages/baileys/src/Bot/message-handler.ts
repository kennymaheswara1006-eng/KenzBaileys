import { LRUCache } from 'lru-cache'
import type makeWASocket from '../Socket/index'
import type { AnyMessageContent, BaileysEventMap, MiscMessageGenerationOptions, WAMessage, WAMessageKey } from '../Types'
import { getAggregateVotesInPollMessage, downloadMediaMessage } from '../Utils/messages'
import type { ILogger } from '../Utils/logger'
import { jidNormalizedUser } from '../WABinary'
import { type MessageKind, type ParsedContent, type ParsedMessage, parseMessage } from './message-parser'

export type BotSocket = ReturnType<typeof makeWASocket>

export type ParsedCommand = {
	prefix: string
	name: string
	args: string[]
	/** everything after the command name, untouched */
	argText: string
}

export type MessageContext = ParsedMessage & {
	sock: BotSocket
	command: ParsedCommand | undefined
	/** scratch space shared by the middleware and handlers of this one message */
	state: Map<string, unknown>
	/** replies quoting the message. Pass `{ quoted: false }`-style options through `options`. */
	reply: (content: AnyMessageContent, options?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>
	/** sends content to the same chat without quoting */
	send: (content: AnyMessageContent, options?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>
	react: (emoji: string) => Promise<WAMessage | undefined>
	markRead: () => Promise<void>
	/** shows "typing..." in the chat */
	typing: () => Promise<void>
	/** downloads this message's media, or the quoted message's media with `{ quoted: true }` */
	download: (opts?: { quoted?: boolean }) => Promise<Buffer>
}

export type Next = () => Promise<void>
export type Middleware = (ctx: MessageContext, next: Next) => Promise<void> | void
export type MessageListener = (ctx: MessageContext) => Promise<void> | void

export type PollVoteEvent = {
	key: WAMessageKey
	/** option name -> voters */
	votes: { name: string; voters: string[] }[]
}

export type HandlerEvents = {
	'poll.vote': (event: PollVoteEvent) => void
	reaction: (event: BaileysEventMap['messages.reaction'][number]) => void
	delete: (event: BaileysEventMap['messages.delete']) => void
	call: (event: BaileysEventMap['call'][number]) => void
	error: (error: unknown, ctx?: MessageContext) => void
}

export type MessageHandlerOptions = {
	logger?: ILogger
	/** command prefixes. Default `['!', '/', '.']`. Use `['']` to accept bare words as commands. */
	prefixes?: string[]
	/** handle messages sent by this account too. Default false. */
	includeOwn?: boolean
	/** handle `append` upserts (history and messages synced from other devices), not just live `notify` ones. Default false. */
	includeAppend?: boolean
	/** skip status@broadcast posts. Default true. */
	ignoreStatus?: boolean
	/** skip messages older than this many seconds, for example the backlog after a long outage. Default: no limit. */
	maxMessageAgeSec?: number
	/** a handler that runs longer than this stops blocking its chat queue. Default 60000. */
	handlerTimeoutMs?: number
	/** size of the already-handled ids cache. Default 5000. */
	dedupeSize?: number
}

type CommandEntry = { names: string[]; listener: MessageListener }

const toError = (e: unknown) => (e instanceof Error ? e : new Error(String(e)))

const withTimeout = async <T>(work: Promise<T>, ms: number, label: string): Promise<T> => {
	let timer: NodeJS.Timeout | undefined
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)
	})
	try {
		return await Promise.race([work, timeout])
	} finally {
		clearTimeout(timer)
	}
}

export const parseCommand = (text: string, prefixes: string[]): ParsedCommand | undefined => {
	const trimmed = text.trimStart()
	for (const prefix of prefixes) {
		if (!trimmed.startsWith(prefix)) {
			continue
		}

		const rest = trimmed.slice(prefix.length)
		const match = /^(\S+)(?:\s+([\s\S]*))?$/.exec(rest)
		if (!match?.[1]) {
			continue
		}

		const argText = (match[2] ?? '').trim()
		return {
			prefix,
			name: match[1].toLowerCase(),
			args: argText ? argText.split(/\s+/) : [],
			argText
		}
	}
}

/**
 * Receives every message the socket gets, parses it, and runs it through your middleware and
 * listeners. Messages of one chat run one after another so replies stay in order; different
 * chats run in parallel. A throwing listener never stops the others or the socket.
 */
export const makeMessageHandler = (sock: BotSocket, options: MessageHandlerOptions = {}) => {
	const logger = options.logger ?? sock.logger
	const prefixes = options.prefixes ?? ['!', '/', '.']
	const includeOwn = options.includeOwn ?? false
	const includeAppend = options.includeAppend ?? false
	const ignoreStatus = options.ignoreStatus ?? true
	const handlerTimeoutMs = options.handlerTimeoutMs ?? 60_000

	const middleware: Middleware[] = []
	const kindListeners = new Map<MessageKind | 'message', MessageListener[]>()
	const commands: CommandEntry[] = []
	const eventListeners: { [K in keyof HandlerEvents]?: HandlerEvents[K][] } = {}
	const chatQueues = new Map<string, Promise<void>>()
	const handled = new LRUCache<string, true>({ max: options.dedupeSize ?? 5000, ttl: 10 * 60_000 })

	let started = false
	let pollSource: ((key: WAMessageKey) => Promise<WAMessage['message'] | undefined>) | undefined

	const emit = <K extends keyof HandlerEvents>(name: K, ...args: Parameters<HandlerEvents[K]>) => {
		const list = eventListeners[name] as ((...a: Parameters<HandlerEvents[K]>) => void)[] | undefined
		for (const fn of list ?? []) {
			try {
				fn(...args)
			} catch (err) {
				logger.error({ err, event: name }, 'event listener threw')
			}
		}
	}

	const reportError = (err: unknown, ctx?: MessageContext) => {
		const hasListener = !!eventListeners.error?.length
		if (hasListener) {
			emit('error', err, ctx)
		} else {
			logger.error({ err: toError(err), msgId: ctx?.id, kind: ctx?.kind }, 'message handler failed')
		}
	}

	const buildContext = (parsed: ParsedMessage): MessageContext => {
		const msg = parsed.raw
		const send: MessageContext['send'] = (content, opts) => sock.sendMessage(parsed.chatId, content, opts)
		const ctx: MessageContext = {
			...parsed,
			sock,
			command: parsed.text ? parseCommand(parsed.text, prefixes) : undefined,
			state: new Map(),
			send,
			reply: (content, opts) => sock.sendMessage(parsed.chatId, content, { quoted: msg, ...opts }),
			react: emoji => sock.sendMessage(parsed.chatId, { react: { text: emoji, key: msg.key } }),
			markRead: async () => {
				await sock.readMessages([msg.key])
			},
			typing: () => sock.sendPresenceUpdate('composing', parsed.chatId),
			download: async opts => {
				let target: WAMessage = msg
				if (opts?.quoted) {
					const q = parsed.quoted
					if (!q?.content) {
						throw new Error('message has no quoted message to download')
					}

					target = {
						key: { remoteJid: parsed.chatId, id: q.id ?? '', fromMe: false, participant: q.sender },
						message: q.content
					}
				}

				return downloadMediaMessage(target, 'buffer', {}, { logger: sock.logger, reuploadRequest: sock.updateMediaMessage })
			}
		}
		return ctx
	}

	const dispatch = async (ctx: MessageContext) => {
		const run = async (listener: MessageListener) => {
			try {
				await withTimeout(Promise.resolve(listener(ctx)), handlerTimeoutMs, 'message listener')
			} catch (err) {
				reportError(err, ctx)
			}
		}

		for (const l of kindListeners.get('message') ?? []) {
			await run(l)
		}

		for (const l of kindListeners.get(ctx.kind) ?? []) {
			await run(l)
		}

		if (ctx.command) {
			for (const entry of commands) {
				if (entry.names.includes(ctx.command.name)) {
					await run(entry.listener)
				}
			}
		}
	}

	const runPipeline = async (ctx: MessageContext) => {
		let index = -1
		const step = async (i: number): Promise<void> => {
			if (i <= index) {
				throw new Error('next() called more than once in a middleware')
			}

			index = i
			const mw = middleware[i]
			if (!mw) {
				await dispatch(ctx)
				return
			}

			await mw(ctx, () => step(i + 1))
		}

		try {
			await withTimeout(step(0), handlerTimeoutMs, 'middleware chain')
		} catch (err) {
			reportError(err, ctx)
		}
	}

	const enqueue = (chatId: string, job: () => Promise<void>) => {
		const previous = chatQueues.get(chatId) ?? Promise.resolve()
		const next = previous.then(job, job).finally(() => {
			if (chatQueues.get(chatId) === next) {
				chatQueues.delete(chatId)
			}
		})
		chatQueues.set(chatId, next)
	}

	/** Parses and queues one raw message. `start()` calls this for you; it is public for replaying stored messages. */
	const handle = (msg: WAMessage) => {
		if (!msg.key?.remoteJid) {
			return
		}

		let parsed: ParsedMessage
		try {
			parsed = parseMessage(msg, { meId: sock.user?.id, meLid: sock.user?.lid })
		} catch (err) {
			reportError(err)
			return
		}

		if (parsed.fromMe && !includeOwn) {
			return
		}

		if (parsed.isStatus && ignoreStatus) {
			return
		}

		if (options.maxMessageAgeSec && parsed.timestamp) {
			if (Date.now() / 1000 - parsed.timestamp > options.maxMessageAgeSec) {
				return
			}
		}

		// an undecryptable message is retried by WhatsApp under the same id, so it must not be marked as handled
		const dedupeKey = `${parsed.chatId}:${parsed.id}:${parsed.fromMe ? 1 : 0}:${parsed.kind === 'edit' ? 'e' + parsed.timestamp : ''}`
		if (!parsed.undecryptable) {
			if (handled.has(dedupeKey)) {
				return
			}

			handled.set(dedupeKey, true)
		}

		enqueue(parsed.chatId, () => runPipeline(buildContext(parsed)))
	}

	const onUpsert = ({ messages, type }: BaileysEventMap['messages.upsert']) => {
		if (type !== 'notify' && !includeAppend) {
			return
		}

		for (const msg of messages) {
			handle(msg)
		}
	}

	const onUpdate = (updates: BaileysEventMap['messages.update']) => {
		for (const { key, update } of updates) {
			if (!update.pollUpdates?.length) {
				continue
			}

			// the poll itself is needed to map hashed votes back to option names
			void (async () => {
				try {
					const original = await pollSource?.(key)
					if (!original) {
						return
					}

					const votes = getAggregateVotesInPollMessage(
						{ message: original, pollUpdates: update.pollUpdates },
						sock.user?.id ? jidNormalizedUser(sock.user.id) : undefined
					)
					emit('poll.vote', { key, votes: votes.map(v => ({ name: v.name, voters: v.voters })) })
				} catch (err) {
					reportError(err)
				}
			})()
		}
	}

	const onReaction = (list: BaileysEventMap['messages.reaction']) => {
		for (const r of list) {
			emit('reaction', r)
		}
	}

	const onDelete = (event: BaileysEventMap['messages.delete']) => emit('delete', event)

	const onCall = (calls: BaileysEventMap['call']) => {
		for (const c of calls) {
			emit('call', c)
		}
	}

	return {
		/** add a middleware; they run in the order added and must call `next()` to continue */
		use(mw: Middleware) {
			middleware.push(mw)
			return this
		},
		/** listen for one kind of message, or `'message'` for every message */
		on(kind: MessageKind | 'message', listener: MessageListener) {
			const list = kindListeners.get(kind) ?? []
			list.push(listener)
			kindListeners.set(kind, list)
			return this
		},
		/** run `listener` when a message starts with a prefix followed by one of `names` */
		command(names: string | string[], listener: MessageListener) {
			commands.push({ names: (Array.isArray(names) ? names : [names]).map(n => n.toLowerCase()), listener })
			return this
		},
		onEvent<K extends keyof HandlerEvents>(name: K, listener: HandlerEvents[K]) {
			const list = (eventListeners[name] ?? []) as HandlerEvents[K][]
			list.push(listener)
			eventListeners[name] = list as never
			return this
		},
		/**
		 * Lets poll votes be mapped to option names. Give it a lookup that returns the poll creation
		 * message for a key, for example from the message cache of the connection manager.
		 */
		setPollSource(fn: (key: WAMessageKey) => Promise<WAMessage['message'] | undefined>) {
			pollSource = fn
			return this
		},
		handle,
		start() {
			if (started) {
				return this
			}

			started = true
			sock.ev.on('messages.upsert', onUpsert)
			sock.ev.on('messages.update', onUpdate)
			sock.ev.on('messages.reaction', onReaction)
			sock.ev.on('messages.delete', onDelete)
			sock.ev.on('call', onCall)
			return this
		},
		stop() {
			if (!started) {
				return this
			}

			started = false
			sock.ev.off('messages.upsert', onUpsert)
			sock.ev.off('messages.update', onUpdate)
			sock.ev.off('messages.reaction', onReaction)
			sock.ev.off('messages.delete', onDelete)
			sock.ev.off('call', onCall)
			return this
		}
	}
}

export type MessageHandler = ReturnType<typeof makeMessageHandler>
export type { ParsedContent }
