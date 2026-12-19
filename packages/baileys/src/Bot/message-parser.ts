import { proto } from 'protococktail'
import type { WAMessage, WAMessageContent } from '../Types'
import { toNumber } from '../Utils/generics'
import { getContentType, normalizeMessageContent } from '../Utils/messages'
import { isJidBroadcast, isJidGroup, isJidNewsletter, isJidStatusBroadcast, jidNormalizedUser } from '../WABinary'

/**
 * Coarse category of a message. Every message maps to exactly one kind, and anything
 * the table below does not know about becomes `unknown` instead of being dropped.
 */
export type MessageKind =
	| 'text'
	| 'image'
	| 'video'
	| 'video_note'
	| 'audio'
	| 'voice'
	| 'sticker'
	| 'document'
	| 'location'
	| 'live_location'
	| 'contact'
	| 'contacts'
	| 'poll'
	| 'poll_vote'
	| 'reaction'
	| 'button_reply'
	| 'list_reply'
	| 'template_reply'
	| 'interactive_reply'
	| 'buttons'
	| 'list'
	| 'template'
	| 'interactive'
	| 'product'
	| 'order'
	| 'payment'
	| 'group_invite'
	| 'newsletter_invite'
	| 'event'
	| 'call'
	| 'album'
	| 'sticker_pack'
	| 'pin'
	| 'keep'
	| 'status_mention'
	| 'revoke'
	| 'edit'
	| 'ephemeral_setting'
	| 'history'
	| 'protocol'
	| 'stub'
	| 'undecryptable'
	| 'unknown'

const KIND_BY_CONTENT_TYPE: Record<string, MessageKind> = {
	conversation: 'text',
	extendedTextMessage: 'text',
	imageMessage: 'image',
	videoMessage: 'video',
	ptvMessage: 'video_note',
	audioMessage: 'audio',
	stickerMessage: 'sticker',
	lottieStickerMessage: 'sticker',
	documentMessage: 'document',
	locationMessage: 'location',
	liveLocationMessage: 'live_location',
	contactMessage: 'contact',
	contactsArrayMessage: 'contacts',
	pollCreationMessage: 'poll',
	pollCreationMessageV2: 'poll',
	pollCreationMessageV3: 'poll',
	pollCreationMessageV4: 'poll',
	pollCreationMessageV5: 'poll',
	pollCreationMessageV6: 'poll',
	pollUpdateMessage: 'poll_vote',
	reactionMessage: 'reaction',
	encReactionMessage: 'reaction',
	buttonsResponseMessage: 'button_reply',
	listResponseMessage: 'list_reply',
	templateButtonReplyMessage: 'template_reply',
	interactiveResponseMessage: 'interactive_reply',
	buttonsMessage: 'buttons',
	listMessage: 'list',
	templateMessage: 'template',
	highlyStructuredMessage: 'template',
	interactiveMessage: 'interactive',
	productMessage: 'product',
	orderMessage: 'order',
	invoiceMessage: 'payment',
	sendPaymentMessage: 'payment',
	requestPaymentMessage: 'payment',
	declinePaymentRequestMessage: 'payment',
	cancelPaymentRequestMessage: 'payment',
	paymentInviteMessage: 'payment',
	groupInviteMessage: 'group_invite',
	newsletterAdminInviteMessage: 'newsletter_invite',
	eventMessage: 'event',
	eventInviteMessage: 'event',
	call: 'call',
	callLogMesssage: 'call',
	scheduledCallCreationMessage: 'call',
	scheduledCallEditMessage: 'call',
	albumMessage: 'album',
	stickerPackMessage: 'sticker_pack',
	pinInChatMessage: 'pin',
	keepInChatMessage: 'keep',
	statusMentionMessage: 'status_mention',
	groupStatusMentionMessage: 'status_mention',
	messageHistoryBundle: 'history',
	messageHistoryNotice: 'history',
	placeholderMessage: 'stub',
	protocolMessage: 'protocol'
}

export type MediaKind = 'image' | 'video' | 'audio' | 'sticker' | 'document'

