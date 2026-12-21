import type makeWASocket from '../Socket/index.js';
import type { AnyMessageContent, BaileysEventMap, MiscMessageGenerationOptions, WAMessage, WAMessageKey } from '../Types/index.js';
import type { ILogger } from '../Utils/logger.js';
import { type MessageKind, type ParsedContent, type ParsedMessage } from './message-parser.js';
export type BotSocket = ReturnType<typeof makeWASocket>;
export type ParsedCommand = {
    prefix: string;
    name: string;
    args: string[];
    /** everything after the command name, untouched */
    argText: string;
};
export type MessageContext = ParsedMessage & {
    sock: BotSocket;
    command: ParsedCommand | undefined;
    /** scratch space shared by the middleware and handlers of this one message */
    state: Map<string, unknown>;
    /** replies quoting the message. Pass `{ quoted: false }`-style options through `options`. */
    reply: (content: AnyMessageContent, options?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>;
    /** sends content to the same chat without quoting */
    send: (content: AnyMessageContent, options?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>;
    react: (emoji: string) => Promise<WAMessage | undefined>;
    markRead: () => Promise<void>;
    /** shows "typing..." in the chat */
    typing: () => Promise<void>;
    /** downloads this message's media, or the quoted message's media with `{ quoted: true }` */
    download: (opts?: {
        quoted?: boolean;
    }) => Promise<Buffer>;
};
export type Next = () => Promise<void>;
export type Middleware = (ctx: MessageContext, next: Next) => Promise<void> | void;
export type MessageListener = (ctx: MessageContext) => Promise<void> | void;
export type PollVoteEvent = {
    key: WAMessageKey;
    /** option name -> voters */
    votes: {
        name: string;
        voters: string[];
    }[];
};
export type HandlerEvents = {
    'poll.vote': (event: PollVoteEvent) => void;
    reaction: (event: BaileysEventMap['messages.reaction'][number]) => void;
    delete: (event: BaileysEventMap['messages.delete']) => void;
    call: (event: BaileysEventMap['call'][number]) => void;
    error: (error: unknown, ctx?: MessageContext) => void;
};
export type MessageHandlerOptions = {
    logger?: ILogger;
    /** command prefixes. Default `['!', '/', '.']`. Use `['']` to accept bare words as commands. */
    prefixes?: string[];
    /** handle messages sent by this account too. Default false. */
    includeOwn?: boolean;
    /** handle `append` upserts (history and messages synced from other devices), not just live `notify` ones. Default false. */
    includeAppend?: boolean;
    /** skip status@broadcast posts. Default true. */
    ignoreStatus?: boolean;
    /** skip messages older than this many seconds, for example the backlog after a long outage. Default: no limit. */
    maxMessageAgeSec?: number;
    /** a handler that runs longer than this stops blocking its chat queue. Default 60000. */
    handlerTimeoutMs?: number;
    /** size of the already-handled ids cache. Default 5000. */
    dedupeSize?: number;
};
export declare const parseCommand: (text: string, prefixes: string[]) => ParsedCommand | undefined;
/**
 * Receives every message the socket gets, parses it, and runs it through your middleware and
 * listeners. Messages of one chat run one after another so replies stay in order; different
 * chats run in parallel. A throwing listener never stops the others or the socket.
 */
export declare const makeMessageHandler: (sock: BotSocket, options?: MessageHandlerOptions) => {
    /** add a middleware; they run in the order added and must call `next()` to continue */
    use(mw: Middleware): {
        use(mw: Middleware): /*elided*/ any;
        /** listen for one kind of message, or `'message'` for every message */
        on(kind: MessageKind | "message", listener: MessageListener): /*elided*/ any;
        /** run `listener` when a message starts with a prefix followed by one of `names` */
        command(names: string | string[], listener: MessageListener): /*elided*/ any;
        onEvent<K extends keyof HandlerEvents>(name: K, listener: HandlerEvents[K]): /*elided*/ any;
        /**
         * Lets poll votes be mapped to option names. Give it a lookup that returns the poll creation
         * message for a key, for example from the message cache of the connection manager.
         */
        setPollSource(fn: (key: WAMessageKey) => Promise<WAMessage["message"] | undefined>): /*elided*/ any;
        handle: (msg: WAMessage) => void;
        start(): /*elided*/ any;
        stop(): /*elided*/ any;
    };
    /** listen for one kind of message, or `'message'` for every message */
    on(kind: MessageKind | "message", listener: MessageListener): {
        /** add a middleware; they run in the order added and must call `next()` to continue */
        use(mw: Middleware): /*elided*/ any;
        on(kind: MessageKind | "message", listener: MessageListener): /*elided*/ any;
        /** run `listener` when a message starts with a prefix followed by one of `names` */
        command(names: string | string[], listener: MessageListener): /*elided*/ any;
        onEvent<K extends keyof HandlerEvents>(name: K, listener: HandlerEvents[K]): /*elided*/ any;
        /**
         * Lets poll votes be mapped to option names. Give it a lookup that returns the poll creation
         * message for a key, for example from the message cache of the connection manager.
         */
        setPollSource(fn: (key: WAMessageKey) => Promise<WAMessage["message"] | undefined>): /*elided*/ any;
        handle: (msg: WAMessage) => void;
        start(): /*elided*/ any;
        stop(): /*elided*/ any;
    };
    /** run `listener` when a message starts with a prefix followed by one of `names` */
    command(names: string | string[], listener: MessageListener): {
        /** add a middleware; they run in the order added and must call `next()` to continue */
        use(mw: Middleware): /*elided*/ any;
        /** listen for one kind of message, or `'message'` for every message */
        on(kind: MessageKind | "message", listener: MessageListener): /*elided*/ any;
        command(names: string | string[], listener: MessageListener): /*elided*/ any;
        onEvent<K extends keyof HandlerEvents>(name: K, listener: HandlerEvents[K]): /*elided*/ any;
        /**
         * Lets poll votes be mapped to option names. Give it a lookup that returns the poll creation
         * message for a key, for example from the message cache of the connection manager.
         */
        setPollSource(fn: (key: WAMessageKey) => Promise<WAMessage["message"] | undefined>): /*elided*/ any;
        handle: (msg: WAMessage) => void;
        start(): /*elided*/ any;
        stop(): /*elided*/ any;
    };
    onEvent<K extends keyof HandlerEvents>(name: K, listener: HandlerEvents[K]): {
        /** add a middleware; they run in the order added and must call `next()` to continue */
        use(mw: Middleware): /*elided*/ any;
        /** listen for one kind of message, or `'message'` for every message */
        on(kind: MessageKind | "message", listener: MessageListener): /*elided*/ any;
        /** run `listener` when a message starts with a prefix followed by one of `names` */
        command(names: string | string[], listener: MessageListener): /*elided*/ any;
        onEvent<K extends keyof HandlerEvents>(name: K, listener: HandlerEvents[K]): /*elided*/ any;
        /**
         * Lets poll votes be mapped to option names. Give it a lookup that returns the poll creation
         * message for a key, for example from the message cache of the connection manager.
         */
        setPollSource(fn: (key: WAMessageKey) => Promise<WAMessage["message"] | undefined>): /*elided*/ any;
        handle: (msg: WAMessage) => void;
        start(): /*elided*/ any;
        stop(): /*elided*/ any;
    };
    /**
     * Lets poll votes be mapped to option names. Give it a lookup that returns the poll creation
     * message for a key, for example from the message cache of the connection manager.
     */
    setPollSource(fn: (key: WAMessageKey) => Promise<WAMessage["message"] | undefined>): {
        /** add a middleware; they run in the order added and must call `next()` to continue */
        use(mw: Middleware): /*elided*/ any;
        /** listen for one kind of message, or `'message'` for every message */
        on(kind: MessageKind | "message", listener: MessageListener): /*elided*/ any;
        /** run `listener` when a message starts with a prefix followed by one of `names` */
        command(names: string | string[], listener: MessageListener): /*elided*/ any;
        onEvent<K extends keyof HandlerEvents>(name: K, listener: HandlerEvents[K]): /*elided*/ any;
        setPollSource(fn: (key: WAMessageKey) => Promise<WAMessage["message"] | undefined>): /*elided*/ any;
        handle: (msg: WAMessage) => void;
        start(): /*elided*/ any;
        stop(): /*elided*/ any;
    };
    handle: (msg: WAMessage) => void;
    start(): {
        /** add a middleware; they run in the order added and must call `next()` to continue */
        use(mw: Middleware): /*elided*/ any;
        /** listen for one kind of message, or `'message'` for every message */
        on(kind: MessageKind | "message", listener: MessageListener): /*elided*/ any;
        /** run `listener` when a message starts with a prefix followed by one of `names` */
        command(names: string | string[], listener: MessageListener): /*elided*/ any;
        onEvent<K extends keyof HandlerEvents>(name: K, listener: HandlerEvents[K]): /*elided*/ any;
        /**
         * Lets poll votes be mapped to option names. Give it a lookup that returns the poll creation
         * message for a key, for example from the message cache of the connection manager.
         */
        setPollSource(fn: (key: WAMessageKey) => Promise<WAMessage["message"] | undefined>): /*elided*/ any;
        handle: (msg: WAMessage) => void;
        start(): /*elided*/ any;
        stop(): /*elided*/ any;
    };
    stop(): {
        /** add a middleware; they run in the order added and must call `next()` to continue */
        use(mw: Middleware): /*elided*/ any;
        /** listen for one kind of message, or `'message'` for every message */
        on(kind: MessageKind | "message", listener: MessageListener): /*elided*/ any;
        /** run `listener` when a message starts with a prefix followed by one of `names` */
        command(names: string | string[], listener: MessageListener): /*elided*/ any;
        onEvent<K extends keyof HandlerEvents>(name: K, listener: HandlerEvents[K]): /*elided*/ any;
        /**
         * Lets poll votes be mapped to option names. Give it a lookup that returns the poll creation
         * message for a key, for example from the message cache of the connection manager.
         */
        setPollSource(fn: (key: WAMessageKey) => Promise<WAMessage["message"] | undefined>): /*elided*/ any;
        handle: (msg: WAMessage) => void;
        start(): /*elided*/ any;
        stop(): /*elided*/ any;
    };
};
export type MessageHandler = ReturnType<typeof makeMessageHandler>;
export type { ParsedContent };
