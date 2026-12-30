/**
 * Schmale Schnittstelle für Online-Verbindungen (erstellen, beitreten, senden, empfangen, verlassen, Status).
 * Transport ist austauschbar (Standard: Trystero-WebRTC, Tests: Memory-/Bridge-Transport).
 */

import { ALL_PARTS } from '../data/parts.js';
import { generateRoomCode, normalizeRoomCode, isValidRoomCode } from './roomCode.js';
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

export const VERSION_MISMATCH_MESSAGE = 'Unterschiedliche Protokollversion – bitte beide Seiten neu laden.';
export const INVALID_BOT_MESSAGE = 'Ungültige Bot-Daten empfangen – Verbindung beendet.';
export const PEER_LEFT_MESSAGE = 'Gegner hat den Raum verlassen.';
export const RECONNECT_EXPIRED_MESSAGE = 'Verbindung abgebrochen – Gegner hat sich nicht rechtzeitig wieder verbunden.';

export function createOnlineSession({
    transport = null,
    getLocalRobot,
    allParts = ALL_PARTS,
    rng = Math.random,
    reconnectTimeoutSeconds = RECONNECT_TIMEOUT_SECONDS,
    helloTimeoutMs = HELLO_TIMEOUT_MS,
    setTimeoutFn = globalThis.setTimeout.bind(globalThis),
    clearTimeoutFn = globalThis.clearTimeout.bind(globalThis),
    setIntervalFn = globalThis.setInterval.bind(globalThis),
    clearIntervalFn = globalThis.clearInterval.bind(globalThis),
} = {}) {
    let activeTransport = transport;
    let handle = null;
    let connectionSeq = 0;
    let helloTimer = null;
    let reconnectInterval = null;
    let botSent = false;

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

    function clearTimers() {
        if (helloTimer !== null) {
            clearTimeoutFn(helloTimer);
            helloTimer = null;
        }
        if (reconnectInterval !== null) {
            clearIntervalFn(reconnectInterval);
            reconnectInterval = null;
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

    function endSession(errorMessage) {
        connectionSeq++;
        clearTimers();
        closeHandle();
        botSent = false;
        updateState({
            status: 'ended',
            reconnectSecondsLeft: 0,
            protocolOk: false,
            peerId: null,
            error: errorMessage,
        });
    }

    function sendPacket(packet) {
        if (!handle) return false;
        handle.send({ ...packet, v: PROTOCOL_VERSION });
        return true;
    }

    function sendLocalBot() {
        if (botSent || !handle || !state.localBot) return;
        botSent = true;
        sendPacket({
            type: 'bot',
            slots: serializeBotForOnline(state.localBot),
        });
    }

    function startHelloHandshake(seq) {
        clearTimeoutFn(helloTimer);
        helloTimer = setTimeoutFn(() => {
            if (seq !== connectionSeq) return;
            if (!state.protocolOk && state.status === 'connected') {
                endSession(VERSION_MISMATCH_MESSAGE);
            }
        }, helloTimeoutMs);
        sendPacket({ type: 'hello' });
    }

    function startReconnectCountdown(seq) {
        if (reconnectInterval !== null) return;
        let remaining = reconnectTimeoutSeconds;
        updateState({
            status: 'reconnecting',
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
                endSession(RECONNECT_EXPIRED_MESSAGE);
            } else {
                updateState({ reconnectSecondsLeft: remaining });
            }
        }, 1000);
    }

    function handleIncoming(packet, peerId, seq) {
        if (seq !== connectionSeq) return;
        if (state.status !== 'connected' && state.status !== 'waiting' && state.status !== 'reconnecting') {
            return;
        }

        const check = validateIncomingPacket(packet);
        if (!check.ok) {
            endSession(check.versionMismatch ? VERSION_MISMATCH_MESSAGE : INVALID_BOT_MESSAGE);
            return;
        }

        if (packet.type === 'hello') {
            if (helloTimer !== null) {
                clearTimeoutFn(helloTimer);
                helloTimer = null;
            }
            updateState({ protocolOk: true });
            sendLocalBot();
            return;
        }

        if (packet.type === 'leave') {
            endSession(PEER_LEFT_MESSAGE);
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
        closeHandle();
        botSent = false;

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
                    const wasReconnecting = state.status === 'reconnecting';
                    if (reconnectInterval !== null) {
                        clearIntervalFn(reconnectInterval);
                        reconnectInterval = null;
                    }
                    botSent = false;
                    updateState({
                        status: 'connected',
                        peerId,
                        reconnectSecondsLeft: 0,
                        error: '',
                        ...(wasReconnecting ? { protocolOk: false } : {}),
                    });
                    if (handle) {
                        startHelloHandshake(seq);
                    } else {
                        pendingHandshake = true;
                    }
                },
                onPeerLeave(peerId) {
                    if (seq !== connectionSeq) return;
                    if (state.peerId && peerId && peerId !== state.peerId) return;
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
        const code = customCode ? normalizeRoomCode(customCode) : generateRoomCode(rng);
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
            updateState({ error: 'Bitte gültigen 5-stelligen Raumcode eingeben.' });
            return false;
        }
        return openRoom('guest', code);
    }

    function send(packet) {
        if (state.status !== 'connected' || !state.protocolOk) return false;
        return sendPacket(packet);
    }

    function leave() {
        connectionSeq++;
        clearTimers();
        if (handle && (state.status === 'connected' || state.status === 'reconnecting')) {
            try {
                handle.send({ type: 'leave', v: PROTOCOL_VERSION });
            } catch {
                // Ignore send errors while leaving
            }
        }
        closeHandle();
        botSent = false;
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