export type ParsedMedia = {
	type: MediaKind
	mimetype: string | undefined
	fileName: string | undefined
	/** bytes, when the sender's client reported it */
	fileLength: number | undefined
	/** audio and video duration */
	seconds: number | undefined
	caption: string | undefined
	/** voice note */
	ptt: boolean
	/** video sent as a GIF */
	gif: boolean
	/** animated sticker */
	animated: boolean
	viewOnce: boolean
	width: number | undefined
	height: number | undefined
}

export type ParsedLocation = {
	latitude: number
	longitude: number
	name: string | undefined
	address: string | undefined
	live: boolean
}

export type ParsedContact = { displayName: string | undefined; vcard: string | undefined }

export type ParsedPoll = { name: string; options: string[]; selectableCount: number }

export type ParsedReply = {
	/** id of the button, list row or flow the user picked */
	id: string | undefined
	/** text shown on that choice */
	text: string | undefined
	/** parsed `paramsJson` of a native flow response, when present */
	params: Record<string, unknown> | undefined
}

/** What a message says, independent of who sent it or where. Also used for quoted messages. */
export type ParsedContent = {
	/** the key of the content inside `proto.IMessage`, after unwrapping ephemeral / view once / edit wrappers */
	contentType: string | undefined
	kind: MessageKind
	/** best text representation: body, caption, button label, poll question ... `''` when there is none */
	text: string
	mentions: string[]
	media: ParsedMedia | undefined
	location: ParsedLocation | undefined
	contacts: ParsedContact[]
	poll: ParsedPoll | undefined
	/** the choice a user made on a button, list, template or interactive message */
	selected: ParsedReply | undefined
	reaction: { text: string; targetId: string | undefined } | undefined
	/** id of the message a revoke / edit / pin / reaction / poll vote points at */
	targetId: string | undefined
	forwarded: boolean
	forwardingScore: number
	/** disappearing-messages timer of the chat, in seconds */
	expiration: number | undefined
	viewOnce: boolean
	content: WAMessageContent | undefined
}

export type ParsedQuoted = ParsedContent & {
	id: string | undefined
	sender: string | undefined
}

export type ParsedMessage = ParsedContent & {
	id: string
	chatId: string
	/** who wrote it: the participant in a group, the chat itself in a private chat, you when `fromMe` */
	sender: string
	/** phone-number form of `sender` when WhatsApp supplied one next to a LID */
	senderAlt: string | undefined
	chatAlt: string | undefined
	fromMe: boolean
	isGroup: boolean
	isPrivate: boolean
	isNewsletter: boolean
	isBroadcast: boolean
	isStatus: boolean
	pushName: string | undefined
	/** unix seconds */
	timestamp: number
	quoted: ParsedQuoted | undefined
	/** true when decryption failed; WhatsApp retries, so the same id can arrive again with content */
	undecryptable: boolean
	raw: WAMessage
}

export type ParseContext = {
	meId?: string | undefined
	meLid?: string | undefined
}

type ContextCarrier = { contextInfo?: proto.IContextInfo | null }

const asRecord = (value: unknown): Record<string, unknown> | undefined =>
	value && typeof value === 'object' ? (value as Record<string, unknown>) : undefined

const asString = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined)

const getContextInfo = (content: WAMessageContent | undefined, contentType: string | undefined) => {
	if (!content || !contentType) {
		return undefined
	}

	const inner = asRecord((content as Record<string, unknown>)[contentType]) as ContextCarrier | undefined
	return inner?.contextInfo ?? undefined
}

const safeJson = (raw: string | null | undefined): Record<string, unknown> | undefined => {
	if (!raw) {
		return undefined
	}

	try {
		return asRecord(JSON.parse(raw))
	} catch {
		return undefined
	}
}

const emptyContent = (kind: MessageKind): ParsedContent => ({
	contentType: undefined,
	kind,
	text: '',
	mentions: [],
	media: undefined,
	location: undefined,
	contacts: [],
	poll: undefined,
	selected: undefined,
	reaction: undefined,
	targetId: undefined,
	forwarded: false,
	forwardingScore: 0,
	expiration: undefined,
	viewOnce: false,
	content: undefined
})

const isViewOnceWrapped = (raw: WAMessageContent | null | undefined) =>
	!!(raw?.viewOnceMessage || raw?.viewOnceMessageV2 || raw?.viewOnceMessageV2Extension)

