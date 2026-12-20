import type { WAMessage, WAMessageContent } from '../Types/index.js';
/**
 * Coarse category of a message. Every message maps to exactly one kind, and anything
 * the table below does not know about becomes `unknown` instead of being dropped.
 */
export type MessageKind = 'text' | 'image' | 'video' | 'video_note' | 'audio' | 'voice' | 'sticker' | 'document' | 'location' | 'live_location' | 'contact' | 'contacts' | 'poll' | 'poll_vote' | 'reaction' | 'button_reply' | 'list_reply' | 'template_reply' | 'interactive_reply' | 'buttons' | 'list' | 'template' | 'interactive' | 'product' | 'order' | 'payment' | 'group_invite' | 'newsletter_invite' | 'event' | 'call' | 'album' | 'sticker_pack' | 'pin' | 'keep' | 'status_mention' | 'revoke' | 'edit' | 'ephemeral_setting' | 'history' | 'protocol' | 'stub' | 'undecryptable' | 'unknown';
export type MediaKind = 'image' | 'video' | 'audio' | 'sticker' | 'document';
export type ParsedMedia = {
    type: MediaKind;
    mimetype: string | undefined;
    fileName: string | undefined;
    /** bytes, when the sender's client reported it */
    fileLength: number | undefined;
    /** audio and video duration */
    seconds: number | undefined;
    caption: string | undefined;
    /** voice note */
    ptt: boolean;
    /** video sent as a GIF */
    gif: boolean;
    /** animated sticker */
    animated: boolean;
    viewOnce: boolean;
    width: number | undefined;
    height: number | undefined;
};
export type ParsedLocation = {
    latitude: number;
    longitude: number;
    name: string | undefined;
    address: string | undefined;
    live: boolean;
};
export type ParsedContact = {
    displayName: string | undefined;
    vcard: string | undefined;
};
export type ParsedPoll = {
    name: string;
    options: string[];
    selectableCount: number;
};
export type ParsedReply = {
    /** id of the button, list row or flow the user picked */
    id: string | undefined;
    /** text shown on that choice */
    text: string | undefined;
    /** parsed `paramsJson` of a native flow response, when present */
    params: Record<string, unknown> | undefined;
};
/** What a message says, independent of who sent it or where. Also used for quoted messages. */
export type ParsedContent = {
    /** the key of the content inside `proto.IMessage`, after unwrapping ephemeral / view once / edit wrappers */
    contentType: string | undefined;
    kind: MessageKind;
    /** best text representation: body, caption, button label, poll question ... `''` when there is none */
    text: string;
    mentions: string[];
    media: ParsedMedia | undefined;
    location: ParsedLocation | undefined;
    contacts: ParsedContact[];
    poll: ParsedPoll | undefined;
    /** the choice a user made on a button, list, template or interactive message */
    selected: ParsedReply | undefined;
    reaction: {
        text: string;
        targetId: string | undefined;
    } | undefined;
    /** id of the message a revoke / edit / pin / reaction / poll vote points at */
    targetId: string | undefined;
    forwarded: boolean;
    forwardingScore: number;
    /** disappearing-messages timer of the chat, in seconds */
    expiration: number | undefined;
    viewOnce: boolean;
    content: WAMessageContent | undefined;
};
export type ParsedQuoted = ParsedContent & {
    id: string | undefined;
    sender: string | undefined;
};
export type ParsedMessage = ParsedContent & {
    id: string;
    chatId: string;
    /** who wrote it: the participant in a group, the chat itself in a private chat, you when `fromMe` */
    sender: string;
    /** phone-number form of `sender` when WhatsApp supplied one next to a LID */
    senderAlt: string | undefined;
    chatAlt: string | undefined;
    fromMe: boolean;
    isGroup: boolean;
    isPrivate: boolean;
    isNewsletter: boolean;
    isBroadcast: boolean;
    isStatus: boolean;
    pushName: string | undefined;
    /** unix seconds */
    timestamp: number;
    quoted: ParsedQuoted | undefined;
    /** true when decryption failed; WhatsApp retries, so the same id can arrive again with content */
    undecryptable: boolean;
    raw: WAMessage;
};
export type ParseContext = {
    meId?: string | undefined;
    meLid?: string | undefined;
};
/** Describes a bare message content. `raw` is the content before unwrapping and is only used for the view-once flag. */
export declare const describeContent: (raw: WAMessageContent | null | undefined) => ParsedContent;
/** Turns a raw `WAMessage` into a flat description a bot can branch on without touching protobuf shapes. */
export declare const parseMessage: (msg: WAMessage, ctx?: ParseContext) => ParsedMessage;
