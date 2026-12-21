import { proto } from 'protococktail';
import { toNumber } from '../Utils/generics.js';
import { getContentType, normalizeMessageContent } from '../Utils/messages.js';
import { isJidBroadcast, isJidGroup, isJidNewsletter, isJidStatusBroadcast, jidNormalizedUser } from '../WABinary/index.js';
const KIND_BY_CONTENT_TYPE = {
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
};
const asRecord = (value) => value && typeof value === 'object' ? value : undefined;
const asString = (value) => (typeof value === 'string' ? value : undefined);
const getContextInfo = (content, contentType) => {
    if (!content || !contentType) {
        return undefined;
    }
    const inner = asRecord(content[contentType]);
    return inner?.contextInfo ?? undefined;
};
const safeJson = (raw) => {
    if (!raw) {
        return undefined;
    }
    try {
        return asRecord(JSON.parse(raw));
    }
    catch {
        return undefined;
    }
};
const emptyContent = (kind) => ({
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
});
const isViewOnceWrapped = (raw) => !!(raw?.viewOnceMessage || raw?.viewOnceMessageV2 || raw?.viewOnceMessageV2Extension);
const toMedia = (type, m, viewOnceWrapped) => {
    const any = m;
    const length = any.fileLength;
    return {
        type,
        mimetype: any.mimetype ?? undefined,
        fileName: any.fileName ?? any.title ?? undefined,
        fileLength: length === null || length === undefined ? undefined : toNumber(length),
        seconds: any.seconds ?? undefined,
        caption: any.caption ?? undefined,
        ptt: !!any.ptt,
        gif: !!any.gifPlayback,
        animated: !!any.isAnimated,
        viewOnce: viewOnceWrapped || !!any.viewOnce,
        width: any.width ?? undefined,
        height: any.height ?? undefined
    };
};
const textOf = (content, type) => {
    switch (type) {
        case 'conversation':
            return content.conversation ?? '';
        case 'extendedTextMessage':
            return content.extendedTextMessage?.text ?? '';
        case 'imageMessage':
            return content.imageMessage?.caption ?? '';
        case 'videoMessage':
            return content.videoMessage?.caption ?? '';
        case 'documentMessage':
            return content.documentMessage?.caption ?? '';
        case 'buttonsResponseMessage':
            return content.buttonsResponseMessage?.selectedDisplayText ?? content.buttonsResponseMessage?.selectedButtonId ?? '';
        case 'listResponseMessage':
            return content.listResponseMessage?.title ?? content.listResponseMessage?.singleSelectReply?.selectedRowId ?? '';
        case 'templateButtonReplyMessage':
            return content.templateButtonReplyMessage?.selectedDisplayText ?? content.templateButtonReplyMessage?.selectedId ?? '';
        case 'interactiveResponseMessage':
            return content.interactiveResponseMessage?.body?.text ?? '';
        case 'buttonsMessage':
            return content.buttonsMessage?.contentText ?? '';
        case 'listMessage':
            return content.listMessage?.description ?? content.listMessage?.title ?? '';
        case 'templateMessage': {
            const t = content.templateMessage;
            return (t?.hydratedTemplate?.hydratedContentText ??
                t?.hydratedFourRowTemplate?.hydratedContentText ??
                t?.fourRowTemplate?.content?.namespace ??
                '');
        }
        case 'interactiveMessage':
            return content.interactiveMessage?.body?.text ?? '';
        case 'pollCreationMessage':
            return content.pollCreationMessage?.name ?? '';
        case 'pollCreationMessageV2':
            return content.pollCreationMessageV2?.name ?? '';
        case 'pollCreationMessageV3':
            return content.pollCreationMessageV3?.name ?? '';
        case 'pollCreationMessageV5':
            return content.pollCreationMessageV5?.name ?? '';
        case 'pollCreationMessageV6':
            return content.pollCreationMessageV6?.name ?? '';
        case 'eventMessage':
            return content.eventMessage?.name ?? '';
        case 'reactionMessage':
            return content.reactionMessage?.text ?? '';
        case 'groupInviteMessage':
            return content.groupInviteMessage?.caption ?? '';
        case 'productMessage':
            return content.productMessage?.body ?? '';
        case 'orderMessage':
            return content.orderMessage?.message ?? '';
        case 'locationMessage':
            return content.locationMessage?.comment ?? '';
        default:
            return '';
    }
};
const pollOf = (content) => {
    const poll = content.pollCreationMessage ??
        content.pollCreationMessageV2 ??
        content.pollCreationMessageV3 ??
        content.pollCreationMessageV5 ??
        content.pollCreationMessageV6;
    if (!poll) {
        return undefined;
    }
    return {
        name: poll.name ?? '',
        options: (poll.options ?? []).map(o => o.optionName ?? ''),
        selectableCount: poll.selectableOptionsCount ?? 0
    };
};
/** Describes a bare message content. `raw` is the content before unwrapping and is only used for the view-once flag. */
export const describeContent = (raw) => {
    const normalized = normalizeMessageContent(raw);
    if (!normalized) {
        return emptyContent('unknown');
    }
    const contentType = getContentType(normalized);
    let kind = (contentType && KIND_BY_CONTENT_TYPE[contentType]) || 'unknown';
    const out = { ...emptyContent(kind), contentType, content: normalized };
    const viewOnceWrapped = isViewOnceWrapped(raw);
    switch (contentType) {
        case 'imageMessage':
            out.media = toMedia('image', normalized.imageMessage, viewOnceWrapped);
            break;
        case 'videoMessage':
            out.media = toMedia('video', normalized.videoMessage, viewOnceWrapped);
            break;
        case 'ptvMessage':
            out.media = toMedia('video', normalized.ptvMessage, viewOnceWrapped);
            break;
        case 'audioMessage':
            out.media = toMedia('audio', normalized.audioMessage, viewOnceWrapped);
            if (out.media.ptt) {
                kind = 'voice';
            }
            break;
        case 'stickerMessage':
            out.media = toMedia('sticker', normalized.stickerMessage, viewOnceWrapped);
            break;
        case 'documentMessage':
            out.media = toMedia('document', normalized.documentMessage, viewOnceWrapped);
            break;
        case 'locationMessage': {
            const l = normalized.locationMessage;
            out.location = {
                latitude: l.degreesLatitude ?? 0,
                longitude: l.degreesLongitude ?? 0,
                name: l.name ?? undefined,
                address: l.address ?? undefined,
                live: false
            };
            break;
        }
        case 'liveLocationMessage': {
            const l = normalized.liveLocationMessage;
            out.location = {
                latitude: l.degreesLatitude ?? 0,
                longitude: l.degreesLongitude ?? 0,
                name: undefined,
                address: undefined,
                live: true
            };
            break;
        }
        case 'contactMessage':
            out.contacts = [
                { displayName: normalized.contactMessage?.displayName ?? undefined, vcard: normalized.contactMessage?.vcard ?? undefined }
            ];
            break;
        case 'contactsArrayMessage':
            out.contacts = (normalized.contactsArrayMessage?.contacts ?? []).map(c => ({
                displayName: c.displayName ?? undefined,
                vcard: c.vcard ?? undefined
            }));
            break;
        case 'reactionMessage':
            out.reaction = { text: normalized.reactionMessage?.text ?? '', targetId: normalized.reactionMessage?.key?.id ?? undefined };
            out.targetId = out.reaction.targetId;
            break;
        case 'buttonsResponseMessage': {
            const r = normalized.buttonsResponseMessage;
            out.selected = { id: r.selectedButtonId ?? undefined, text: r.selectedDisplayText ?? undefined, params: undefined };
            break;
        }
        case 'listResponseMessage': {
            const r = normalized.listResponseMessage;
            out.selected = { id: r.singleSelectReply?.selectedRowId ?? undefined, text: r.title ?? undefined, params: undefined };
            break;
        }
        case 'templateButtonReplyMessage': {
            const r = normalized.templateButtonReplyMessage;
            out.selected = { id: r.selectedId ?? undefined, text: r.selectedDisplayText ?? undefined, params: undefined };
            break;
        }
        case 'interactiveResponseMessage': {
            const r = normalized.interactiveResponseMessage;
            const params = safeJson(r.nativeFlowResponseMessage?.paramsJson);
            out.selected = {
                id: asString(params?.id) ?? asString(params?.selected_id) ?? r.nativeFlowResponseMessage?.name ?? undefined,
                text: asString(params?.display_text) ?? r.body?.text ?? undefined,
                params
            };
            break;
        }
        case 'pollUpdateMessage':
            out.targetId = normalized.pollUpdateMessage?.pollCreationMessageKey?.id ?? undefined;
            break;
        case 'pinInChatMessage':
        case 'keepInChatMessage':
            out.targetId = (normalized.pinInChatMessage?.key ?? normalized.keepInChatMessage?.key)?.id ?? undefined;
            break;
        case 'protocolMessage': {
            const p = normalized.protocolMessage;
            const T = proto.Message.ProtocolMessage.Type;
            out.targetId = p.key?.id ?? undefined;
            if (p.type === T.REVOKE) {
                kind = 'revoke';
            }
            else if (p.type === T.MESSAGE_EDIT) {
                kind = 'edit';
                const edited = describeContent(p.editedMessage);
                out.text = edited.text;
                out.mentions = edited.mentions;
                out.media = edited.media;
            }
            else if (p.type === T.EPHEMERAL_SETTING) {
                kind = 'ephemeral_setting';
                out.expiration = p.ephemeralExpiration ?? 0;
            }
            else if (p.historySyncNotification) {
                kind = 'history';
            }
            break;
        }
        default:
            break;
    }
    const poll = pollOf(normalized);
    if (poll) {
        out.poll = poll;
    }
    if (!out.text) {
        out.text = textOf(normalized, contentType);
    }
    if (out.selected && !out.text) {
        out.text = out.selected.text ?? out.selected.id ?? '';
    }
    const ctx = getContextInfo(normalized, contentType);
    if (ctx) {
        out.mentions = ctx.mentionedJid?.length ? [...ctx.mentionedJid] : out.mentions;
        out.forwarded = !!ctx.isForwarded;
        out.forwardingScore = ctx.forwardingScore ?? 0;
        if (out.expiration === undefined && ctx.expiration) {
            out.expiration = ctx.expiration;
        }
    }
    out.viewOnce = viewOnceWrapped || !!out.media?.viewOnce;
    out.kind = kind;
    return out;
};
const toQuoted = (content, contentType) => {
    const ctx = getContextInfo(content, contentType);
    if (!ctx?.quotedMessage) {
        return undefined;
    }
    return {
        ...describeContent(ctx.quotedMessage),
        id: ctx.stanzaId ?? undefined,
        sender: ctx.participant ?? undefined
    };
};
/** Turns a raw `WAMessage` into a flat description a bot can branch on without touching protobuf shapes. */
export const parseMessage = (msg, ctx = {}) => {
    const key = msg.key;
    const chatId = key.remoteJid ?? '';
    const isGroup = !!isJidGroup(chatId);
    const fromMe = !!key.fromMe;
    const meId = ctx.meId ? jidNormalizedUser(ctx.meId) : undefined;
    let sender;
    if (fromMe) {
        sender = meId ?? ctx.meLid ?? chatId;
    }
    else if (isGroup || isJidBroadcast(chatId) || isJidNewsletter(chatId)) {
        sender = key.participant ?? msg.participant ?? chatId;
    }
    else {
        sender = chatId;
    }
    const undecryptable = !msg.message && msg.messageStubType === proto.WebMessageInfo.StubType.CIPHERTEXT;
    const described = describeContent(msg.message);
    let kind = described.kind;
    if (undecryptable) {
        kind = 'undecryptable';
    }
    else if (!msg.message && msg.messageStubType) {
        kind = 'stub';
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
    };
};
