/**
 * Trystero-Transport (WebRTC über @trystero-p2p/torrent, lokal gebündelt).
 * Wird erst beim Verbinden dynamisch geladen, kein CDN zur Laufzeit.
 */

import { fetchTurnConfig } from './turnConfig.js';

export const TRYSTERO_APP_ID = 'battlebots-slots-p2p';
const ROOM_PREFIX = 'bbs_';

let cachedJoinRoom = null;

async function loadTrysteroJoinRoom(importer) {
    if (cachedJoinRoom) return cachedJoinRoom;
    const mod = await importer();
    if (!mod || typeof mod.joinRoom !== 'function') {
        throw new Error('Trystero-Modul konnte nicht geladen werden.');
    }
    cachedJoinRoom = mod.joinRoom;
    return cachedJoinRoom;
}

function bindAction(room, actionName, onReceive) {
    const action = room.makeAction(actionName);
    if (Array.isArray(action)) {
        const [send, listen] = action;
        if (typeof listen === 'function') {
            listen((data, peerId) => onReceive(data, peerId));
        }
        return send;
    }
    if (action && typeof action === 'object') {
        if (typeof action.onMessage === 'function') {
            action.onMessage((data, meta) => {
                const peerId = meta && typeof meta === 'object' ? meta.peerId : meta;
                onReceive(data, peerId);
            });
        } else {
            action.onMessage = (data, meta) => {
                const peerId = meta && typeof meta === 'object' ? meta.peerId : meta;
                onReceive(data, peerId);
            };
        }
        return (data) => {
            if (typeof action.send === 'function') {
                return action.send(data);
            }
        };
    }
    throw new Error('Unerwartetes Trystero-Action-Format.');
}

export function createTrysteroTransport({
    importer = () => import('./vendor/trystero-torrent.esm.js'),
    turnFetcher = fetchTurnConfig,
} = {}) {
    return {
        async connect(roomCode, callbacks) {
            const turnConfig = await turnFetcher();
            if (callbacks.onInfo) {
                callbacks.onInfo(turnConfig ? 'TURN aktiv' : 'Nur STUN');
            }

            const joinRoom = await loadTrysteroJoinRoom(importer);
            const config = {
                appId: TRYSTERO_APP_ID,
                ...(turnConfig ? { turnConfig } : {}),
            };
            const room = joinRoom(config, `${ROOM_PREFIX}${roomCode}`);

            const sendMsg = bindAction(room, 'msg', (data, peerId) => {
                if (callbacks.onMessage) callbacks.onMessage(data, peerId);
            });

            if (typeof room.onPeerJoin === 'function') {
                room.onPeerJoin((peerId) => {
                    if (callbacks.onPeerJoin) callbacks.onPeerJoin(peerId);
                });
            }
            if (typeof room.onPeerLeave === 'function') {
                room.onPeerLeave((peerId) => {
                    if (callbacks.onPeerLeave) callbacks.onPeerLeave(peerId);
                });
            }

            return {
                send(packet) {
                    sendMsg(packet);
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
