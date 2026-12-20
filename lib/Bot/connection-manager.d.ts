import NodeCache from '@cacheable/node-cache';
import { Boom } from '@hapi/boom';
import type { proto } from 'protococktail';
import { type BaileysEventMap, type CacheStore, type GroupMetadata, type SocketStatus, type UserFacingSocketConfig, type WAMessageKey } from '../Types/index.js';
/** Why the manager stopped reconnecting. These are the cases where trying again cannot help. */
export type FatalReason = 'logged-out' | 'forbidden' | 'replaced' | 'multidevice-mismatch' | 'qr-expired' | 'pairing-exhausted';
export type BackoffOptions = {
    /** first retry delay. Default 1000. */
    initialMs?: number;
    /** the delay stops growing here. Default 15000. */
    maxMs?: number;
    /** growth per failed attempt. Default 2. */
    factor?: number;
    /** random extra delay up to this, so many bots do not retry in lockstep. Default 500. */
    jitterMs?: number;
};
export type PairingOptions = {
    /** how many pairing code requests to make in total before giving up. Default 5. */
    maxRequests?: number;
    /** pause between retries of a refused request. Default 1500, multiplied by the retry number. */
    retryDelayMs?: number;
    /** your own 8-character code instead of a random one. Letters and digits only, no 0, I, O or U. */
    customCode?: string;
};
export type ConnectionManagerOptions = {
    /**
     * Socket config. `auth` is required. `autoConnect` and `reconnect` are set by the manager.
     * `getMessage` and `cachedGroupMetadata` are optional fallbacks behind the manager's own caches.
     */
    config: Omit<UserFacingSocketConfig, 'autoConnect' | 'reconnect'>;
    /** called on every `creds.update`, normally the `saveCreds` of `useMultiFileAuthState` */
    saveCreds?: () => Promise<void> | void;
    /**
     * Phone number to link with a pairing code, country code first, digits only. When the session
     * is not registered yet, a code is requested as soon as WhatsApp is ready for it.
     */
    phoneNumber?: string;
    pairing?: PairingOptions;
    backoff?: BackoffOptions;
    /** how many recent messages `getMessage` can answer from memory. Default 5000. */
    messageCacheSize?: number;
};
export type ConnectionManagerEvents = {
    connecting: () => void;
    open: () => void;
    /** `statusCode` is a `DisconnectReason` when the cause is known */
    close: (info: {
        statusCode: number | undefined;
        error: Error | undefined;
    }) => void;
    reconnecting: (info: {
        attempt: number;
        delayMs: number;
        statusCode: number | undefined;
    }) => void;
    /** `code` is the 8 characters to type on the phone, `formatted` is `XXXX-XXXX` */
    'pairing-code': (info: {
        code: string;
        formatted: string;
        phoneNumber: string;
    }) => void;
    /** the phone accepted the link; the connection restarts by itself right after */
    paired: () => void;
    fatal: (info: {
        reason: FatalReason;
        error: Error | undefined;
    }) => void;
};
/** Digits only, country code first. Throws a 400 Boom for numbers that WhatsApp would refuse. */
export declare const normalizePhoneNumber: (input: string) => string;
export declare const normalizeCustomPairingCode: (input: string) => string;
export declare const formatPairingCode: (code: string) => string;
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
export declare const makeConnectionManager: (options: ConnectionManagerOptions) => {
    sock: {
        communityMetadata: (jid: string) => Promise<GroupMetadata>;
        communityCreate: (subject: string, body: string) => Promise<GroupMetadata | null>;
        communityCreateGroup: (subject: string, participants: string[], parentCommunityJid: string) => Promise<GroupMetadata | null>;
        communityLeave: (id: string) => Promise<void>;
        communityUpdateSubject: (jid: string, subject: string) => Promise<void>;
        communityLinkGroup: (groupJid: string, parentCommunityJid: string) => Promise<void>;
        communityUnlinkGroup: (groupJid: string, parentCommunityJid: string) => Promise<void>;
        communityFetchLinkedGroups: (jid: string) => Promise<{
            communityJid: string;
            isCommunity: boolean;
            linkedGroups: {
                id: string | undefined;
                subject: string;
                creation: number | undefined;
                owner: string | undefined;
                size: number | undefined;
            }[];
        }>;
        communityRequestParticipantsList: (jid: string) => Promise<{
            [key: string]: string;
        }[]>;
        communityRequestParticipantsUpdate: (jid: string, participants: string[], action: "approve" | "reject") => Promise<{
            status: string;
            jid: string | undefined;
        }[]>;
        communityParticipantsUpdate: (jid: string, participants: string[], action: import("../index.js").ParticipantAction) => Promise<{
            status: string;
            jid: string | undefined;
            content: import("../index.js").BinaryNode;
        }[]>;
        communityUpdateDescription: (jid: string, description?: string) => Promise<void>;
        communityInviteCode: (jid: string) => Promise<string | undefined>;
        communityRevokeInvite: (jid: string) => Promise<string | undefined>;
        communityAcceptInvite: (code: string) => Promise<string | undefined>;
        communityRevokeInviteV4: (communityJid: string, invitedJid: string) => Promise<boolean>;
        communityAcceptInviteV4: (key: string | WAMessageKey, inviteMessage: proto.Message.IGroupInviteMessage) => Promise<any>;
        communityGetInviteInfo: (code: string) => Promise<GroupMetadata>;
        communityToggleEphemeral: (jid: string, ephemeralExpiration: number) => Promise<void>;
        communitySettingUpdate: (jid: string, setting: "announcement" | "not_announcement" | "locked" | "unlocked") => Promise<void>;
        communityMemberAddMode: (jid: string, mode: "admin_add" | "all_member_add") => Promise<void>;
        communityJoinApprovalMode: (jid: string, mode: "on" | "off") => Promise<void>;
        communityFetchAllParticipating: () => Promise<{
            [_: string]: GroupMetadata;
        }>;
        logger: import("../Utils/logger.js").ILogger;
        getOrderDetails: (orderId: string, tokenBase64: string) => Promise<import("../index.js").OrderDetails>;
        getCatalog: ({ jid, limit, cursor }: import("../index.js").GetCatalogOptions) => Promise<{
            products: import("../index.js").Product[];
            nextPageCursor: string | undefined;
        }>;
        getCollections: (jid?: string, limit?: number) => Promise<{
            collections: import("../index.js").CatalogCollection[];
        }>;
        productCreate: (create: import("../index.js").ProductCreate) => Promise<import("../index.js").Product>;
        productDelete: (productIds: string[]) => Promise<{
            deleted: number;
        }>;
        productUpdate: (productId: string, update: import("../index.js").ProductUpdate) => Promise<import("../index.js").Product>;
        updateBussinesProfile: (args: import("../Types/Bussines.js").UpdateBussinesProfileProps) => Promise<any>;
        updateCoverPhoto: (photo: import("../index.js").WAMediaUpload) => Promise<number>;
        removeCoverPhoto: (id: string) => Promise<any>;
        sendMessageAck: (node: import("../index.js").BinaryNode, errorCode?: number) => Promise<void>;
        sendRetryRequest: (node: import("../index.js").BinaryNode, forceIncludeKeys?: boolean, statusSessionMode?: 0 | 2 | 1 | 3 | undefined, decodedStatusKind?: import("../index.js").WAMessage["statusKind"]) => Promise<void>;
        rejectCall: (callId: string, callFrom: string) => Promise<void>;
        setCallStanzaHandler: (handler: import("../index.js").CallStanzaHandler | undefined) => void;
        fetchMessageHistory: (count: number, oldestMsgKey: WAMessageKey, oldestMsgTimestamp: number | import("long").default) => Promise<string>;
        requestPlaceholderResend: (messageKey: WAMessageKey, msgData?: Partial<import("../index.js").WAMessage>) => Promise<string | undefined>;
        importGroupHistoryBundle: (message: import("../index.js").WAMessage) => Promise<import("../index.js").WAMessage[]>;
        messageRetryManager: import("../index.js").MessageRetryManager | null;
        userDevicesCache: import("../index.js").PossiblyExtendedCacheStore | NodeCache<import("../index.js").JidWithDevice[]>;
        devicesMutex: {
            mutex<T>(code: () => Promise<T> | T): Promise<T>;
        };
        scheduledMessageCache: CacheStore;
        unscheduleMessage: (jid: string, key: WAMessageKey) => Promise<void>;
        issuePrivacyTokens: (jids: string[], timestamp?: number) => Promise<any>;
        assertSessions: (jids: string[], force?: boolean) => Promise<boolean>;
        relayMessage: (jid: string, message: proto.IMessage, options: import("../index.js").MessageRelayOptions) => Promise<string>;
        sendGroupHistory: (groupJid: string, receivers: string[], messages: import("../index.js").WAMessage[], options?: import("../index.js").SendGroupHistoryOptions) => Promise<import("../index.js").SendGroupHistoryResult>;
        resetGroupSenderKeyMemory: (jid: string) => Promise<void>;
        sendReceipt: (jid: string, participant: string | undefined, messageIds: string[], type: import("../index.js").MessageReceiptType, receiptClass?: "status") => Promise<void>;
        sendReceipts: (keys: WAMessageKey[], type: import("../index.js").MessageReceiptType) => Promise<void>;
        readMessages: (keys: WAMessageKey[]) => Promise<void>;
        refreshMediaConn: (forceGet?: boolean) => Promise<import("../index.js").MediaConnInfo>;
        getMediaHost: () => string;
        getMediaUrl: (directPath: string) => string;
        downloadMediaMessage: <Type extends "buffer" | "stream">(message: import("../index.js").WAMessage, type: Type, options: import("../index.js").MediaDownloadOptions, ctx?: {
            reuploadRequest: (msg: import("../index.js").WAMessage) => Promise<import("../index.js").WAMessage>;
            logger: import("../Utils/logger.js").ILogger;
        } | undefined) => Promise<Type extends "buffer" ? Buffer<ArrayBufferLike> : import("stream").Transform>;
        downloadContentFromMessage: ({ mediaKey, directPath, url }: import("../index.js").DownloadableMessage, type: import("../index.js").MediaType, opts?: import("../index.js").MediaDownloadOptions) => Promise<import("stream").Transform>;
        waUploadToServer: import("../index.js").WAMediaUploadFunction;
        fetchPrivacySettings: (force?: boolean) => Promise<{
            [_: string]: string;
        }>;
        sendPeerDataOperationMessage: (pdoMessage: proto.Message.IPeerDataOperationRequestMessage) => Promise<string>;
        createParticipantNodes: (recipientJids: string[], message: proto.IMessage, extraAttrs?: import("../index.js").BinaryNode["attrs"], dsmMessage?: proto.IMessage, optional?: boolean) => Promise<{
            nodes: import("../index.js").BinaryNode[];
            shouldIncludeDeviceIdentity: boolean;
            failures?: undefined;
        } | {
            nodes: import("../index.js").BinaryNode[];
            shouldIncludeDeviceIdentity: boolean;
            failures: {
                jid: string;
                cause: unknown;
            }[];
        }>;
        getUSyncDevices: (jids: string[], useCache: boolean, ignoreZeroDevices: boolean) => Promise<(import("../index.js").JidWithDevice & {
            jid: string;
        })[]>;
        updateMemberLabel: (jid: string, memberLabel: string) => Promise<string>;
        updateMediaMessage: (message: import("../index.js").WAMessage) => Promise<import("../index.js").WAMessage>;
        sendMessage: (jid: string, content: import("../index.js").AnyMessageContent, options?: import("../index.js").MiscMessageGenerationOptions) => Promise<import("../index.js").WAMessage | undefined>;
        newsletterCreate: (name: string, description?: string) => Promise<import("../index.js").NewsletterMetadata>;
        newsletterUpdate: (jid: string, updates: import("../index.js").NewsletterUpdate) => Promise<unknown>;
        newsletterSubscribers: (jid: string) => Promise<{
            subscribers: number;
        }>;
        newsletterMetadata: (type: "invite" | "jid", key: string) => Promise<import("../index.js").NewsletterMetadata | null>;
        newsletterFollow: (jid: string) => Promise<unknown>;
        newsletterUnfollow: (jid: string) => Promise<unknown>;
        newsletterMute: (jid: string) => Promise<unknown>;
        newsletterUnmute: (jid: string) => Promise<unknown>;
        newsletterUpdateName: (jid: string, name: string) => Promise<unknown>;
        newsletterUpdateDescription: (jid: string, description: string) => Promise<unknown>;
        newsletterUpdatePicture: (jid: string, content: import("../index.js").WAMediaUpload) => Promise<unknown>;
        newsletterRemovePicture: (jid: string) => Promise<unknown>;
        newsletterReactMessage: (jid: string, serverId: string, reaction?: string) => Promise<void>;
        newsletterFetchMessages: (jid: string, count: number, since: number, after: number) => Promise<any>;
        subscribeNewsletterUpdates: (jid: string) => Promise<{
            duration: string;
        } | null>;
        newsletterAdminCount: (jid: string) => Promise<number>;
        newsletterChangeOwner: (jid: string, newOwnerJid: string) => Promise<void>;
        newsletterDemote: (jid: string, userJid: string) => Promise<void>;
        newsletterDelete: (jid: string) => Promise<void>;
        groupMetadata: (jid: string) => Promise<GroupMetadata>;
        groupCreate: (subject: string, participants: string[], options?: import("../index.js").GroupCreateOptions) => Promise<GroupMetadata>;
        groupLeave: (id: string) => Promise<void>;
        groupUpdateSubject: (jid: string, subject: string) => Promise<void>;
        groupRequestParticipantsList: (jid: string) => Promise<{
            [key: string]: string;
        }[]>;
        groupRequestParticipantsUpdate: (jid: string, participants: string[], action: "approve" | "reject") => Promise<{
            status: string;
            jid: string | undefined;
        }[]>;
        groupParticipantsUpdate: (jid: string, participants: string[], action: import("../index.js").ParticipantAction) => Promise<{
            content: import("../index.js").BinaryNode;
            phoneNumber?: string | undefined;
            status: string;
            jid: string | undefined;
        }[]>;
        groupUpdateDescription: (jid: string, description?: string) => Promise<void>;
        groupInviteCode: (jid: string) => Promise<string | undefined>;
        groupRevokeInvite: (jid: string) => Promise<string | undefined>;
        groupAcceptInvite: (code: string) => Promise<string | undefined>;
        groupRevokeInviteV4: (groupJid: string, invitedJid: string) => Promise<boolean>;
        groupAcceptInviteV4: (key: string | WAMessageKey, inviteMessage: proto.Message.IGroupInviteMessage) => Promise<any>;
        groupGetInviteInfo: (code: string) => Promise<GroupMetadata>;
        groupToggleEphemeral: (jid: string, ephemeralExpiration: number) => Promise<void>;
        groupSettingUpdate: (jid: string, setting: "announcement" | "not_announcement" | "locked" | "unlocked") => Promise<void>;
        groupMemberAddMode: (jid: string, mode: "admin_add" | "all_member_add") => Promise<void>;
        groupMemberShareHistoryMode: (jid: string, mode: "admin_share" | "all_member_share") => Promise<void>;
        groupJoinApprovalMode: (jid: string, mode: "on" | "off") => Promise<void>;
        groupFetchAllParticipating: () => Promise<{
            [_: string]: GroupMetadata;
        }>;
        serverProps: {
            privacyTokenOn1to1: boolean;
            profilePicPrivacyToken: boolean;
            lidTrustedTokenIssueToLid: boolean;
        };
        messageSecretStore: import("../index.js").MessageSecretStore;
        createCallLink: (type: "audio" | "video", event?: {
            startTime: number;
        }, timeoutMs?: number) => Promise<string | undefined>;
        getBotListV2: () => Promise<import("../index.js").BotListInfo[]>;
        messageMutex: import("../Utils/make-mutex.js").KeyedMutex;
        receiptMutex: import("../Utils/make-mutex.js").KeyedMutex;
        appStatePatchMutex: import("../Utils/make-mutex.js").KeyedMutex;
        notificationMutex: {
            mutex<T>(code: () => Promise<T> | T): Promise<T>;
        };
        upsertMessage: (msg: import("../index.js").WAMessage, type: import("../index.js").MessageUpsertType) => Promise<void>;
        appPatch: (patchCreate: import("../index.js").WAPatchCreate) => Promise<void>;
        sendPresenceUpdate: (type: import("../index.js").WAPresence, toJid?: string) => Promise<void>;
        presenceSubscribe: (toJid: string) => Promise<void>;
        profilePictureUrl: (jid: string, type?: "preview" | "image", timeoutMs?: number) => Promise<string | undefined>;
        fetchBlocklist: () => Promise<(string | undefined)[]>;
        fetchStatus: (...jids: string[]) => Promise<import("../index.js").USyncQueryResultList[] | undefined>;
        fetchDisappearingDuration: (...jids: string[]) => Promise<import("../index.js").USyncQueryResultList[] | undefined>;
        updateProfilePicture: (jid: string, content: import("../index.js").WAMediaUpload, dimensions?: {
            width: number;
            height: number;
        }) => Promise<void>;
        removeProfilePicture: (jid: string) => Promise<void>;
        updateProfileStatus: (status: string) => Promise<void>;
        updateProfileName: (name: string) => Promise<void>;
        getUsername: () => Promise<import("../index.js").UsernameInfo>;
        setUsername: (username: string) => Promise<void>;
        removeUsername: () => Promise<void>;
        checkUsernameAvailability: (username: string) => Promise<import("../index.js").UsernameAvailability>;
        setUsernameKey: (key: string) => Promise<void>;
        removeUsernameKey: () => Promise<void>;
        resolveUsername: (username: string, { key }?: {
            key?: string;
        }) => Promise<import("../index.js").ResolvedUsername>;
        fetchUsernames: (...jids: string[]) => Promise<{
            id: string;
            username: string | null;
        }[]>;
        learnUsernames: (updates: import("../index.js").UsernameUpdate[]) => void;
        applySyncedOwnUsername: (username: string | null) => Promise<void>;
        updateBlockStatus: (jid: string, action: "block" | "unblock") => Promise<void>;
        updateDisableLinkPreviewsPrivacy: (isPreviewsDisabled: boolean) => Promise<void>;
        updateCallPrivacy: (value: import("../index.js").WAPrivacyCallValue) => Promise<void>;
        updateMessagesPrivacy: (value: import("../index.js").WAPrivacyMessagesValue) => Promise<void>;
        updateLastSeenPrivacy: (value: import("../index.js").WAPrivacyValue) => Promise<void>;
        updateOnlinePrivacy: (value: import("../index.js").WAPrivacyOnlineValue) => Promise<void>;
        updateProfilePicturePrivacy: (value: import("../index.js").WAPrivacyValue) => Promise<void>;
        updateStatusPrivacy: (value: import("../index.js").WAPrivacyValue) => Promise<void>;
        updateReadReceiptsPrivacy: (value: import("../index.js").WAReadReceiptsValue) => Promise<void>;
        updateGroupsAddPrivacy: (value: import("../index.js").WAPrivacyGroupAddValue) => Promise<void>;
        updateDefaultDisappearingMode: (duration: number) => Promise<void>;
        getBusinessProfile: (jid: string) => Promise<import("../index.js").WABusinessProfile | void>;
        resyncAppState: (collections: readonly ("critical_unblock_low" | "regular_high" | "regular_low" | "critical_block" | "regular")[], isInitialSync: boolean) => Promise<void>;
        chatModify: (mod: import("../index.js").ChatModification, jid: string) => Promise<void>;
        cleanDirtyBits: (type: "account_sync" | "groups", fromTimestamp?: number | string) => Promise<void>;
        addOrEditContact: (jid: string, contact: proto.SyncActionValue.IContactAction) => Promise<void>;
        removeContact: (jid: string) => Promise<void>;
        placeholderResendCache: CacheStore;
        getAgents: () => Promise<import("../index.js").BusinessAgent[]>;
        getChatAssignment: (jid: string) => Promise<import("../index.js").BusinessAgent | undefined>;
        getAssignedChats: (agent: string | import("../index.js").BusinessAgent) => Promise<string[]>;
        assignChat: (jid: string, agent: string | import("../index.js").BusinessAgent) => Promise<void>;
        unassignChat: (jid: string) => Promise<void>;
        addLabel: (jid: string, labels: import("../index.js").LabelActionBody) => Promise<void>;
        addChatLabel: (jid: string, labelId: string) => Promise<void>;
        removeChatLabel: (jid: string, labelId: string) => Promise<void>;
        addMessageLabel: (jid: string, messageId: string, labelId: string) => Promise<void>;
        removeMessageLabel: (jid: string, messageId: string, labelId: string) => Promise<void>;
        star: (jid: string, messages: {
            id: string;
            fromMe?: boolean;
        }[], star: boolean) => Promise<void>;
        addOrEditQuickReply: (quickReply: import("../Types/Bussines.js").QuickReplyAction) => Promise<void>;
        removeQuickReply: (timestamp: string) => Promise<void>;
        type: "md";
        ws: import("../Socket/Client/index.js").WebSocketClient;
        ev: import("../index.js").BaileysEventEmitter<BaileysEventMap> & {
            process(handler: (events: Partial<BaileysEventMap>) => void | Promise<void>): () => void;
            buffer(): void;
            createBufferedFunction<A extends any[], T>(work: (...args: A) => Promise<T>): (...args: A) => Promise<T>;
            flush(): boolean;
            isBuffering(): boolean;
            destroy(): void;
        };
        authState: {
            creds: import("../index.js").AuthenticationCreds;
            keys: import("../index.js").SignalKeyStoreWithRecordTransaction;
        };
        signalRepository: import("../index.js").SignalRepositoryWithLIDStore;
        user: import("../index.js").Contact | undefined;
        generateMessageTag: () => string;
        query: (node: import("../index.js").BinaryNode, timeoutMs?: number) => Promise<any>;
        waitForMessage: <T>(msgId: string, timeoutMs?: number | undefined) => Promise<T>;
        waitForSocketOpen: () => Promise<void>;
        sendRawMessage: (data: Uint8Array | Buffer) => Promise<void>;
        sendNode: (frame: import("../index.js").BinaryNode) => Promise<void>;
        logout: (msg?: string) => Promise<void>;
        end: (error: Error | undefined) => Promise<void>;
        connect: () => Promise<void>;
        disconnect: (error?: Error) => Promise<void>;
        destroy: (error?: Error) => Promise<void>;
        getStatus: () => SocketStatus;
        registerSocketEndHandler: (handler: (error: Error | undefined) => void | Promise<void>) => void;
        registerConnectionEndHandler: (handler: (error: Error | undefined) => void | Promise<void>) => void;
        onUnexpectedError: (err: Error | Boom, msg: string) => void;
        uploadPreKeys: (count?: number) => Promise<void>;
        uploadPreKeysToServerIfRequired: () => Promise<void>;
        digestKeyBundle: () => Promise<void>;
        rotateSignedPreKey: () => Promise<void>;
        requestPairingCode: (phoneNumber: string, customPairingCode?: string) => Promise<string>;
        updateServerTimeOffset: ({ attrs }: import("../index.js").BinaryNode) => void;
        sendUnifiedSession: () => Promise<void>;
        wamBuffer: import("../index.js").BinaryInfo;
        waitForConnectionUpdate: (check: (update: Partial<import("../index.js").ConnectionState>) => Promise<boolean | undefined>, timeoutMs?: number) => Promise<void>;
        sendWAMBuffer: (wamBuffer: Buffer) => Promise<any>;
        executeUSyncQuery: (usyncQuery: import("../index.js").USyncQuery) => Promise<import("../index.js").USyncQueryResult | undefined>;
        onWhatsApp: (...phoneNumber: string[]) => Promise<{
            jid: string;
            exists: boolean;
        }[] | undefined>;
        fetchAccountReachoutTimelock: () => Promise<import("../index.js").ReachoutTimelockState>;
        fetchNewChatMessageCap: () => Promise<import("../index.js").NewChatMessageCapInfo>;
    } & {
        readonly status: SocketStatus;
    };
    /** starts connecting and returns at once. Use `waitForOpen()` to wait for a login. */
    start(): {
        sock: {
            communityMetadata: (jid: string) => Promise<GroupMetadata>;
            communityCreate: (subject: string, body: string) => Promise<GroupMetadata | null>;
            communityCreateGroup: (subject: string, participants: string[], parentCommunityJid: string) => Promise<GroupMetadata | null>;
            communityLeave: (id: string) => Promise<void>;
            communityUpdateSubject: (jid: string, subject: string) => Promise<void>;
            communityLinkGroup: (groupJid: string, parentCommunityJid: string) => Promise<void>;
            communityUnlinkGroup: (groupJid: string, parentCommunityJid: string) => Promise<void>;
            communityFetchLinkedGroups: (jid: string) => Promise<{
                communityJid: string;
                isCommunity: boolean;
                linkedGroups: {
                    id: string | undefined;
                    subject: string;
                    creation: number | undefined;
                    owner: string | undefined;
                    size: number | undefined;
                }[];
            }>;
            communityRequestParticipantsList: (jid: string) => Promise<{
                [key: string]: string;
            }[]>;
            communityRequestParticipantsUpdate: (jid: string, participants: string[], action: "approve" | "reject") => Promise<{
                status: string;
                jid: string | undefined;
            }[]>;
            communityParticipantsUpdate: (jid: string, participants: string[], action: import("../index.js").ParticipantAction) => Promise<{
                status: string;
                jid: string | undefined;
                content: import("../index.js").BinaryNode;
            }[]>;
            communityUpdateDescription: (jid: string, description?: string) => Promise<void>;
            communityInviteCode: (jid: string) => Promise<string | undefined>;
            communityRevokeInvite: (jid: string) => Promise<string | undefined>;
            communityAcceptInvite: (code: string) => Promise<string | undefined>;
            communityRevokeInviteV4: (communityJid: string, invitedJid: string) => Promise<boolean>;
            communityAcceptInviteV4: (key: string | WAMessageKey, inviteMessage: proto.Message.IGroupInviteMessage) => Promise<any>;
            communityGetInviteInfo: (code: string) => Promise<GroupMetadata>;
            communityToggleEphemeral: (jid: string, ephemeralExpiration: number) => Promise<void>;
            communitySettingUpdate: (jid: string, setting: "announcement" | "not_announcement" | "locked" | "unlocked") => Promise<void>;
            communityMemberAddMode: (jid: string, mode: "admin_add" | "all_member_add") => Promise<void>;
            communityJoinApprovalMode: (jid: string, mode: "on" | "off") => Promise<void>;
            communityFetchAllParticipating: () => Promise<{
                [_: string]: GroupMetadata;
            }>;
            logger: import("../Utils/logger.js").ILogger;
            getOrderDetails: (orderId: string, tokenBase64: string) => Promise<import("../index.js").OrderDetails>;
            getCatalog: ({ jid, limit, cursor }: import("../index.js").GetCatalogOptions) => Promise<{
                products: import("../index.js").Product[];
                nextPageCursor: string | undefined;
            }>;
            getCollections: (jid?: string, limit?: number) => Promise<{
                collections: import("../index.js").CatalogCollection[];
            }>;
            productCreate: (create: import("../index.js").ProductCreate) => Promise<import("../index.js").Product>;
            productDelete: (productIds: string[]) => Promise<{
                deleted: number;
            }>;
            productUpdate: (productId: string, update: import("../index.js").ProductUpdate) => Promise<import("../index.js").Product>;
            updateBussinesProfile: (args: import("../Types/Bussines.js").UpdateBussinesProfileProps) => Promise<any>;
            updateCoverPhoto: (photo: import("../index.js").WAMediaUpload) => Promise<number>;
            removeCoverPhoto: (id: string) => Promise<any>;
            sendMessageAck: (node: import("../index.js").BinaryNode, errorCode?: number) => Promise<void>;
            sendRetryRequest: (node: import("../index.js").BinaryNode, forceIncludeKeys?: boolean, statusSessionMode?: 0 | 2 | 1 | 3 | undefined, decodedStatusKind?: import("../index.js").WAMessage["statusKind"]) => Promise<void>;
            rejectCall: (callId: string, callFrom: string) => Promise<void>;
            setCallStanzaHandler: (handler: import("../index.js").CallStanzaHandler | undefined) => void;
            fetchMessageHistory: (count: number, oldestMsgKey: WAMessageKey, oldestMsgTimestamp: number | import("long").default) => Promise<string>;
            requestPlaceholderResend: (messageKey: WAMessageKey, msgData?: Partial<import("../index.js").WAMessage>) => Promise<string | undefined>;
            importGroupHistoryBundle: (message: import("../index.js").WAMessage) => Promise<import("../index.js").WAMessage[]>;
            messageRetryManager: import("../index.js").MessageRetryManager | null;
            userDevicesCache: import("../index.js").PossiblyExtendedCacheStore | NodeCache<import("../index.js").JidWithDevice[]>;
            devicesMutex: {
                mutex<T>(code: () => Promise<T> | T): Promise<T>;
            };
            scheduledMessageCache: CacheStore;
            unscheduleMessage: (jid: string, key: WAMessageKey) => Promise<void>;
            issuePrivacyTokens: (jids: string[], timestamp?: number) => Promise<any>;
            assertSessions: (jids: string[], force?: boolean) => Promise<boolean>;
            relayMessage: (jid: string, message: proto.IMessage, options: import("../index.js").MessageRelayOptions) => Promise<string>;
            sendGroupHistory: (groupJid: string, receivers: string[], messages: import("../index.js").WAMessage[], options?: import("../index.js").SendGroupHistoryOptions) => Promise<import("../index.js").SendGroupHistoryResult>;
            resetGroupSenderKeyMemory: (jid: string) => Promise<void>;
            sendReceipt: (jid: string, participant: string | undefined, messageIds: string[], type: import("../index.js").MessageReceiptType, receiptClass?: "status") => Promise<void>;
            sendReceipts: (keys: WAMessageKey[], type: import("../index.js").MessageReceiptType) => Promise<void>;
            readMessages: (keys: WAMessageKey[]) => Promise<void>;
            refreshMediaConn: (forceGet?: boolean) => Promise<import("../index.js").MediaConnInfo>;
            getMediaHost: () => string;
            getMediaUrl: (directPath: string) => string;
            downloadMediaMessage: <Type extends "buffer" | "stream">(message: import("../index.js").WAMessage, type: Type, options: import("../index.js").MediaDownloadOptions, ctx?: {
                reuploadRequest: (msg: import("../index.js").WAMessage) => Promise<import("../index.js").WAMessage>;
                logger: import("../Utils/logger.js").ILogger;
            } | undefined) => Promise<Type extends "buffer" ? Buffer<ArrayBufferLike> : import("stream").Transform>;
            downloadContentFromMessage: ({ mediaKey, directPath, url }: import("../index.js").DownloadableMessage, type: import("../index.js").MediaType, opts?: import("../index.js").MediaDownloadOptions) => Promise<import("stream").Transform>;
            waUploadToServer: import("../index.js").WAMediaUploadFunction;
            fetchPrivacySettings: (force?: boolean) => Promise<{
                [_: string]: string;
            }>;
            sendPeerDataOperationMessage: (pdoMessage: proto.Message.IPeerDataOperationRequestMessage) => Promise<string>;
            createParticipantNodes: (recipientJids: string[], message: proto.IMessage, extraAttrs?: import("../index.js").BinaryNode["attrs"], dsmMessage?: proto.IMessage, optional?: boolean) => Promise<{
                nodes: import("../index.js").BinaryNode[];
                shouldIncludeDeviceIdentity: boolean;
                failures?: undefined;
            } | {
                nodes: import("../index.js").BinaryNode[];
                shouldIncludeDeviceIdentity: boolean;
                failures: {
                    jid: string;
                    cause: unknown;
                }[];
            }>;
            getUSyncDevices: (jids: string[], useCache: boolean, ignoreZeroDevices: boolean) => Promise<(import("../index.js").JidWithDevice & {
                jid: string;
            })[]>;
            updateMemberLabel: (jid: string, memberLabel: string) => Promise<string>;
            updateMediaMessage: (message: import("../index.js").WAMessage) => Promise<import("../index.js").WAMessage>;
            sendMessage: (jid: string, content: import("../index.js").AnyMessageContent, options?: import("../index.js").MiscMessageGenerationOptions) => Promise<import("../index.js").WAMessage | undefined>;
            newsletterCreate: (name: string, description?: string) => Promise<import("../index.js").NewsletterMetadata>;
            newsletterUpdate: (jid: string, updates: import("../index.js").NewsletterUpdate) => Promise<unknown>;
            newsletterSubscribers: (jid: string) => Promise<{
                subscribers: number;
            }>;
            newsletterMetadata: (type: "invite" | "jid", key: string) => Promise<import("../index.js").NewsletterMetadata | null>;
            newsletterFollow: (jid: string) => Promise<unknown>;
            newsletterUnfollow: (jid: string) => Promise<unknown>;
            newsletterMute: (jid: string) => Promise<unknown>;
            newsletterUnmute: (jid: string) => Promise<unknown>;
            newsletterUpdateName: (jid: string, name: string) => Promise<unknown>;
            newsletterUpdateDescription: (jid: string, description: string) => Promise<unknown>;
            newsletterUpdatePicture: (jid: string, content: import("../index.js").WAMediaUpload) => Promise<unknown>;
            newsletterRemovePicture: (jid: string) => Promise<unknown>;
            newsletterReactMessage: (jid: string, serverId: string, reaction?: string) => Promise<void>;
            newsletterFetchMessages: (jid: string, count: number, since: number, after: number) => Promise<any>;
            subscribeNewsletterUpdates: (jid: string) => Promise<{
                duration: string;
            } | null>;
            newsletterAdminCount: (jid: string) => Promise<number>;
            newsletterChangeOwner: (jid: string, newOwnerJid: string) => Promise<void>;
            newsletterDemote: (jid: string, userJid: string) => Promise<void>;
            newsletterDelete: (jid: string) => Promise<void>;
            groupMetadata: (jid: string) => Promise<GroupMetadata>;
            groupCreate: (subject: string, participants: string[], options?: import("../index.js").GroupCreateOptions) => Promise<GroupMetadata>;
            groupLeave: (id: string) => Promise<void>;
            groupUpdateSubject: (jid: string, subject: string) => Promise<void>;
            groupRequestParticipantsList: (jid: string) => Promise<{
                [key: string]: string;
            }[]>;
            groupRequestParticipantsUpdate: (jid: string, participants: string[], action: "approve" | "reject") => Promise<{
                status: string;
                jid: string | undefined;
            }[]>;
            groupParticipantsUpdate: (jid: string, participants: string[], action: import("../index.js").ParticipantAction) => Promise<{
                content: import("../index.js").BinaryNode;
                phoneNumber?: string | undefined;
                status: string;
                jid: string | undefined;
            }[]>;
            groupUpdateDescription: (jid: string, description?: string) => Promise<void>;
            groupInviteCode: (jid: string) => Promise<string | undefined>;
            groupRevokeInvite: (jid: string) => Promise<string | undefined>;
            groupAcceptInvite: (code: string) => Promise<string | undefined>;
            groupRevokeInviteV4: (groupJid: string, invitedJid: string) => Promise<boolean>;
            groupAcceptInviteV4: (key: string | WAMessageKey, inviteMessage: proto.Message.IGroupInviteMessage) => Promise<any>;
            groupGetInviteInfo: (code: string) => Promise<GroupMetadata>;
            groupToggleEphemeral: (jid: string, ephemeralExpiration: number) => Promise<void>;
            groupSettingUpdate: (jid: string, setting: "announcement" | "not_announcement" | "locked" | "unlocked") => Promise<void>;
            groupMemberAddMode: (jid: string, mode: "admin_add" | "all_member_add") => Promise<void>;
            groupMemberShareHistoryMode: (jid: string, mode: "admin_share" | "all_member_share") => Promise<void>;
            groupJoinApprovalMode: (jid: string, mode: "on" | "off") => Promise<void>;
            groupFetchAllParticipating: () => Promise<{
                [_: string]: GroupMetadata;
            }>;
            serverProps: {
                privacyTokenOn1to1: boolean;
                profilePicPrivacyToken: boolean;
                lidTrustedTokenIssueToLid: boolean;
            };
            messageSecretStore: import("../index.js").MessageSecretStore;
            createCallLink: (type: "audio" | "video", event?: {
                startTime: number;
            }, timeoutMs?: number) => Promise<string | undefined>;
            getBotListV2: () => Promise<import("../index.js").BotListInfo[]>;
            messageMutex: import("../Utils/make-mutex.js").KeyedMutex;
            receiptMutex: import("../Utils/make-mutex.js").KeyedMutex;
            appStatePatchMutex: import("../Utils/make-mutex.js").KeyedMutex;
            notificationMutex: {
                mutex<T>(code: () => Promise<T> | T): Promise<T>;
            };
            upsertMessage: (msg: import("../index.js").WAMessage, type: import("../index.js").MessageUpsertType) => Promise<void>;
            appPatch: (patchCreate: import("../index.js").WAPatchCreate) => Promise<void>;
            sendPresenceUpdate: (type: import("../index.js").WAPresence, toJid?: string) => Promise<void>;
            presenceSubscribe: (toJid: string) => Promise<void>;
            profilePictureUrl: (jid: string, type?: "preview" | "image", timeoutMs?: number) => Promise<string | undefined>;
            fetchBlocklist: () => Promise<(string | undefined)[]>;
            fetchStatus: (...jids: string[]) => Promise<import("../index.js").USyncQueryResultList[] | undefined>;
            fetchDisappearingDuration: (...jids: string[]) => Promise<import("../index.js").USyncQueryResultList[] | undefined>;
            updateProfilePicture: (jid: string, content: import("../index.js").WAMediaUpload, dimensions?: {
                width: number;
                height: number;
            }) => Promise<void>;
            removeProfilePicture: (jid: string) => Promise<void>;
            updateProfileStatus: (status: string) => Promise<void>;
            updateProfileName: (name: string) => Promise<void>;
            getUsername: () => Promise<import("../index.js").UsernameInfo>;
            setUsername: (username: string) => Promise<void>;
            removeUsername: () => Promise<void>;
            checkUsernameAvailability: (username: string) => Promise<import("../index.js").UsernameAvailability>;
            setUsernameKey: (key: string) => Promise<void>;
            removeUsernameKey: () => Promise<void>;
            resolveUsername: (username: string, { key }?: {
                key?: string;
            }) => Promise<import("../index.js").ResolvedUsername>;
            fetchUsernames: (...jids: string[]) => Promise<{
                id: string;
                username: string | null;
            }[]>;
            learnUsernames: (updates: import("../index.js").UsernameUpdate[]) => void;
            applySyncedOwnUsername: (username: string | null) => Promise<void>;
            updateBlockStatus: (jid: string, action: "block" | "unblock") => Promise<void>;
            updateDisableLinkPreviewsPrivacy: (isPreviewsDisabled: boolean) => Promise<void>;
            updateCallPrivacy: (value: import("../index.js").WAPrivacyCallValue) => Promise<void>;
            updateMessagesPrivacy: (value: import("../index.js").WAPrivacyMessagesValue) => Promise<void>;
            updateLastSeenPrivacy: (value: import("../index.js").WAPrivacyValue) => Promise<void>;
            updateOnlinePrivacy: (value: import("../index.js").WAPrivacyOnlineValue) => Promise<void>;
            updateProfilePicturePrivacy: (value: import("../index.js").WAPrivacyValue) => Promise<void>;
            updateStatusPrivacy: (value: import("../index.js").WAPrivacyValue) => Promise<void>;
            updateReadReceiptsPrivacy: (value: import("../index.js").WAReadReceiptsValue) => Promise<void>;
            updateGroupsAddPrivacy: (value: import("../index.js").WAPrivacyGroupAddValue) => Promise<void>;
            updateDefaultDisappearingMode: (duration: number) => Promise<void>;
            getBusinessProfile: (jid: string) => Promise<import("../index.js").WABusinessProfile | void>;
            resyncAppState: (collections: readonly ("critical_unblock_low" | "regular_high" | "regular_low" | "critical_block" | "regular")[], isInitialSync: boolean) => Promise<void>;
            chatModify: (mod: import("../index.js").ChatModification, jid: string) => Promise<void>;
            cleanDirtyBits: (type: "account_sync" | "groups", fromTimestamp?: number | string) => Promise<void>;
            addOrEditContact: (jid: string, contact: proto.SyncActionValue.IContactAction) => Promise<void>;
            removeContact: (jid: string) => Promise<void>;
            placeholderResendCache: CacheStore;
            getAgents: () => Promise<import("../index.js").BusinessAgent[]>;
            getChatAssignment: (jid: string) => Promise<import("../index.js").BusinessAgent | undefined>;
            getAssignedChats: (agent: string | import("../index.js").BusinessAgent) => Promise<string[]>;
            assignChat: (jid: string, agent: string | import("../index.js").BusinessAgent) => Promise<void>;
            unassignChat: (jid: string) => Promise<void>;
            addLabel: (jid: string, labels: import("../index.js").LabelActionBody) => Promise<void>;
            addChatLabel: (jid: string, labelId: string) => Promise<void>;
            removeChatLabel: (jid: string, labelId: string) => Promise<void>;
            addMessageLabel: (jid: string, messageId: string, labelId: string) => Promise<void>;
            removeMessageLabel: (jid: string, messageId: string, labelId: string) => Promise<void>;
            star: (jid: string, messages: {
                id: string;
                fromMe?: boolean;
            }[], star: boolean) => Promise<void>;
            addOrEditQuickReply: (quickReply: import("../Types/Bussines.js").QuickReplyAction) => Promise<void>;
            removeQuickReply: (timestamp: string) => Promise<void>;
            type: "md";
            ws: import("../Socket/Client/index.js").WebSocketClient;
            ev: import("../index.js").BaileysEventEmitter<BaileysEventMap> & {
                process(handler: (events: Partial<BaileysEventMap>) => void | Promise<void>): () => void;
                buffer(): void;
                createBufferedFunction<A extends any[], T>(work: (...args: A) => Promise<T>): (...args: A) => Promise<T>;
                flush(): boolean;
                isBuffering(): boolean;
                destroy(): void;
            };
            authState: {
                creds: import("../index.js").AuthenticationCreds;
                keys: import("../index.js").SignalKeyStoreWithRecordTransaction;
            };
            signalRepository: import("../index.js").SignalRepositoryWithLIDStore;
            user: import("../index.js").Contact | undefined;
            generateMessageTag: () => string;
            query: (node: import("../index.js").BinaryNode, timeoutMs?: number) => Promise<any>;
            waitForMessage: <T>(msgId: string, timeoutMs?: number | undefined) => Promise<T>;
            waitForSocketOpen: () => Promise<void>;
            sendRawMessage: (data: Uint8Array | Buffer) => Promise<void>;
            sendNode: (frame: import("../index.js").BinaryNode) => Promise<void>;
            logout: (msg?: string) => Promise<void>;
            end: (error: Error | undefined) => Promise<void>;
            connect: () => Promise<void>;
            disconnect: (error?: Error) => Promise<void>;
            destroy: (error?: Error) => Promise<void>;
            getStatus: () => SocketStatus;
            registerSocketEndHandler: (handler: (error: Error | undefined) => void | Promise<void>) => void;
            registerConnectionEndHandler: (handler: (error: Error | undefined) => void | Promise<void>) => void;
            onUnexpectedError: (err: Error | Boom, msg: string) => void;
            uploadPreKeys: (count?: number) => Promise<void>;
            uploadPreKeysToServerIfRequired: () => Promise<void>;
            digestKeyBundle: () => Promise<void>;
            rotateSignedPreKey: () => Promise<void>;
            requestPairingCode: (phoneNumber: string, customPairingCode?: string) => Promise<string>;
            updateServerTimeOffset: ({ attrs }: import("../index.js").BinaryNode) => void;
            sendUnifiedSession: () => Promise<void>;
            wamBuffer: import("../index.js").BinaryInfo;
            waitForConnectionUpdate: (check: (update: Partial<import("../index.js").ConnectionState>) => Promise<boolean | undefined>, timeoutMs?: number) => Promise<void>;
            sendWAMBuffer: (wamBuffer: Buffer) => Promise<any>;
            executeUSyncQuery: (usyncQuery: import("../index.js").USyncQuery) => Promise<import("../index.js").USyncQueryResult | undefined>;
            onWhatsApp: (...phoneNumber: string[]) => Promise<{
                jid: string;
                exists: boolean;
            }[] | undefined>;
            fetchAccountReachoutTimelock: () => Promise<import("../index.js").ReachoutTimelockState>;
            fetchNewChatMessageCap: () => Promise<import("../index.js").NewChatMessageCapInfo>;
        } & {
            readonly status: SocketStatus;
        };
        start(): /*elided*/ any;
        /** resolves when the socket is logged in, rejects after `timeoutMs` or on a fatal stop */
        waitForOpen(timeoutMs?: number): Promise<void>;
        /** closes the connection and stays closed. `start()` is not allowed afterwards; build a new manager. */
        stop(): Promise<void>;
        /** unlinks this device from the account */
        logout(reason?: string): Promise<void>;
        on<K extends keyof ConnectionManagerEvents>(name: K, listener: ConnectionManagerEvents[K]): /*elided*/ any;
        off<K extends keyof ConnectionManagerEvents>(name: K, listener: ConnectionManagerEvents[K]): /*elided*/ any;
        /** a recent message by key, or undefined. Useful as a poll source for the message handler. */
        getCachedMessage(key: WAMessageKey): proto.IMessage | undefined;
        readonly stats: {
            pairingRequests: number;
            status: SocketStatus;
            fatalReason: FatalReason | undefined;
            opened: number;
            reconnects: number;
            lastOpenAt: number | undefined;
        };
    };
    /** resolves when the socket is logged in, rejects after `timeoutMs` or on a fatal stop */
    waitForOpen(timeoutMs?: number): Promise<void>;
    /** closes the connection and stays closed. `start()` is not allowed afterwards; build a new manager. */
    stop(): Promise<void>;
    /** unlinks this device from the account */
    logout(reason?: string): Promise<void>;
    on<K extends keyof ConnectionManagerEvents>(name: K, listener: ConnectionManagerEvents[K]): {
        sock: {
            communityMetadata: (jid: string) => Promise<GroupMetadata>;
            communityCreate: (subject: string, body: string) => Promise<GroupMetadata | null>;
            communityCreateGroup: (subject: string, participants: string[], parentCommunityJid: string) => Promise<GroupMetadata | null>;
            communityLeave: (id: string) => Promise<void>;
            communityUpdateSubject: (jid: string, subject: string) => Promise<void>;
            communityLinkGroup: (groupJid: string, parentCommunityJid: string) => Promise<void>;
            communityUnlinkGroup: (groupJid: string, parentCommunityJid: string) => Promise<void>;
            communityFetchLinkedGroups: (jid: string) => Promise<{
                communityJid: string;
                isCommunity: boolean;
                linkedGroups: {
                    id: string | undefined;
                    subject: string;
                    creation: number | undefined;
                    owner: string | undefined;
                    size: number | undefined;
                }[];
            }>;
            communityRequestParticipantsList: (jid: string) => Promise<{
                [key: string]: string;
            }[]>;
            communityRequestParticipantsUpdate: (jid: string, participants: string[], action: "approve" | "reject") => Promise<{
                status: string;
                jid: string | undefined;
            }[]>;
            communityParticipantsUpdate: (jid: string, participants: string[], action: import("../index.js").ParticipantAction) => Promise<{
                status: string;
                jid: string | undefined;
                content: import("../index.js").BinaryNode;
            }[]>;
            communityUpdateDescription: (jid: string, description?: string) => Promise<void>;
            communityInviteCode: (jid: string) => Promise<string | undefined>;
            communityRevokeInvite: (jid: string) => Promise<string | undefined>;
            communityAcceptInvite: (code: string) => Promise<string | undefined>;
            communityRevokeInviteV4: (communityJid: string, invitedJid: string) => Promise<boolean>;
            communityAcceptInviteV4: (key: string | WAMessageKey, inviteMessage: proto.Message.IGroupInviteMessage) => Promise<any>;
            communityGetInviteInfo: (code: string) => Promise<GroupMetadata>;
            communityToggleEphemeral: (jid: string, ephemeralExpiration: number) => Promise<void>;
            communitySettingUpdate: (jid: string, setting: "announcement" | "not_announcement" | "locked" | "unlocked") => Promise<void>;
            communityMemberAddMode: (jid: string, mode: "admin_add" | "all_member_add") => Promise<void>;
            communityJoinApprovalMode: (jid: string, mode: "on" | "off") => Promise<void>;
            communityFetchAllParticipating: () => Promise<{
                [_: string]: GroupMetadata;
            }>;
            logger: import("../Utils/logger.js").ILogger;
            getOrderDetails: (orderId: string, tokenBase64: string) => Promise<import("../index.js").OrderDetails>;
            getCatalog: ({ jid, limit, cursor }: import("../index.js").GetCatalogOptions) => Promise<{
                products: import("../index.js").Product[];
                nextPageCursor: string | undefined;
            }>;
            getCollections: (jid?: string, limit?: number) => Promise<{
                collections: import("../index.js").CatalogCollection[];
            }>;
            productCreate: (create: import("../index.js").ProductCreate) => Promise<import("../index.js").Product>;
            productDelete: (productIds: string[]) => Promise<{
                deleted: number;
            }>;
            productUpdate: (productId: string, update: import("../index.js").ProductUpdate) => Promise<import("../index.js").Product>;
            updateBussinesProfile: (args: import("../Types/Bussines.js").UpdateBussinesProfileProps) => Promise<any>;
            updateCoverPhoto: (photo: import("../index.js").WAMediaUpload) => Promise<number>;
            removeCoverPhoto: (id: string) => Promise<any>;
            sendMessageAck: (node: import("../index.js").BinaryNode, errorCode?: number) => Promise<void>;
            sendRetryRequest: (node: import("../index.js").BinaryNode, forceIncludeKeys?: boolean, statusSessionMode?: 0 | 2 | 1 | 3 | undefined, decodedStatusKind?: import("../index.js").WAMessage["statusKind"]) => Promise<void>;
            rejectCall: (callId: string, callFrom: string) => Promise<void>;
            setCallStanzaHandler: (handler: import("../index.js").CallStanzaHandler | undefined) => void;
            fetchMessageHistory: (count: number, oldestMsgKey: WAMessageKey, oldestMsgTimestamp: number | import("long").default) => Promise<string>;
            requestPlaceholderResend: (messageKey: WAMessageKey, msgData?: Partial<import("../index.js").WAMessage>) => Promise<string | undefined>;
            importGroupHistoryBundle: (message: import("../index.js").WAMessage) => Promise<import("../index.js").WAMessage[]>;
            messageRetryManager: import("../index.js").MessageRetryManager | null;
            userDevicesCache: import("../index.js").PossiblyExtendedCacheStore | NodeCache<import("../index.js").JidWithDevice[]>;
            devicesMutex: {
                mutex<T>(code: () => Promise<T> | T): Promise<T>;
            };
            scheduledMessageCache: CacheStore;
            unscheduleMessage: (jid: string, key: WAMessageKey) => Promise<void>;
            issuePrivacyTokens: (jids: string[], timestamp?: number) => Promise<any>;
            assertSessions: (jids: string[], force?: boolean) => Promise<boolean>;
            relayMessage: (jid: string, message: proto.IMessage, options: import("../index.js").MessageRelayOptions) => Promise<string>;
            sendGroupHistory: (groupJid: string, receivers: string[], messages: import("../index.js").WAMessage[], options?: import("../index.js").SendGroupHistoryOptions) => Promise<import("../index.js").SendGroupHistoryResult>;
            resetGroupSenderKeyMemory: (jid: string) => Promise<void>;
            sendReceipt: (jid: string, participant: string | undefined, messageIds: string[], type: import("../index.js").MessageReceiptType, receiptClass?: "status") => Promise<void>;
            sendReceipts: (keys: WAMessageKey[], type: import("../index.js").MessageReceiptType) => Promise<void>;
            readMessages: (keys: WAMessageKey[]) => Promise<void>;
            refreshMediaConn: (forceGet?: boolean) => Promise<import("../index.js").MediaConnInfo>;
            getMediaHost: () => string;
            getMediaUrl: (directPath: string) => string;
            downloadMediaMessage: <Type extends "buffer" | "stream">(message: import("../index.js").WAMessage, type: Type, options: import("../index.js").MediaDownloadOptions, ctx?: {
                reuploadRequest: (msg: import("../index.js").WAMessage) => Promise<import("../index.js").WAMessage>;
                logger: import("../Utils/logger.js").ILogger;
            } | undefined) => Promise<Type extends "buffer" ? Buffer<ArrayBufferLike> : import("stream").Transform>;
            downloadContentFromMessage: ({ mediaKey, directPath, url }: import("../index.js").DownloadableMessage, type: import("../index.js").MediaType, opts?: import("../index.js").MediaDownloadOptions) => Promise<import("stream").Transform>;
            waUploadToServer: import("../index.js").WAMediaUploadFunction;
            fetchPrivacySettings: (force?: boolean) => Promise<{
                [_: string]: string;
            }>;
            sendPeerDataOperationMessage: (pdoMessage: proto.Message.IPeerDataOperationRequestMessage) => Promise<string>;
            createParticipantNodes: (recipientJids: string[], message: proto.IMessage, extraAttrs?: import("../index.js").BinaryNode["attrs"], dsmMessage?: proto.IMessage, optional?: boolean) => Promise<{
                nodes: import("../index.js").BinaryNode[];
                shouldIncludeDeviceIdentity: boolean;
                failures?: undefined;
            } | {
                nodes: import("../index.js").BinaryNode[];
                shouldIncludeDeviceIdentity: boolean;
                failures: {
                    jid: string;
                    cause: unknown;
                }[];
            }>;
            getUSyncDevices: (jids: string[], useCache: boolean, ignoreZeroDevices: boolean) => Promise<(import("../index.js").JidWithDevice & {
                jid: string;
            })[]>;
            updateMemberLabel: (jid: string, memberLabel: string) => Promise<string>;
            updateMediaMessage: (message: import("../index.js").WAMessage) => Promise<import("../index.js").WAMessage>;
            sendMessage: (jid: string, content: import("../index.js").AnyMessageContent, options?: import("../index.js").MiscMessageGenerationOptions) => Promise<import("../index.js").WAMessage | undefined>;
            newsletterCreate: (name: string, description?: string) => Promise<import("../index.js").NewsletterMetadata>;
            newsletterUpdate: (jid: string, updates: import("../index.js").NewsletterUpdate) => Promise<unknown>;
            newsletterSubscribers: (jid: string) => Promise<{
                subscribers: number;
            }>;
            newsletterMetadata: (type: "invite" | "jid", key: string) => Promise<import("../index.js").NewsletterMetadata | null>;
            newsletterFollow: (jid: string) => Promise<unknown>;
            newsletterUnfollow: (jid: string) => Promise<unknown>;
            newsletterMute: (jid: string) => Promise<unknown>;
            newsletterUnmute: (jid: string) => Promise<unknown>;
            newsletterUpdateName: (jid: string, name: string) => Promise<unknown>;
            newsletterUpdateDescription: (jid: string, description: string) => Promise<unknown>;
            newsletterUpdatePicture: (jid: string, content: import("../index.js").WAMediaUpload) => Promise<unknown>;
            newsletterRemovePicture: (jid: string) => Promise<unknown>;
            newsletterReactMessage: (jid: string, serverId: string, reaction?: string) => Promise<void>;
            newsletterFetchMessages: (jid: string, count: number, since: number, after: number) => Promise<any>;
            subscribeNewsletterUpdates: (jid: string) => Promise<{
                duration: string;
            } | null>;
            newsletterAdminCount: (jid: string) => Promise<number>;
            newsletterChangeOwner: (jid: string, newOwnerJid: string) => Promise<void>;
            newsletterDemote: (jid: string, userJid: string) => Promise<void>;
            newsletterDelete: (jid: string) => Promise<void>;
            groupMetadata: (jid: string) => Promise<GroupMetadata>;
            groupCreate: (subject: string, participants: string[], options?: import("../index.js").GroupCreateOptions) => Promise<GroupMetadata>;
            groupLeave: (id: string) => Promise<void>;
            groupUpdateSubject: (jid: string, subject: string) => Promise<void>;
            groupRequestParticipantsList: (jid: string) => Promise<{
                [key: string]: string;
            }[]>;
            groupRequestParticipantsUpdate: (jid: string, participants: string[], action: "approve" | "reject") => Promise<{
                status: string;
                jid: string | undefined;
            }[]>;
            groupParticipantsUpdate: (jid: string, participants: string[], action: import("../index.js").ParticipantAction) => Promise<{
                content: import("../index.js").BinaryNode;
                phoneNumber?: string | undefined;
                status: string;
                jid: string | undefined;
            }[]>;
            groupUpdateDescription: (jid: string, description?: string) => Promise<void>;
            groupInviteCode: (jid: string) => Promise<string | undefined>;
            groupRevokeInvite: (jid: string) => Promise<string | undefined>;
            groupAcceptInvite: (code: string) => Promise<string | undefined>;
            groupRevokeInviteV4: (groupJid: string, invitedJid: string) => Promise<boolean>;
            groupAcceptInviteV4: (key: string | WAMessageKey, inviteMessage: proto.Message.IGroupInviteMessage) => Promise<any>;
            groupGetInviteInfo: (code: string) => Promise<GroupMetadata>;
            groupToggleEphemeral: (jid: string, ephemeralExpiration: number) => Promise<void>;
            groupSettingUpdate: (jid: string, setting: "announcement" | "not_announcement" | "locked" | "unlocked") => Promise<void>;
            groupMemberAddMode: (jid: string, mode: "admin_add" | "all_member_add") => Promise<void>;
            groupMemberShareHistoryMode: (jid: string, mode: "admin_share" | "all_member_share") => Promise<void>;
            groupJoinApprovalMode: (jid: string, mode: "on" | "off") => Promise<void>;
            groupFetchAllParticipating: () => Promise<{
                [_: string]: GroupMetadata;
            }>;
            serverProps: {
                privacyTokenOn1to1: boolean;
                profilePicPrivacyToken: boolean;
                lidTrustedTokenIssueToLid: boolean;
            };
            messageSecretStore: import("../index.js").MessageSecretStore;
            createCallLink: (type: "audio" | "video", event?: {
                startTime: number;
            }, timeoutMs?: number) => Promise<string | undefined>;
            getBotListV2: () => Promise<import("../index.js").BotListInfo[]>;
            messageMutex: import("../Utils/make-mutex.js").KeyedMutex;
            receiptMutex: import("../Utils/make-mutex.js").KeyedMutex;
            appStatePatchMutex: import("../Utils/make-mutex.js").KeyedMutex;
            notificationMutex: {
                mutex<T>(code: () => Promise<T> | T): Promise<T>;
            };
            upsertMessage: (msg: import("../index.js").WAMessage, type: import("../index.js").MessageUpsertType) => Promise<void>;
            appPatch: (patchCreate: import("../index.js").WAPatchCreate) => Promise<void>;
            sendPresenceUpdate: (type: import("../index.js").WAPresence, toJid?: string) => Promise<void>;
            presenceSubscribe: (toJid: string) => Promise<void>;
            profilePictureUrl: (jid: string, type?: "preview" | "image", timeoutMs?: number) => Promise<string | undefined>;
            fetchBlocklist: () => Promise<(string | undefined)[]>;
            fetchStatus: (...jids: string[]) => Promise<import("../index.js").USyncQueryResultList[] | undefined>;
            fetchDisappearingDuration: (...jids: string[]) => Promise<import("../index.js").USyncQueryResultList[] | undefined>;
            updateProfilePicture: (jid: string, content: import("../index.js").WAMediaUpload, dimensions?: {
                width: number;
                height: number;
            }) => Promise<void>;
            removeProfilePicture: (jid: string) => Promise<void>;
            updateProfileStatus: (status: string) => Promise<void>;
            updateProfileName: (name: string) => Promise<void>;
            getUsername: () => Promise<import("../index.js").UsernameInfo>;
            setUsername: (username: string) => Promise<void>;
            removeUsername: () => Promise<void>;
            checkUsernameAvailability: (username: string) => Promise<import("../index.js").UsernameAvailability>;
            setUsernameKey: (key: string) => Promise<void>;
            removeUsernameKey: () => Promise<void>;
            resolveUsername: (username: string, { key }?: {
                key?: string;
            }) => Promise<import("../index.js").ResolvedUsername>;
            fetchUsernames: (...jids: string[]) => Promise<{
                id: string;
                username: string | null;
            }[]>;
            learnUsernames: (updates: import("../index.js").UsernameUpdate[]) => void;
            applySyncedOwnUsername: (username: string | null) => Promise<void>;
            updateBlockStatus: (jid: string, action: "block" | "unblock") => Promise<void>;
            updateDisableLinkPreviewsPrivacy: (isPreviewsDisabled: boolean) => Promise<void>;
            updateCallPrivacy: (value: import("../index.js").WAPrivacyCallValue) => Promise<void>;
            updateMessagesPrivacy: (value: import("../index.js").WAPrivacyMessagesValue) => Promise<void>;
            updateLastSeenPrivacy: (value: import("../index.js").WAPrivacyValue) => Promise<void>;
            updateOnlinePrivacy: (value: import("../index.js").WAPrivacyOnlineValue) => Promise<void>;
            updateProfilePicturePrivacy: (value: import("../index.js").WAPrivacyValue) => Promise<void>;
            updateStatusPrivacy: (value: import("../index.js").WAPrivacyValue) => Promise<void>;
            updateReadReceiptsPrivacy: (value: import("../index.js").WAReadReceiptsValue) => Promise<void>;
            updateGroupsAddPrivacy: (value: import("../index.js").WAPrivacyGroupAddValue) => Promise<void>;
            updateDefaultDisappearingMode: (duration: number) => Promise<void>;
            getBusinessProfile: (jid: string) => Promise<import("../index.js").WABusinessProfile | void>;
            resyncAppState: (collections: readonly ("critical_unblock_low" | "regular_high" | "regular_low" | "critical_block" | "regular")[], isInitialSync: boolean) => Promise<void>;
            chatModify: (mod: import("../index.js").ChatModification, jid: string) => Promise<void>;
            cleanDirtyBits: (type: "account_sync" | "groups", fromTimestamp?: number | string) => Promise<void>;
            addOrEditContact: (jid: string, contact: proto.SyncActionValue.IContactAction) => Promise<void>;
            removeContact: (jid: string) => Promise<void>;
            placeholderResendCache: CacheStore;
            getAgents: () => Promise<import("../index.js").BusinessAgent[]>;
            getChatAssignment: (jid: string) => Promise<import("../index.js").BusinessAgent | undefined>;
            getAssignedChats: (agent: string | import("../index.js").BusinessAgent) => Promise<string[]>;
            assignChat: (jid: string, agent: string | import("../index.js").BusinessAgent) => Promise<void>;
            unassignChat: (jid: string) => Promise<void>;
            addLabel: (jid: string, labels: import("../index.js").LabelActionBody) => Promise<void>;
            addChatLabel: (jid: string, labelId: string) => Promise<void>;
            removeChatLabel: (jid: string, labelId: string) => Promise<void>;
            addMessageLabel: (jid: string, messageId: string, labelId: string) => Promise<void>;
            removeMessageLabel: (jid: string, messageId: string, labelId: string) => Promise<void>;
            star: (jid: string, messages: {
                id: string;
                fromMe?: boolean;
            }[], star: boolean) => Promise<void>;
            addOrEditQuickReply: (quickReply: import("../Types/Bussines.js").QuickReplyAction) => Promise<void>;
            removeQuickReply: (timestamp: string) => Promise<void>;
            type: "md";
            ws: import("../Socket/Client/index.js").WebSocketClient;
            ev: import("../index.js").BaileysEventEmitter<BaileysEventMap> & {
                process(handler: (events: Partial<BaileysEventMap>) => void | Promise<void>): () => void;
                buffer(): void;
                createBufferedFunction<A extends any[], T>(work: (...args: A) => Promise<T>): (...args: A) => Promise<T>;
                flush(): boolean;
                isBuffering(): boolean;
                destroy(): void;
            };
            authState: {
                creds: import("../index.js").AuthenticationCreds;
                keys: import("../index.js").SignalKeyStoreWithRecordTransaction;
            };
            signalRepository: import("../index.js").SignalRepositoryWithLIDStore;
            user: import("../index.js").Contact | undefined;
            generateMessageTag: () => string;
            query: (node: import("../index.js").BinaryNode, timeoutMs?: number) => Promise<any>;
            waitForMessage: <T_1>(msgId: string, timeoutMs?: number | undefined) => Promise<T_1>;
            waitForSocketOpen: () => Promise<void>;
            sendRawMessage: (data: Uint8Array | Buffer) => Promise<void>;
            sendNode: (frame: import("../index.js").BinaryNode) => Promise<void>;
            logout: (msg?: string) => Promise<void>;
            end: (error: Error | undefined) => Promise<void>;
            connect: () => Promise<void>;
            disconnect: (error?: Error) => Promise<void>;
            destroy: (error?: Error) => Promise<void>;
            getStatus: () => SocketStatus;
            registerSocketEndHandler: (handler: (error: Error | undefined) => void | Promise<void>) => void;
            registerConnectionEndHandler: (handler: (error: Error | undefined) => void | Promise<void>) => void;
            onUnexpectedError: (err: Error | Boom, msg: string) => void;
            uploadPreKeys: (count?: number) => Promise<void>;
            uploadPreKeysToServerIfRequired: () => Promise<void>;
            digestKeyBundle: () => Promise<void>;
            rotateSignedPreKey: () => Promise<void>;
            requestPairingCode: (phoneNumber: string, customPairingCode?: string) => Promise<string>;
            updateServerTimeOffset: ({ attrs }: import("../index.js").BinaryNode) => void;
            sendUnifiedSession: () => Promise<void>;
            wamBuffer: import("../index.js").BinaryInfo;
            waitForConnectionUpdate: (check: (update: Partial<import("../index.js").ConnectionState>) => Promise<boolean | undefined>, timeoutMs?: number) => Promise<void>;
            sendWAMBuffer: (wamBuffer: Buffer) => Promise<any>;
            executeUSyncQuery: (usyncQuery: import("../index.js").USyncQuery) => Promise<import("../index.js").USyncQueryResult | undefined>;
            onWhatsApp: (...phoneNumber: string[]) => Promise<{
                jid: string;
                exists: boolean;
            }[] | undefined>;
            fetchAccountReachoutTimelock: () => Promise<import("../index.js").ReachoutTimelockState>;
            fetchNewChatMessageCap: () => Promise<import("../index.js").NewChatMessageCapInfo>;
        } & {
            readonly status: SocketStatus;
        };
        /** starts connecting and returns at once. Use `waitForOpen()` to wait for a login. */
        start(): /*elided*/ any;
        /** resolves when the socket is logged in, rejects after `timeoutMs` or on a fatal stop */
        waitForOpen(timeoutMs?: number): Promise<void>;
        /** closes the connection and stays closed. `start()` is not allowed afterwards; build a new manager. */
        stop(): Promise<void>;
        /** unlinks this device from the account */
        logout(reason?: string): Promise<void>;
        on<K extends keyof ConnectionManagerEvents>(name: K, listener: ConnectionManagerEvents[K]): /*elided*/ any;
        off<K_1 extends keyof ConnectionManagerEvents>(name: K_1, listener: ConnectionManagerEvents[K_1]): /*elided*/ any;
        /** a recent message by key, or undefined. Useful as a poll source for the message handler. */
        getCachedMessage(key: WAMessageKey): proto.IMessage | undefined;
        readonly stats: {
            pairingRequests: number;
            status: SocketStatus;
            fatalReason: FatalReason | undefined;
            opened: number;
            reconnects: number;
            lastOpenAt: number | undefined;
        };
    };
    off<K extends keyof ConnectionManagerEvents>(name: K, listener: ConnectionManagerEvents[K]): {
        sock: {
            communityMetadata: (jid: string) => Promise<GroupMetadata>;
            communityCreate: (subject: string, body: string) => Promise<GroupMetadata | null>;
            communityCreateGroup: (subject: string, participants: string[], parentCommunityJid: string) => Promise<GroupMetadata | null>;
            communityLeave: (id: string) => Promise<void>;
            communityUpdateSubject: (jid: string, subject: string) => Promise<void>;
            communityLinkGroup: (groupJid: string, parentCommunityJid: string) => Promise<void>;
            communityUnlinkGroup: (groupJid: string, parentCommunityJid: string) => Promise<void>;
            communityFetchLinkedGroups: (jid: string) => Promise<{
                communityJid: string;
                isCommunity: boolean;
                linkedGroups: {
                    id: string | undefined;
                    subject: string;
                    creation: number | undefined;
                    owner: string | undefined;
                    size: number | undefined;
                }[];
            }>;
            communityRequestParticipantsList: (jid: string) => Promise<{
                [key: string]: string;
            }[]>;
            communityRequestParticipantsUpdate: (jid: string, participants: string[], action: "approve" | "reject") => Promise<{
                status: string;
                jid: string | undefined;
            }[]>;
            communityParticipantsUpdate: (jid: string, participants: string[], action: import("../index.js").ParticipantAction) => Promise<{
                status: string;
                jid: string | undefined;
                content: import("../index.js").BinaryNode;
            }[]>;
            communityUpdateDescription: (jid: string, description?: string) => Promise<void>;
            communityInviteCode: (jid: string) => Promise<string | undefined>;
            communityRevokeInvite: (jid: string) => Promise<string | undefined>;
            communityAcceptInvite: (code: string) => Promise<string | undefined>;
            communityRevokeInviteV4: (communityJid: string, invitedJid: string) => Promise<boolean>;
            communityAcceptInviteV4: (key: string | WAMessageKey, inviteMessage: proto.Message.IGroupInviteMessage) => Promise<any>;
            communityGetInviteInfo: (code: string) => Promise<GroupMetadata>;
            communityToggleEphemeral: (jid: string, ephemeralExpiration: number) => Promise<void>;
            communitySettingUpdate: (jid: string, setting: "announcement" | "not_announcement" | "locked" | "unlocked") => Promise<void>;
            communityMemberAddMode: (jid: string, mode: "admin_add" | "all_member_add") => Promise<void>;
            communityJoinApprovalMode: (jid: string, mode: "on" | "off") => Promise<void>;
            communityFetchAllParticipating: () => Promise<{
                [_: string]: GroupMetadata;
            }>;
            logger: import("../Utils/logger.js").ILogger;
            getOrderDetails: (orderId: string, tokenBase64: string) => Promise<import("../index.js").OrderDetails>;
            getCatalog: ({ jid, limit, cursor }: import("../index.js").GetCatalogOptions) => Promise<{
                products: import("../index.js").Product[];
                nextPageCursor: string | undefined;
            }>;
            getCollections: (jid?: string, limit?: number) => Promise<{
                collections: import("../index.js").CatalogCollection[];
            }>;
            productCreate: (create: import("../index.js").ProductCreate) => Promise<import("../index.js").Product>;
            productDelete: (productIds: string[]) => Promise<{
                deleted: number;
            }>;
            productUpdate: (productId: string, update: import("../index.js").ProductUpdate) => Promise<import("../index.js").Product>;
            updateBussinesProfile: (args: import("../Types/Bussines.js").UpdateBussinesProfileProps) => Promise<any>;
            updateCoverPhoto: (photo: import("../index.js").WAMediaUpload) => Promise<number>;
            removeCoverPhoto: (id: string) => Promise<any>;
            sendMessageAck: (node: import("../index.js").BinaryNode, errorCode?: number) => Promise<void>;
            sendRetryRequest: (node: import("../index.js").BinaryNode, forceIncludeKeys?: boolean, statusSessionMode?: 0 | 2 | 1 | 3 | undefined, decodedStatusKind?: import("../index.js").WAMessage["statusKind"]) => Promise<void>;
            rejectCall: (callId: string, callFrom: string) => Promise<void>;
            setCallStanzaHandler: (handler: import("../index.js").CallStanzaHandler | undefined) => void;
            fetchMessageHistory: (count: number, oldestMsgKey: WAMessageKey, oldestMsgTimestamp: number | import("long").default) => Promise<string>;
            requestPlaceholderResend: (messageKey: WAMessageKey, msgData?: Partial<import("../index.js").WAMessage>) => Promise<string | undefined>;
            importGroupHistoryBundle: (message: import("../index.js").WAMessage) => Promise<import("../index.js").WAMessage[]>;
            messageRetryManager: import("../index.js").MessageRetryManager | null;
            userDevicesCache: import("../index.js").PossiblyExtendedCacheStore | NodeCache<import("../index.js").JidWithDevice[]>;
            devicesMutex: {
                mutex<T>(code: () => Promise<T> | T): Promise<T>;
            };
            scheduledMessageCache: CacheStore;
            unscheduleMessage: (jid: string, key: WAMessageKey) => Promise<void>;
            issuePrivacyTokens: (jids: string[], timestamp?: number) => Promise<any>;
            assertSessions: (jids: string[], force?: boolean) => Promise<boolean>;
            relayMessage: (jid: string, message: proto.IMessage, options: import("../index.js").MessageRelayOptions) => Promise<string>;
            sendGroupHistory: (groupJid: string, receivers: string[], messages: import("../index.js").WAMessage[], options?: import("../index.js").SendGroupHistoryOptions) => Promise<import("../index.js").SendGroupHistoryResult>;
            resetGroupSenderKeyMemory: (jid: string) => Promise<void>;
            sendReceipt: (jid: string, participant: string | undefined, messageIds: string[], type: import("../index.js").MessageReceiptType, receiptClass?: "status") => Promise<void>;
            sendReceipts: (keys: WAMessageKey[], type: import("../index.js").MessageReceiptType) => Promise<void>;
            readMessages: (keys: WAMessageKey[]) => Promise<void>;
            refreshMediaConn: (forceGet?: boolean) => Promise<import("../index.js").MediaConnInfo>;
            getMediaHost: () => string;
            getMediaUrl: (directPath: string) => string;
            downloadMediaMessage: <Type extends "buffer" | "stream">(message: import("../index.js").WAMessage, type: Type, options: import("../index.js").MediaDownloadOptions, ctx?: {
                reuploadRequest: (msg: import("../index.js").WAMessage) => Promise<import("../index.js").WAMessage>;
                logger: import("../Utils/logger.js").ILogger;
            } | undefined) => Promise<Type extends "buffer" ? Buffer<ArrayBufferLike> : import("stream").Transform>;
            downloadContentFromMessage: ({ mediaKey, directPath, url }: import("../index.js").DownloadableMessage, type: import("../index.js").MediaType, opts?: import("../index.js").MediaDownloadOptions) => Promise<import("stream").Transform>;
            waUploadToServer: import("../index.js").WAMediaUploadFunction;
            fetchPrivacySettings: (force?: boolean) => Promise<{
                [_: string]: string;
            }>;
            sendPeerDataOperationMessage: (pdoMessage: proto.Message.IPeerDataOperationRequestMessage) => Promise<string>;
            createParticipantNodes: (recipientJids: string[], message: proto.IMessage, extraAttrs?: import("../index.js").BinaryNode["attrs"], dsmMessage?: proto.IMessage, optional?: boolean) => Promise<{
                nodes: import("../index.js").BinaryNode[];
                shouldIncludeDeviceIdentity: boolean;
                failures?: undefined;
            } | {
                nodes: import("../index.js").BinaryNode[];
                shouldIncludeDeviceIdentity: boolean;
                failures: {
                    jid: string;
                    cause: unknown;
                }[];
            }>;
            getUSyncDevices: (jids: string[], useCache: boolean, ignoreZeroDevices: boolean) => Promise<(import("../index.js").JidWithDevice & {
                jid: string;
            })[]>;
            updateMemberLabel: (jid: string, memberLabel: string) => Promise<string>;
            updateMediaMessage: (message: import("../index.js").WAMessage) => Promise<import("../index.js").WAMessage>;
            sendMessage: (jid: string, content: import("../index.js").AnyMessageContent, options?: import("../index.js").MiscMessageGenerationOptions) => Promise<import("../index.js").WAMessage | undefined>;
            newsletterCreate: (name: string, description?: string) => Promise<import("../index.js").NewsletterMetadata>;
            newsletterUpdate: (jid: string, updates: import("../index.js").NewsletterUpdate) => Promise<unknown>;
            newsletterSubscribers: (jid: string) => Promise<{
                subscribers: number;
            }>;
            newsletterMetadata: (type: "invite" | "jid", key: string) => Promise<import("../index.js").NewsletterMetadata | null>;
            newsletterFollow: (jid: string) => Promise<unknown>;
            newsletterUnfollow: (jid: string) => Promise<unknown>;
            newsletterMute: (jid: string) => Promise<unknown>;
            newsletterUnmute: (jid: string) => Promise<unknown>;
            newsletterUpdateName: (jid: string, name: string) => Promise<unknown>;
            newsletterUpdateDescription: (jid: string, description: string) => Promise<unknown>;
            newsletterUpdatePicture: (jid: string, content: import("../index.js").WAMediaUpload) => Promise<unknown>;
            newsletterRemovePicture: (jid: string) => Promise<unknown>;
            newsletterReactMessage: (jid: string, serverId: string, reaction?: string) => Promise<void>;
            newsletterFetchMessages: (jid: string, count: number, since: number, after: number) => Promise<any>;
            subscribeNewsletterUpdates: (jid: string) => Promise<{
                duration: string;
            } | null>;
            newsletterAdminCount: (jid: string) => Promise<number>;
            newsletterChangeOwner: (jid: string, newOwnerJid: string) => Promise<void>;
            newsletterDemote: (jid: string, userJid: string) => Promise<void>;
            newsletterDelete: (jid: string) => Promise<void>;
            groupMetadata: (jid: string) => Promise<GroupMetadata>;
            groupCreate: (subject: string, participants: string[], options?: import("../index.js").GroupCreateOptions) => Promise<GroupMetadata>;
            groupLeave: (id: string) => Promise<void>;
            groupUpdateSubject: (jid: string, subject: string) => Promise<void>;
            groupRequestParticipantsList: (jid: string) => Promise<{
                [key: string]: string;
            }[]>;
            groupRequestParticipantsUpdate: (jid: string, participants: string[], action: "approve" | "reject") => Promise<{
                status: string;
                jid: string | undefined;
            }[]>;
            groupParticipantsUpdate: (jid: string, participants: string[], action: import("../index.js").ParticipantAction) => Promise<{
                content: import("../index.js").BinaryNode;
                phoneNumber?: string | undefined;
                status: string;
                jid: string | undefined;
            }[]>;
            groupUpdateDescription: (jid: string, description?: string) => Promise<void>;
            groupInviteCode: (jid: string) => Promise<string | undefined>;
            groupRevokeInvite: (jid: string) => Promise<string | undefined>;
            groupAcceptInvite: (code: string) => Promise<string | undefined>;
            groupRevokeInviteV4: (groupJid: string, invitedJid: string) => Promise<boolean>;
            groupAcceptInviteV4: (key: string | WAMessageKey, inviteMessage: proto.Message.IGroupInviteMessage) => Promise<any>;
            groupGetInviteInfo: (code: string) => Promise<GroupMetadata>;
            groupToggleEphemeral: (jid: string, ephemeralExpiration: number) => Promise<void>;
            groupSettingUpdate: (jid: string, setting: "announcement" | "not_announcement" | "locked" | "unlocked") => Promise<void>;
            groupMemberAddMode: (jid: string, mode: "admin_add" | "all_member_add") => Promise<void>;
            groupMemberShareHistoryMode: (jid: string, mode: "admin_share" | "all_member_share") => Promise<void>;
            groupJoinApprovalMode: (jid: string, mode: "on" | "off") => Promise<void>;
            groupFetchAllParticipating: () => Promise<{
                [_: string]: GroupMetadata;
            }>;
            serverProps: {
                privacyTokenOn1to1: boolean;
                profilePicPrivacyToken: boolean;
                lidTrustedTokenIssueToLid: boolean;
            };
            messageSecretStore: import("../index.js").MessageSecretStore;
            createCallLink: (type: "audio" | "video", event?: {
                startTime: number;
            }, timeoutMs?: number) => Promise<string | undefined>;
            getBotListV2: () => Promise<import("../index.js").BotListInfo[]>;
            messageMutex: import("../Utils/make-mutex.js").KeyedMutex;
            receiptMutex: import("../Utils/make-mutex.js").KeyedMutex;
            appStatePatchMutex: import("../Utils/make-mutex.js").KeyedMutex;
            notificationMutex: {
                mutex<T>(code: () => Promise<T> | T): Promise<T>;
            };
            upsertMessage: (msg: import("../index.js").WAMessage, type: import("../index.js").MessageUpsertType) => Promise<void>;
            appPatch: (patchCreate: import("../index.js").WAPatchCreate) => Promise<void>;
            sendPresenceUpdate: (type: import("../index.js").WAPresence, toJid?: string) => Promise<void>;
            presenceSubscribe: (toJid: string) => Promise<void>;
            profilePictureUrl: (jid: string, type?: "preview" | "image", timeoutMs?: number) => Promise<string | undefined>;
            fetchBlocklist: () => Promise<(string | undefined)[]>;
            fetchStatus: (...jids: string[]) => Promise<import("../index.js").USyncQueryResultList[] | undefined>;
            fetchDisappearingDuration: (...jids: string[]) => Promise<import("../index.js").USyncQueryResultList[] | undefined>;
            updateProfilePicture: (jid: string, content: import("../index.js").WAMediaUpload, dimensions?: {
                width: number;
                height: number;
            }) => Promise<void>;
            removeProfilePicture: (jid: string) => Promise<void>;
            updateProfileStatus: (status: string) => Promise<void>;
            updateProfileName: (name: string) => Promise<void>;
            getUsername: () => Promise<import("../index.js").UsernameInfo>;
            setUsername: (username: string) => Promise<void>;
            removeUsername: () => Promise<void>;
            checkUsernameAvailability: (username: string) => Promise<import("../index.js").UsernameAvailability>;
            setUsernameKey: (key: string) => Promise<void>;
            removeUsernameKey: () => Promise<void>;
            resolveUsername: (username: string, { key }?: {
                key?: string;
            }) => Promise<import("../index.js").ResolvedUsername>;
            fetchUsernames: (...jids: string[]) => Promise<{
                id: string;
                username: string | null;
            }[]>;
            learnUsernames: (updates: import("../index.js").UsernameUpdate[]) => void;
            applySyncedOwnUsername: (username: string | null) => Promise<void>;
            updateBlockStatus: (jid: string, action: "block" | "unblock") => Promise<void>;
            updateDisableLinkPreviewsPrivacy: (isPreviewsDisabled: boolean) => Promise<void>;
            updateCallPrivacy: (value: import("../index.js").WAPrivacyCallValue) => Promise<void>;
            updateMessagesPrivacy: (value: import("../index.js").WAPrivacyMessagesValue) => Promise<void>;
            updateLastSeenPrivacy: (value: import("../index.js").WAPrivacyValue) => Promise<void>;
            updateOnlinePrivacy: (value: import("../index.js").WAPrivacyOnlineValue) => Promise<void>;
            updateProfilePicturePrivacy: (value: import("../index.js").WAPrivacyValue) => Promise<void>;
            updateStatusPrivacy: (value: import("../index.js").WAPrivacyValue) => Promise<void>;
            updateReadReceiptsPrivacy: (value: import("../index.js").WAReadReceiptsValue) => Promise<void>;
            updateGroupsAddPrivacy: (value: import("../index.js").WAPrivacyGroupAddValue) => Promise<void>;
            updateDefaultDisappearingMode: (duration: number) => Promise<void>;
            getBusinessProfile: (jid: string) => Promise<import("../index.js").WABusinessProfile | void>;
            resyncAppState: (collections: readonly ("critical_unblock_low" | "regular_high" | "regular_low" | "critical_block" | "regular")[], isInitialSync: boolean) => Promise<void>;
            chatModify: (mod: import("../index.js").ChatModification, jid: string) => Promise<void>;
            cleanDirtyBits: (type: "account_sync" | "groups", fromTimestamp?: number | string) => Promise<void>;
            addOrEditContact: (jid: string, contact: proto.SyncActionValue.IContactAction) => Promise<void>;
            removeContact: (jid: string) => Promise<void>;
            placeholderResendCache: CacheStore;
            getAgents: () => Promise<import("../index.js").BusinessAgent[]>;
            getChatAssignment: (jid: string) => Promise<import("../index.js").BusinessAgent | undefined>;
            getAssignedChats: (agent: string | import("../index.js").BusinessAgent) => Promise<string[]>;
            assignChat: (jid: string, agent: string | import("../index.js").BusinessAgent) => Promise<void>;
            unassignChat: (jid: string) => Promise<void>;
            addLabel: (jid: string, labels: import("../index.js").LabelActionBody) => Promise<void>;
            addChatLabel: (jid: string, labelId: string) => Promise<void>;
            removeChatLabel: (jid: string, labelId: string) => Promise<void>;
            addMessageLabel: (jid: string, messageId: string, labelId: string) => Promise<void>;
            removeMessageLabel: (jid: string, messageId: string, labelId: string) => Promise<void>;
            star: (jid: string, messages: {
                id: string;
                fromMe?: boolean;
            }[], star: boolean) => Promise<void>;
            addOrEditQuickReply: (quickReply: import("../Types/Bussines.js").QuickReplyAction) => Promise<void>;
            removeQuickReply: (timestamp: string) => Promise<void>;
            type: "md";
            ws: import("../Socket/Client/index.js").WebSocketClient;
            ev: import("../index.js").BaileysEventEmitter<BaileysEventMap> & {
                process(handler: (events: Partial<BaileysEventMap>) => void | Promise<void>): () => void;
                buffer(): void;
                createBufferedFunction<A extends any[], T>(work: (...args: A) => Promise<T>): (...args: A) => Promise<T>;
                flush(): boolean;
                isBuffering(): boolean;
                destroy(): void;
            };
            authState: {
                creds: import("../index.js").AuthenticationCreds;
                keys: import("../index.js").SignalKeyStoreWithRecordTransaction;
            };
            signalRepository: import("../index.js").SignalRepositoryWithLIDStore;
            user: import("../index.js").Contact | undefined;
            generateMessageTag: () => string;
            query: (node: import("../index.js").BinaryNode, timeoutMs?: number) => Promise<any>;
            waitForMessage: <T_1>(msgId: string, timeoutMs?: number | undefined) => Promise<T_1>;
            waitForSocketOpen: () => Promise<void>;
            sendRawMessage: (data: Uint8Array | Buffer) => Promise<void>;
            sendNode: (frame: import("../index.js").BinaryNode) => Promise<void>;
            logout: (msg?: string) => Promise<void>;
            end: (error: Error | undefined) => Promise<void>;
            connect: () => Promise<void>;
            disconnect: (error?: Error) => Promise<void>;
            destroy: (error?: Error) => Promise<void>;
            getStatus: () => SocketStatus;
            registerSocketEndHandler: (handler: (error: Error | undefined) => void | Promise<void>) => void;
            registerConnectionEndHandler: (handler: (error: Error | undefined) => void | Promise<void>) => void;
            onUnexpectedError: (err: Error | Boom, msg: string) => void;
            uploadPreKeys: (count?: number) => Promise<void>;
            uploadPreKeysToServerIfRequired: () => Promise<void>;
            digestKeyBundle: () => Promise<void>;
            rotateSignedPreKey: () => Promise<void>;
            requestPairingCode: (phoneNumber: string, customPairingCode?: string) => Promise<string>;
            updateServerTimeOffset: ({ attrs }: import("../index.js").BinaryNode) => void;
            sendUnifiedSession: () => Promise<void>;
            wamBuffer: import("../index.js").BinaryInfo;
            waitForConnectionUpdate: (check: (update: Partial<import("../index.js").ConnectionState>) => Promise<boolean | undefined>, timeoutMs?: number) => Promise<void>;
            sendWAMBuffer: (wamBuffer: Buffer) => Promise<any>;
            executeUSyncQuery: (usyncQuery: import("../index.js").USyncQuery) => Promise<import("../index.js").USyncQueryResult | undefined>;
            onWhatsApp: (...phoneNumber: string[]) => Promise<{
                jid: string;
                exists: boolean;
            }[] | undefined>;
            fetchAccountReachoutTimelock: () => Promise<import("../index.js").ReachoutTimelockState>;
            fetchNewChatMessageCap: () => Promise<import("../index.js").NewChatMessageCapInfo>;
        } & {
            readonly status: SocketStatus;
        };
        /** starts connecting and returns at once. Use `waitForOpen()` to wait for a login. */
        start(): /*elided*/ any;
        /** resolves when the socket is logged in, rejects after `timeoutMs` or on a fatal stop */
        waitForOpen(timeoutMs?: number): Promise<void>;
        /** closes the connection and stays closed. `start()` is not allowed afterwards; build a new manager. */
        stop(): Promise<void>;
        /** unlinks this device from the account */
        logout(reason?: string): Promise<void>;
        on<K_1 extends keyof ConnectionManagerEvents>(name: K_1, listener: ConnectionManagerEvents[K_1]): /*elided*/ any;
        off<K extends keyof ConnectionManagerEvents>(name: K, listener: ConnectionManagerEvents[K]): /*elided*/ any;
        /** a recent message by key, or undefined. Useful as a poll source for the message handler. */
        getCachedMessage(key: WAMessageKey): proto.IMessage | undefined;
        readonly stats: {
            pairingRequests: number;
            status: SocketStatus;
            fatalReason: FatalReason | undefined;
            opened: number;
            reconnects: number;
            lastOpenAt: number | undefined;
        };
    };
    /** a recent message by key, or undefined. Useful as a poll source for the message handler. */
    getCachedMessage(key: WAMessageKey): proto.IMessage | undefined;
    readonly stats: {
        pairingRequests: number;
        status: SocketStatus;
        fatalReason: FatalReason | undefined;
        opened: number;
        reconnects: number;
        lastOpenAt: number | undefined;
    };
};
export type ConnectionManager = ReturnType<typeof makeConnectionManager>;
