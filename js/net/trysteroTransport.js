/**
 * Trystero-Transport (WebRTC über @trystero-p2p/torrent, lokal gebündelt).
 * Wird erst beim Verbinden dynamisch geladen, kein CDN zur Laufzeit.
 */

import { fetchTurnConfig } from './turnConfig.js';

export const TRYSTERO_APP_ID = 'battlebots-slots-p2p';
const ROOM_PREFIX = 'bbs_';

let defaultCachedJoinRoom = null;

async function defaultImporter() {
    return import('./vendor/trystero-torrent.esm.js');
}

async function loadTrysteroJoinRoom(importer) {
    if (importer === defaultImporter && defaultCachedJoinRoom) {
        return defaultCachedJoinRoom;
    }
    const mod = await importer();
    if (!mod || typeof mod.joinRoom !== 'function') {
        throw new Error('Trystero-Modul konnte nicht geladen werden.');
    }
    if (importer === defaultImporter) {
        defaultCachedJoinRoom = mod.joinRoom;
    }
    return mod.joinRoom;
}

function extractPeerId(info) {
    if (typeof info === 'string') return info || null;
    if (info && typeof info === 'object' && typeof info.peerId === 'string') {
        return info.peerId || null;
    }
    return null;
}

function bindAction(room, actionName, onReceive) {
    const action = room.makeAction(actionName);
    if (Array.isArray(action)) {
        const [send, listen] = action;
        if (typeof listen === 'function') {
            listen((data, peerId) => onReceive(data, extractPeerId(peerId)));
        }
        return (data, targetPeerId) => {
            return targetPeerId !== undefined && targetPeerId !== null
                ? send(data, targetPeerId)
                : send(data);
        };
    }
    if (action && typeof action === 'object') {
        const handler = (data, meta) => {
            onReceive(data, extractPeerId(meta));
        };
        if (typeof action.onMessage === 'function') {
            action.onMessage(handler);
        } else {
            action.onMessage = handler;
        }
        return (data, targetPeerId) => {
            if (typeof action.send === 'function') {
                const res = targetPeerId !== undefined && targetPeerId !== null
                    ? action.send(data, { target: targetPeerId })
                    : action.send(data);
                if (res && typeof res.catch === 'function') {
                    res.catch(() => {});
                }
                return res;
            }
        };
    }
    throw new Error('Unerwartetes Trystero-Action-Format.');
}

export function createTrysteroTransport({
    importer = defaultImporter,
    turnFetcher = fetchTurnConfig,
} = {}) {
    let cachedTurnPromise = null;

    function getTurnConfigOnce() {
        if (!cachedTurnPromise) {
            cachedTurnPromise = Promise.resolve()
                .then(() => turnFetcher())
                .catch(() => null);
        }
        return cachedTurnPromise;
    }

    return {
        async connect(roomCode, callbacks) {
            const turnConfig = await getTurnConfigOnce();
            if (callbacks.onInfo) {
                callbacks.onInfo(turnConfig ? 'TURN aktiv' : 'Nur STUN (kein TURN)');
            }

            const joinRoom = await loadTrysteroJoinRoom(importer);
            const config = {
                appId: TRYSTERO_APP_ID,
                ...(turnConfig ? { turnConfig } : {}),
            };
            const room = joinRoom(config, `${ROOM_PREFIX}${roomCode}`);

            const sendMsg = bindAction(room, 'msg', (data, peerId) => {
                if (peerId && callbacks.onMessage) callbacks.onMessage(data, peerId);
            });

            if (typeof room.onPeerJoin === 'function') {
                room.onPeerJoin((info) => {
                    const peerId = extractPeerId(info);
                    if (peerId && callbacks.onPeerJoin) callbacks.onPeerJoin(peerId);
                });
            }
            if (typeof room.onPeerLeave === 'function') {
                room.onPeerLeave((info) => {
                    const peerId = extractPeerId(info);
                    if (peerId && callbacks.onPeerLeave) callbacks.onPeerLeave(peerId);
                });
            }

            return {
                send(packet, targetPeerId) {
                    if (targetPeerId !== undefined && targetPeerId !== null) {
                        sendMsg(packet, targetPeerId);
                    } else {
                        sendMsg(packet);
                    }
                },
                leave() {
                    try {
                        room.leave();
                    } catch {
                        // Ignore cleanup errors on already-closed rooms
                    }
                },
            };
        },
    };
}