const toMedia = (
	type: MediaKind,
	m: proto.Message.IImageMessage | proto.Message.IVideoMessage | proto.Message.IAudioMessage | proto.Message.IStickerMessage | proto.Message.IDocumentMessage,
	viewOnceWrapped: boolean
): ParsedMedia => {
	const any = m as {
		mimetype?: string | null
		fileName?: string | null
		title?: string | null
		fileLength?: number | { toNumber?: () => number } | null
		seconds?: number | null
		caption?: string | null
		ptt?: boolean | null
		gifPlayback?: boolean | null
		isAnimated?: boolean | null
		viewOnce?: boolean | null
		width?: number | null
		height?: number | null
	}
	const length = any.fileLength
	return {
		type,
		mimetype: any.mimetype ?? undefined,
		fileName: any.fileName ?? any.title ?? undefined,
		fileLength: length === null || length === undefined ? undefined : toNumber(length as number),
		seconds: any.seconds ?? undefined,
		caption: any.caption ?? undefined,
		ptt: !!any.ptt,
		gif: !!any.gifPlayback,
		animated: !!any.isAnimated,
		viewOnce: viewOnceWrapped || !!any.viewOnce,
		width: any.width ?? undefined,
		height: any.height ?? undefined
	}
}

const textOf = (content: WAMessageContent, type: string | undefined): string => {
	switch (type) {
		case 'conversation':
			return content.conversation ?? ''
		case 'extendedTextMessage':
			return content.extendedTextMessage?.text ?? ''
		case 'imageMessage':
			return content.imageMessage?.caption ?? ''
		case 'videoMessage':
			return content.videoMessage?.caption ?? ''
		case 'documentMessage':
			return content.documentMessage?.caption ?? ''
		case 'buttonsResponseMessage':
			return content.buttonsResponseMessage?.selectedDisplayText ?? content.buttonsResponseMessage?.selectedButtonId ?? ''
		case 'listResponseMessage':
			return content.listResponseMessage?.title ?? content.listResponseMessage?.singleSelectReply?.selectedRowId ?? ''
		case 'templateButtonReplyMessage':
			return content.templateButtonReplyMessage?.selectedDisplayText ?? content.templateButtonReplyMessage?.selectedId ?? ''
		case 'interactiveResponseMessage':
			return content.interactiveResponseMessage?.body?.text ?? ''
		case 'buttonsMessage':
			return content.buttonsMessage?.contentText ?? ''
		case 'listMessage':
			return content.listMessage?.description ?? content.listMessage?.title ?? ''
		case 'templateMessage': {
			const t = content.templateMessage
			return (
				t?.hydratedTemplate?.hydratedContentText ??
				t?.hydratedFourRowTemplate?.hydratedContentText ??
				t?.fourRowTemplate?.content?.namespace ??
				''
			)
		}
		case 'interactiveMessage':
			return content.interactiveMessage?.body?.text ?? ''
		case 'pollCreationMessage':
			return content.pollCreationMessage?.name ?? ''
		case 'pollCreationMessageV2':
			return content.pollCreationMessageV2?.name ?? ''
		case 'pollCreationMessageV3':
			return content.pollCreationMessageV3?.name ?? ''
		case 'pollCreationMessageV5':
			return content.pollCreationMessageV5?.name ?? ''
		case 'pollCreationMessageV6':
			return content.pollCreationMessageV6?.name ?? ''
		case 'eventMessage':
			return content.eventMessage?.name ?? ''
		case 'reactionMessage':
			return content.reactionMessage?.text ?? ''
		case 'groupInviteMessage':
			return content.groupInviteMessage?.caption ?? ''
		case 'productMessage':
			return content.productMessage?.body ?? ''
		case 'orderMessage':
			return content.orderMessage?.message ?? ''
		case 'locationMessage':
			return content.locationMessage?.comment ?? ''
		default:
			return ''
	}
}

