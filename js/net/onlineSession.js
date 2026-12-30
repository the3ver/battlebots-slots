/**
 * Schmale Schnittstelle für Online-Verbindungen (erstellen, beitreten, senden, empfangen, verlassen, Status).
 * Transport ist austauschbar (Standard: Trystero-WebRTC, Tests: Memory-/Bridge-Transport).
 */

import { ALL_PARTS } from '../data/parts.js';
import {
    generateRoomCode,
    generateSessionSecret,
    normalizeRoomCode,
    isValidRoomCode,
} from './roomCode.js';
import {
    PROTOCOL_VERSION,
    serializeBotForOnline,
    createLocalOnlineBotCopy,
    validateAndBuildRemoteBot,
    validateIncomingPacket,
} from './botPayload.js';
import { createTrysteroTransport } from './trysteroTransport.js';

export const RECONNECT_TIMEOUT_SECONDS = 15;
export const HELLO_TIMEOUT_MS = 10000;
export const HEARTBEAT_INTERVAL_MS = 2000;
export const HEARTBEAT_TIMEOUT_MS = 6000;
export const HIDDEN_HEARTBEAT_TIMEOUT_MS = 60000;
export const SESSION_STORAGE_KEY = 'bbs_online_session_v1';

export const VERSION_MISMATCH_MESSAGE = 'Unterschiedliche Protokollversion – bitte beide Seiten neu laden.';
export const INVALID_BOT_MESSAGE = 'Ungültige Bot-Daten empfangen – Verbindung beendet.';
export const PEER_LEFT_MESSAGE = 'Gegner hat den Raum verlassen.';
export const RECONNECT_EXPIRED_MESSAGE = 'Verbindung abgebrochen – Gegner hat sich nicht rechtzeitig wieder verbunden.';
export const ROOM_FULL_MESSAGE = 'Raum voll – es sind bereits zwei Spieler verbunden.';

const SECRET_RE = /^[a-f0-9]{32}$/;

function getDefaultStorage() {
    try {
        return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
    } catch {
        return null;
    }
}

export function loadStoredOnlineSession(storage = getDefaultStorage()) {
    if (!storage) return null;
    try {
        const raw = storage.getItem(SESSION_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (
            parsed &&
            typeof parsed.roomCode === 'string' &&
            isValidRoomCode(parsed.roomCode) &&
            typeof parsed.secret === 'string' &&
            SECRET_RE.test(parsed.secret)
        ) {
            return { roomCode: parsed.roomCode, secret: parsed.secret };
        }
    } catch {
        // Ignore storage errors
    }
    return null;
}

function saveStoredOnlineSession(storage, roomCode, secret) {
    if (!storage || !roomCode || !secret) return;
    try {
        storage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ roomCode, secret }));
    } catch {
        // Ignore storage quota/access errors
    }
}

function clearStoredOnlineSession(storage) {
    if (!storage) return;
    try {
        storage.removeItem(SESSION_STORAGE_KEY);
    } catch {
        // Ignore storage errors
    }
}

