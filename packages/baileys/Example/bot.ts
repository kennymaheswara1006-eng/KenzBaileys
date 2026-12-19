import readline from 'readline'
import P from 'pino'
import {
	DEFAULT_CONNECTION_CONFIG,
	fetchLatestBaileysVersion,
	makeCacheableSignalKeyStore,
	makeConnectionManager,
	makeMessageHandler,
	normalizePhoneNumber,
	useMultiFileAuthState,
	type WAVersion
} from '../src'

const logger = P({ level: process.env.LOG_LEVEL ?? 'info' })

const ask = (text: string) =>
	new Promise<string>(resolve => {
		const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
		rl.question(text, answer => {
			rl.close()
			resolve(answer)
		})
	})

/** the version lookup is a network call; never let it hold up the connection */
const latestVersion = async (): Promise<WAVersion> => {
	const fallback = DEFAULT_CONNECTION_CONFIG.version
	const lookup = fetchLatestBaileysVersion().then(r => r.version)
	const timeout = new Promise<WAVersion>(resolve => setTimeout(() => resolve(fallback), 4000))
	return Promise.race([lookup, timeout]).catch(() => fallback)
}

const main = async () => {
	const { state, saveCreds } = await useMultiFileAuthState('auth_bot')

	// start the version lookup while the phone number is typed
	const versionPromise = latestVersion()

	let phoneNumber: string | undefined
	if (!state.creds.registered) {
		// asked before connecting, so the code can be requested the moment WhatsApp is ready
		phoneNumber = normalizePhoneNumber(process.env.PAIR_NUMBER ?? (await ask('Nomor WhatsApp (kode negara, tanpa +): ')))
	}

	const manager = makeConnectionManager({
		config: {
			version: await versionPromise,
			logger,
			auth: {
				creds: state.creds,
				keys: makeCacheableSignalKeyStore(state.keys, logger)
			}
		},
		saveCreds,
		phoneNumber
	})

	manager
		.on('pairing-code', ({ formatted }) => {
			console.log(`\nKode pairing: ${formatted}`)
			console.log('WhatsApp > Perangkat tertaut > Tautkan perangkat > Tautkan dengan nomor telepon\n')
		})
		.on('paired', () => logger.info('device paired, restarting the connection'))
		.on('open', () => logger.info({ me: manager.sock.user?.id }, 'connected'))
		.on('close', ({ statusCode }) => logger.warn({ statusCode }, 'connection closed'))
		.on('reconnecting', ({ attempt, delayMs }) => logger.info({ attempt, delayMs }, 'reconnecting'))
		.on('fatal', ({ reason }) => {
			logger.error({ reason }, 'cannot reconnect')
			if (reason === 'logged-out') {
				logger.error('session ended. Delete the auth_bot folder and pair again.')
			}

			process.exit(1)
		})

	const handler = makeMessageHandler(manager.sock, { logger })
		.setPollSource(async key => manager.getCachedMessage(key))
		.use(async (ctx, next) => {
			logger.info({ kind: ctx.kind, chat: ctx.chatId, from: ctx.sender, text: ctx.text.slice(0, 80) }, 'message')
			await next()
		})
		.command('ping', async ctx => {
			await ctx.reply({ text: 'pong' })
		})
		.command(['id', 'whoami'], async ctx => {
			await ctx.reply({ text: `chat: ${ctx.chatId}\npengirim: ${ctx.sender}\ntipe: ${ctx.kind}` })
		})
		.command('echo', async ctx => {
			await ctx.reply({ text: ctx.command?.argText || 'tulis sesuatu setelah !echo' })
		})
		.on('image', async ctx => {
			const media = ctx.media
			if (media && ctx.command?.name === 'info') {
				await ctx.reply({ text: `gambar ${media.width}x${media.height}, ${media.fileLength ?? '?'} byte` })
			}
		})
		.on('poll', ctx => {
			logger.info({ poll: ctx.poll }, 'poll created')
		})
		.on('undecryptable', ctx => {
			logger.warn({ id: ctx.id, chat: ctx.chatId }, 'could not decrypt, waiting for the sender to retry')
		})
		.onEvent('poll.vote', ({ key, votes }) => logger.info({ key, votes }, 'poll vote'))
		.onEvent('error', err => logger.error({ err }, 'handler error'))
		.start()

	process.on('unhandledRejection', err => logger.error({ err }, 'unhandled rejection'))
	process.on('SIGINT', () => {
		handler.stop()
		void manager.stop().finally(() => process.exit(0))
	})

	manager.start()
}

void main()