const pollOf = (content: WAMessageContent): ParsedPoll | undefined => {
	const poll =
		content.pollCreationMessage ??
		content.pollCreationMessageV2 ??
		content.pollCreationMessageV3 ??
		content.pollCreationMessageV5 ??
		content.pollCreationMessageV6
	if (!poll) {
		return undefined
	}

	return {
		name: poll.name ?? '',
		options: (poll.options ?? []).map(o => o.optionName ?? ''),
		selectableCount: poll.selectableOptionsCount ?? 0
	}
}

/** Describes a bare message content. `raw` is the content before unwrapping and is only used for the view-once flag. */
export const describeContent = (raw: WAMessageContent | null | undefined): ParsedContent => {
	const normalized = normalizeMessageContent(raw)
	if (!normalized) {
		return emptyContent('unknown')
	}

	const contentType = getContentType(normalized) as string | undefined
	let kind: MessageKind = (contentType && KIND_BY_CONTENT_TYPE[contentType]) || 'unknown'
	const out: ParsedContent = { ...emptyContent(kind), contentType, content: normalized }
	const viewOnceWrapped = isViewOnceWrapped(raw)

	switch (contentType) {
		case 'imageMessage':
			out.media = toMedia('image', normalized.imageMessage!, viewOnceWrapped)
			break
		case 'videoMessage':
			out.media = toMedia('video', normalized.videoMessage!, viewOnceWrapped)
			break
		case 'ptvMessage':
			out.media = toMedia('video', normalized.ptvMessage!, viewOnceWrapped)
			break
		case 'audioMessage':
			out.media = toMedia('audio', normalized.audioMessage!, viewOnceWrapped)
			if (out.media.ptt) {
				kind = 'voice'
			}

			break
		case 'stickerMessage':
			out.media = toMedia('sticker', normalized.stickerMessage!, viewOnceWrapped)
			break
		case 'documentMessage':
			out.media = toMedia('document', normalized.documentMessage!, viewOnceWrapped)
			break
		case 'locationMessage': {
			const l = normalized.locationMessage!
			out.location = {
				latitude: l.degreesLatitude ?? 0,
				longitude: l.degreesLongitude ?? 0,
				name: l.name ?? undefined,
				address: l.address ?? undefined,
				live: false
			}
			break
		}

		case 'liveLocationMessage': {
			const l = normalized.liveLocationMessage!
			out.location = {
				latitude: l.degreesLatitude ?? 0,
				longitude: l.degreesLongitude ?? 0,
				name: undefined,
				address: undefined,
				live: true
			}
			break
		}

		case 'contactMessage':
			out.contacts = [
				{ displayName: normalized.contactMessage?.displayName ?? undefined, vcard: normalized.contactMessage?.vcard ?? undefined }
			]
			break
		case 'contactsArrayMessage':
			out.contacts = (normalized.contactsArrayMessage?.contacts ?? []).map(c => ({
				displayName: c.displayName ?? undefined,
				vcard: c.vcard ?? undefined
			}))
			break
		case 'reactionMessage':
			out.reaction = { text: normalized.reactionMessage?.text ?? '', targetId: normalized.reactionMessage?.key?.id ?? undefined }
			out.targetId = out.reaction.targetId
			break
		case 'buttonsResponseMessage': {
			const r = normalized.buttonsResponseMessage!
			out.selected = { id: r.selectedButtonId ?? undefined, text: r.selectedDisplayText ?? undefined, params: undefined }
			break
		}

		case 'listResponseMessage': {
			const r = normalized.listResponseMessage!
			out.selected = { id: r.singleSelectReply?.selectedRowId ?? undefined, text: r.title ?? undefined, params: undefined }
			break
		}

		case 'templateButtonReplyMessage': {
			const r = normalized.templateButtonReplyMessage!
			out.selected = { id: r.selectedId ?? undefined, text: r.selectedDisplayText ?? undefined, params: undefined }
			break
		}

		case 'interactiveResponseMessage': {
			const r = normalized.interactiveResponseMessage!
			const params = safeJson(r.nativeFlowResponseMessage?.paramsJson)
			out.selected = {
				id: asString(params?.id) ?? asString(params?.selected_id) ?? r.nativeFlowResponseMessage?.name ?? undefined,
				text: asString(params?.display_text) ?? r.body?.text ?? undefined,
				params
			}
			break
		}

		case 'pollUpdateMessage':
			out.targetId = normalized.pollUpdateMessage?.pollCreationMessageKey?.id ?? undefined
			break
		case 'pinInChatMessage':
		case 'keepInChatMessage':
			out.targetId = (normalized.pinInChatMessage?.key ?? normalized.keepInChatMessage?.key)?.id ?? undefined
			break
		case 'protocolMessage': {
			const p = normalized.protocolMessage!
			const T = proto.Message.ProtocolMessage.Type
			out.targetId = p.key?.id ?? undefined
			if (p.type === T.REVOKE) {
				kind = 'revoke'
			} else if (p.type === T.MESSAGE_EDIT) {
				kind = 'edit'
				const edited = describeContent(p.editedMessage)
				out.text = edited.text
				out.mentions = edited.mentions
				out.media = edited.media
			} else if (p.type === T.EPHEMERAL_SETTING) {
				kind = 'ephemeral_setting'
				out.expiration = p.ephemeralExpiration ?? 0
			} else if (p.historySyncNotification) {
				kind = 'history'
			}

			break
		}

		default:
			break
	}

	const poll = pollOf(normalized)
	if (poll) {
		out.poll = poll
	}

	if (!out.text) {
		out.text = textOf(normalized, contentType)
	}

	if (out.selected && !out.text) {
		out.text = out.selected.text ?? out.selected.id ?? ''
	}

	const ctx = getContextInfo(normalized, contentType)
	if (ctx) {
		out.mentions = ctx.mentionedJid?.length ? [...ctx.mentionedJid] : out.mentions
		out.forwarded = !!ctx.isForwarded
		out.forwardingScore = ctx.forwardingScore ?? 0
		if (out.expiration === undefined && ctx.expiration) {
			out.expiration = ctx.expiration
		}
	}

	out.viewOnce = viewOnceWrapped || !!out.media?.viewOnce
	out.kind = kind
	return out
}