export function createOnlineSession({
    transport = null,
    getLocalRobot,
    allParts = ALL_PARTS,
    getRandomValues = null,
    reconnectTimeoutSeconds = RECONNECT_TIMEOUT_SECONDS,
    helloTimeoutMs = HELLO_TIMEOUT_MS,
    heartbeatIntervalMs = HEARTBEAT_INTERVAL_MS,
    heartbeatTimeoutMs = HEARTBEAT_TIMEOUT_MS,
    hiddenHeartbeatTimeoutMs = HIDDEN_HEARTBEAT_TIMEOUT_MS,
    nowFn = () => Date.now(),
    setTimeoutFn = globalThis.setTimeout.bind(globalThis),
    clearTimeoutFn = globalThis.clearTimeout.bind(globalThis),
    setIntervalFn = globalThis.setInterval.bind(globalThis),
    clearIntervalFn = globalThis.clearInterval.bind(globalThis),
    eventTarget = typeof window !== 'undefined' ? window : null,
    doc = typeof document !== 'undefined' ? document : null,
    storage = getDefaultStorage(),
} = {}) {
    let activeTransport = transport;
    let handle = null;
    let connectionSeq = 0;
    let helloTimer = null;
    let reconnectInterval = null;
    let heartbeatInterval = null;
    let botSent = false;
    let sessionSecret = null;
    let disconnectedPeerId = null;
    let lastPeerActivityAt = 0;
    let lastHeartbeatSentAt = 0;
    let lastTickAt = 0;
    let peerHidden = false;
    let listenersBound = false;

    const changeListeners = new Set();
    const messageListeners = new Set();

    let state = {
        status: 'idle', // 'idle' | 'connecting' | 'waiting' | 'connected' | 'reconnecting' | 'ended'
        role: null, // 'host' | 'guest' | null
        roomCode: '',
        turnStatus: '',
        localBot: null,
        remoteBot: null,
        reconnectSecondsLeft: 0,
        error: '',
        protocolOk: false,
        peerId: null,
    };

    function isLocalHidden() {
        return Boolean(doc && doc.visibilityState === 'hidden');
    }

    function clearTimers() {
        if (helloTimer !== null) {
            clearTimeoutFn(helloTimer);
            helloTimer = null;
        }
        if (reconnectInterval !== null) {
            clearIntervalFn(reconnectInterval);
            reconnectInterval = null;
        }
        if (heartbeatInterval !== null) {
            clearIntervalFn(heartbeatInterval);
            heartbeatInterval = null;
        }
    }

    function unbindLifecycleListeners() {
        if (!listenersBound) return;
        listenersBound = false;
        if (eventTarget && typeof eventTarget.removeEventListener === 'function') {
            eventTarget.removeEventListener('pagehide', onPageHide);
        }
        if (doc && typeof doc.removeEventListener === 'function') {
            doc.removeEventListener('visibilitychange', onVisibilityChange);
        }
    }

    function bindLifecycleListeners() {
        if (listenersBound) return;
        listenersBound = true;
        if (eventTarget && typeof eventTarget.addEventListener === 'function') {
            eventTarget.addEventListener('pagehide', onPageHide);
        }
        if (doc && typeof doc.addEventListener === 'function') {
            doc.addEventListener('visibilitychange', onVisibilityChange);
        }
    }

    function emitChange() {
        const snapshot = getState();
        for (const listener of changeListeners) {
            listener(snapshot);
        }
    }

    function updateState(patch) {
        state = { ...state, ...patch };
        emitChange();
    }

    function closeHandle() {
        if (handle) {
            const current = handle;
            handle = null;
            current.leave();
        }
    }

    function sendPacket(packet, targetPeerId = undefined) {
        if (!handle) return false;
        const target = targetPeerId !== undefined ? targetPeerId : (state.peerId || undefined);
        handle.send({ ...packet, v: PROTOCOL_VERSION }, target);
        return true;
    }

    function onPageHide() {
        if (handle && (state.status === 'connected' || state.status === 'reconnecting')) {
            try {
                handle.send(
                    { type: 'leave', reason: 'pagehide', v: PROTOCOL_VERSION },
                    state.peerId || undefined
                );
            } catch {
                // Best effort during tab unload
            }
        }
        connectionSeq++;
        clearTimers();
        unbindLifecycleListeners();
        closeHandle();
    }

    function onVisibilityChange() {
        if (!handle || state.status !== 'connected' || !state.peerId) return;
        const now = nowFn();
        const hidden = isLocalHidden();
        if (!hidden) {
            // Returning from a hidden/throttled tab: grant fresh grace window
            lastPeerActivityAt = now;
            lastTickAt = now;
        }
        lastHeartbeatSentAt = now;
        try {
            sendPacket({ type: 'hb', hidden }, state.peerId);
        } catch {
            // Ignore send error
        }
    }

    function startHeartbeat(seq) {
        if (heartbeatInterval !== null) {
            clearIntervalFn(heartbeatInterval);
            heartbeatInterval = null;
        }
        const now = nowFn();
        lastPeerActivityAt = now;
        lastHeartbeatSentAt = now;
        lastTickAt = now;
        peerHidden = false;

        const tickMs = Math.max(100, Math.min(1000, Math.floor(heartbeatIntervalMs / 2)));
        heartbeatInterval = setIntervalFn(() => {
            if (seq !== connectionSeq) {
                clearIntervalFn(heartbeatInterval);
                heartbeatInterval = null;
                return;
            }
            const current = nowFn();
            const tickDelta = current - lastTickAt;
            lastTickAt = current;

            if (state.status !== 'connected' || !state.peerId) return;

            // Local timer throttling detected (e.g. own tab was frozen in background):
            // do not immediately declare partner dead; send heartbeat and reset grace window.
            if (tickDelta > heartbeatTimeoutMs) {
                lastPeerActivityAt = current;
                lastHeartbeatSentAt = current;
                sendPacket({ type: 'hb', hidden: isLocalHidden() }, state.peerId);
                return;
            }

            if (current - lastHeartbeatSentAt >= heartbeatIntervalMs) {
                lastHeartbeatSentAt = current;
                sendPacket({ type: 'hb', hidden: isLocalHidden() }, state.peerId);
            }

            const effectiveTimeout = (peerHidden || isLocalHidden())
                ? hiddenHeartbeatTimeoutMs
                : heartbeatTimeoutMs;
            if (current - lastPeerActivityAt >= effectiveTimeout) {
                startReconnectCountdown(seq);
            }
        }, tickMs);
    }

    function endSession(errorMessage, { clearStored = false } = {}) {
        connectionSeq++;
        clearTimers();
        unbindLifecycleListeners();
        closeHandle();
        botSent = false;
        disconnectedPeerId = null;
        peerHidden = false;
        if (clearStored) {
            sessionSecret = null;
            clearStoredOnlineSession(storage);
        }
        updateState({
            status: 'ended',
            reconnectSecondsLeft: 0,
            protocolOk: false,
            peerId: null,
            error: errorMessage,
        });
    }

    function sendLocalBot() {
        if (botSent || !handle || !state.localBot || !state.peerId) return;
        botSent = true;
        sendPacket({
            type: 'bot',
            slots: serializeBotForOnline(state.localBot),
        }, state.peerId);
    }

    function sendHello(targetPeerId) {
        const packet = { type: 'hello' };
        if (sessionSecret) {
            packet.secret = sessionSecret;
        }
        sendPacket(packet, targetPeerId);
    }

    function startHelloHandshake(seq) {
        clearTimeoutFn(helloTimer);
        helloTimer = setTimeoutFn(() => {
            if (seq !== connectionSeq) return;
            if (!state.protocolOk && state.status === 'connected') {
                endSession(VERSION_MISMATCH_MESSAGE);
            }
        }, helloTimeoutMs);
        sendHello(state.peerId);
    }

    function startReconnectCountdown(seq) {
        if (reconnectInterval !== null) return;
        if (heartbeatInterval !== null) {
            clearIntervalFn(heartbeatInterval);
            heartbeatInterval = null;
        }
        if (state.peerId) {
            disconnectedPeerId = state.peerId;
        }
        peerHidden = false;
        let remaining = reconnectTimeoutSeconds;
        updateState({
            status: 'reconnecting',
            peerId: null,
            reconnectSecondsLeft: remaining,
            error: '',
        });

        reconnectInterval = setIntervalFn(() => {
            if (seq !== connectionSeq) {
                clearIntervalFn(reconnectInterval);
                reconnectInterval = null;
                return;
            }
            remaining -= 1;
            if (remaining <= 0) {
                clearIntervalFn(reconnectInterval);
                reconnectInterval = null;
                endSession(RECONNECT_EXPIRED_MESSAGE, { clearStored: true });
            } else {
                updateState({ reconnectSecondsLeft: remaining });
            }
        }, 1000);
    }

    function resumePartner(peerId, seq, { viaHello = false } = {}) {
        if (reconnectInterval !== null) {
            clearIntervalFn(reconnectInterval);
            reconnectInterval = null;
        }
        disconnectedPeerId = null;
        botSent = false;
        updateState({
            status: 'connected',
            peerId,
            reconnectSecondsLeft: 0,
            error: '',
            protocolOk: viaHello ? true : false,
        });
        startHeartbeat(seq);
        if (viaHello) {
            sendHello(peerId);
            sendLocalBot();
        } else {
            startHelloHandshake(seq);
        }
    }

    function rejectThirdPeer(peerId) {
        if (!handle || !peerId) return;
        try {
            handle.send({ type: 'room_full', v: PROTOCOL_VERSION }, peerId);
        } catch {
            // Ignore send errors to third peers
        }
    }

    function handleIncoming(packet, peerId, seq) {
        if (seq !== connectionSeq) return;
        if (typeof peerId !== 'string' || !peerId) return;
        if (state.status !== 'connected' && state.status !== 'waiting' && state.status !== 'reconnecting') {
            return;
        }

        // Strict single-partner binding: once a peerId is bound (in connected, handshake, or after hello),
        // discard packets from any other peer (including room_full) and inform them that the room is full.
        if (state.peerId && peerId !== state.peerId) {
            rejectThirdPeer(peerId);
            return;
        }

        // While reconnecting, only the previous peerId OR a peer presenting the shared sessionSecret may resume
        if (state.status === 'reconnecting') {
            const isSamePeer = Boolean(disconnectedPeerId && peerId === disconnectedPeerId);
            if (!isSamePeer) {
                const check = validateIncomingPacket(packet);
                const validSecret = Boolean(
                    check.ok &&
                    packet.type === 'hello' &&
                    sessionSecret &&
                    typeof packet.secret === 'string' &&
                    packet.secret === sessionSecret
                );
                if (!validSecret) {
                    rejectThirdPeer(peerId);
                    return;
                }
                resumePartner(peerId, seq, { viaHello: true });
                return;
            }
            if (packet && typeof packet === 'object' && packet.type === 'room_full') {
                return;
            }
        }

        // Handle room_full AFTER peerId binding:
        // - Host in waiting always discards room_full.
        // - Guest without a partner (waiting) accepts room_full.
        // - Guest during initial handshake (!protocolOk) accepts room_full only from its bound peer (checked above).
        // - Once protocolOk is true (or for host), room_full is discarded.
        if (packet && typeof packet === 'object' && packet.type === 'room_full' && packet.v === PROTOCOL_VERSION) {
            if (state.status === 'waiting') {
                if (state.role === 'guest' && !state.peerId) {
                    endSession(ROOM_FULL_MESSAGE);
                }
                return;
            }
            if (state.status === 'connected' && !state.protocolOk && state.role === 'guest') {
                endSession(ROOM_FULL_MESSAGE);
            }
            return;
        }

        // In waiting without a bound partner, only 'hello' may initiate the handshake;
        // discard leave, hb, bot, or other packets from unbound peers.
        if (state.status === 'waiting' && !state.peerId) {
            if (!packet || typeof packet !== 'object' || packet.type !== 'hello') {
                return;
            }
        }

        const check = validateIncomingPacket(packet);
        if (!check.ok) {
            endSession(check.versionMismatch ? VERSION_MISMATCH_MESSAGE : INVALID_BOT_MESSAGE);
            return;
        }

        // Any valid packet from our bound partner refreshes liveness
        lastPeerActivityAt = nowFn();

        if (packet.type === 'hb') {
            if (typeof packet.hidden === 'boolean') {
                peerHidden = packet.hidden;
            }
            if (state.status === 'reconnecting' && peerId === disconnectedPeerId) {
                resumePartner(peerId, seq, { viaHello: true });
            }
            return;
        }

        if (packet.type === 'hello') {
            if (state.status === 'reconnecting' && peerId === disconnectedPeerId) {
                resumePartner(peerId, seq, { viaHello: true });
                return;
            }
            if (helloTimer !== null) {
                clearTimeoutFn(helloTimer);
                helloTimer = null;
            }
            if (!state.peerId && peerId) {
                state = { ...state, peerId };
            }
            if (!sessionSecret && typeof packet.secret === 'string' && SECRET_RE.test(packet.secret)) {
                sessionSecret = packet.secret;
                saveStoredOnlineSession(storage, state.roomCode, sessionSecret);
            }
            updateState({ protocolOk: true });
            sendLocalBot();
            return;
        }

        if (packet.type === 'leave') {
            if (packet.reason === 'pagehide') {
                if (state.status === 'connected') {
                    startReconnectCountdown(seq);
                }
            } else {
                endSession(PEER_LEFT_MESSAGE, { clearStored: true });
            }
            return;
        }

        if (packet.type === 'bot') {
            const parsed = validateAndBuildRemoteBot(packet.slots, allParts);
            if (!parsed.ok) {
                endSession(INVALID_BOT_MESSAGE);
                return;
            }
            updateState({ remoteBot: parsed.robot });
            return;
        }

        // Application-level messages (e.g. for Aufgabe 11)
        if (!state.protocolOk) return;
        for (const listener of messageListeners) {
            listener(packet, peerId);
        }
    }

    async function openRoom(role, roomCode) {
        connectionSeq++;
        const seq = connectionSeq;
        clearTimers();
        unbindLifecycleListeners();
        closeHandle();
        botSent = false;
        disconnectedPeerId = null;
        peerHidden = false;

        // Restore sessionSecret for this roomCode if present in sessionStorage (reload reconnect)
        const stored = loadStoredOnlineSession(storage);
        if (stored && stored.roomCode === roomCode) {
            sessionSecret = stored.secret;
        } else if (role === 'host') {
            sessionSecret = generateSessionSecret(getRandomValues);
            saveStoredOnlineSession(storage, roomCode, sessionSecret);
        } else {
            sessionSecret = null;
        }

        const rawLocalRobot = typeof getLocalRobot === 'function' ? getLocalRobot() : null;
        const localBotCopy = createLocalOnlineBotCopy(rawLocalRobot, allParts);

        updateState({
            status: 'connecting',
            role,
            roomCode,
            turnStatus: '',
            localBot: localBotCopy,
            remoteBot: null,
            reconnectSecondsLeft: 0,
            error: '',
            protocolOk: false,
            peerId: null,
        });

        try {
            if (!activeTransport) {
                activeTransport = createTrysteroTransport();
            }

            let pendingHandshake = false;

            const connectedHandle = await activeTransport.connect(roomCode, {
                onInfo(detail) {
                    if (seq !== connectionSeq) return;
                    updateState({ turnStatus: detail || '' });
                },
                onPeerJoin(peerId) {
                    if (seq !== connectionSeq) return;

                    // Already bound to a partner: reject any third peer without changing session state
                    if (state.status === 'connected' && state.peerId && peerId !== state.peerId) {
                        rejectThirdPeer(peerId);
                        return;
                    }

                    // Reconnecting: only immediately resume if same peerId; new peerId must prove sessionSecret via hello
                    if (state.status === 'reconnecting') {
                        if (disconnectedPeerId && peerId === disconnectedPeerId) {
                            resumePartner(peerId, seq, { viaHello: false });
                        }
                        return;
                    }

                    botSent = false;
                    updateState({
                        status: 'connected',
                        peerId,
                        reconnectSecondsLeft: 0,
                        error: '',
                    });
                    startHeartbeat(seq);
                    if (handle) {
                        startHelloHandshake(seq);
                    } else {
                        pendingHandshake = true;
                    }
                },
                onPeerLeave(peerId) {
                    if (seq !== connectionSeq) return;
                    if (!state.peerId || peerId !== state.peerId) return;
                    if (state.status === 'connected') {
                        startReconnectCountdown(seq);
                    }
                },
                onMessage(packet, peerId) {
                    handleIncoming(packet, peerId, seq);
                },
            });

            if (seq !== connectionSeq) {
                connectedHandle.leave();
                return false;
            }

            handle = connectedHandle;
            bindLifecycleListeners();
            if (pendingHandshake) {
                pendingHandshake = false;
                startHelloHandshake(seq);
            } else if (state.status === 'connecting') {
                updateState({ status: 'waiting' });
            }
            return true;
        } catch (err) {
            if (seq !== connectionSeq) return false;
            endSession(err?.message || 'Verbindung konnte nicht aufgebaut werden.');
            return false;
        }
    }

    async function create(customCode = null) {
        const code = customCode ? normalizeRoomCode(customCode) : generateRoomCode(getRandomValues);
        if (!isValidRoomCode(code)) {
            updateState({ status: 'idle', error: 'Ungültiger Raumcode.' });
            return null;
        }
        const ok = await openRoom('host', code);
        return ok ? code : null;
    }

    async function join(rawCode) {
        const code = normalizeRoomCode(rawCode);
        if (!isValidRoomCode(code)) {
            updateState({ error: 'Bitte gültigen 6-stelligen Raumcode eingeben.' });
            return false;
        }
        return openRoom('guest', code);
    }

    function send(packet) {
        if (state.status !== 'connected' || !state.protocolOk || !state.peerId) return false;
        return sendPacket(packet, state.peerId);
    }

    function leave() {
        connectionSeq++;
        clearTimers();
        unbindLifecycleListeners();
        if (handle && (state.status === 'connected' || state.status === 'reconnecting')) {
            try {
                handle.send({ type: 'leave', v: PROTOCOL_VERSION }, state.peerId || undefined);
            } catch {
                // Ignore send errors while leaving
            }
        }
        closeHandle();
        botSent = false;
        disconnectedPeerId = null;
        peerHidden = false;
        sessionSecret = null;
        clearStoredOnlineSession(storage);
        updateState({
            status: 'idle',
            role: null,
            roomCode: '',
            turnStatus: '',
            remoteBot: null,
            reconnectSecondsLeft: 0,
            error: '',
            protocolOk: false,
            peerId: null,
        });
    }

    function getState() {
        return { ...state };
    }

    function onChange(listener) {
        changeListeners.add(listener);
        return () => changeListeners.delete(listener);
    }

    function onMessage(listener) {
        messageListeners.add(listener);
        return () => messageListeners.delete(listener);
    }

    return {
        create,
        join,
        send,
        leave,
        getState,
        onChange,
        onMessage,
    };
}