const toQuoted = (content: WAMessageContent | undefined, contentType: string | undefined): ParsedQuoted | undefined => {
	const ctx = getContextInfo(content, contentType)
	if (!ctx?.quotedMessage) {
		return undefined
	}

	return {
		...describeContent(ctx.quotedMessage),
		id: ctx.stanzaId ?? undefined,
		sender: ctx.participant ?? undefined
	}
}

/** Turns a raw `WAMessage` into a flat description a bot can branch on without touching protobuf shapes. */
export const parseMessage = (msg: WAMessage, ctx: ParseContext = {}): ParsedMessage => {
	const key = msg.key
	const chatId = key.remoteJid ?? ''
	const isGroup = !!isJidGroup(chatId)
	const fromMe = !!key.fromMe
	const meId = ctx.meId ? jidNormalizedUser(ctx.meId) : undefined

	let sender: string
	if (fromMe) {
		sender = meId ?? ctx.meLid ?? chatId
	} else if (isGroup || isJidBroadcast(chatId) || isJidNewsletter(chatId)) {
		sender = key.participant ?? msg.participant ?? chatId
	} else {
		sender = chatId
	}

	const undecryptable = !msg.message && msg.messageStubType === proto.WebMessageInfo.StubType.CIPHERTEXT
	const described = describeContent(msg.message)
	let kind = described.kind
	if (undecryptable) {
		kind = 'undecryptable'
	} else if (!msg.message && msg.messageStubType) {
		kind = 'stub'
	}

	return {
		...described,
		kind,
		id: key.id ?? '',
		chatId,
		sender,
		senderAlt: key.participantAlt ?? undefined,
		chatAlt: key.remoteJidAlt ?? undefined,
		fromMe,
		isGroup,
		isPrivate: !isGroup && !isJidBroadcast(chatId) && !isJidNewsletter(chatId),
		isNewsletter: !!isJidNewsletter(chatId),
		isBroadcast: !!isJidBroadcast(chatId),
		isStatus: isJidStatusBroadcast(chatId),
		pushName: msg.pushName ?? undefined,
		timestamp: toNumber(msg.messageTimestamp),
		quoted: toQuoted(described.content, described.contentType),
		undecryptable,
		raw: msg
	}
}
