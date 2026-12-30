/**
 * In-Memory-Transport für deterministische Unit-Tests ohne Internet
 * sowie Localhost-Schutz für injizierte Browser-Test-Transporte.
 */

const ALLOWED_TEST_HOSTS = new Set(['localhost', '127.0.0.1']);

export function resolveInjectedTestTransport(win = typeof window !== 'undefined' ? window : null) {
    if (!win || !win.__BBS_ONLINE_TRANSPORT__) return null;
    const hostname = win.location?.hostname;
    if (typeof hostname !== 'string' || !ALLOWED_TEST_HOSTS.has(hostname)) {
        return null;
    }
    return win.__BBS_ONLINE_TRANSPORT__;
}

export function createMemoryTransportHub() {
    const rooms = new Map();
    let nextPeerSeq = 1;

    function getRoom(roomCode) {
        if (!rooms.has(roomCode)) {
            rooms.set(roomCode, new Map());
        }
        return rooms.get(roomCode);
    }

    function createTransport(peerId = `peer-${nextPeerSeq++}`) {
        return {
            peerId,
            async connect(roomCode, callbacks) {
                const room = getRoom(roomCode);
                if (callbacks.onInfo) callbacks.onInfo('Test-Transport');

                const entry = { peerId, roomCode, callbacks, detached: false, silent: false };

                // Notify existing peers and the newcomer about each other
                const existing = [...room.values()].filter(p => !p.detached);
                room.set(peerId, entry);

                queueMicrotask(() => {
                    if (entry.detached) return;
                    for (const other of existing) {
                        if (other.detached) continue;
                        other.callbacks.onPeerJoin?.(peerId);
                        entry.callbacks.onPeerJoin?.(other.peerId);
                    }
                });

                return {
                    send(packet, targetPeerId = null) {
                        if (entry.detached || entry.silent) return;
                        const cloned = JSON.parse(JSON.stringify(packet));
                        for (const other of room.values()) {
                            if (other.peerId === peerId || other.detached || other.silent) continue;
                            if (targetPeerId !== null && targetPeerId !== undefined && other.peerId !== targetPeerId) continue;
                            queueMicrotask(() => {
                                if (!other.detached && !other.silent) {
                                    other.callbacks.onMessage?.(cloned, peerId);
                                }
                            });
                        }
                    },
                    leave() {
                        if (entry.detached) return;
                        entry.detached = true;
                        room.delete(peerId);
                        for (const other of room.values()) {
                            if (!other.detached) {
                                queueMicrotask(() => {
                                    if (!other.detached) {
                                        other.callbacks.onPeerLeave?.(peerId);
                                    }
                                });
                            }
                        }
                        if (room.size === 0) rooms.delete(roomCode);
                    },
                };
            },
        };
    }

    function simulateDisconnect(roomCode, peerId) {
        const room = rooms.get(roomCode);
        if (!room) return;
        const entry = room.get(peerId);
        if (!entry || entry.detached) return;
        entry.detached = true;
        for (const other of room.values()) {
            if (other.peerId !== peerId && !other.detached) {
                other.callbacks.onPeerLeave?.(peerId);
            }
        }
    }

    function simulateReconnect(roomCode, peerId) {
        const room = rooms.get(roomCode);
        if (!room) return;
        const entry = room.get(peerId);
        if (!entry) return;
        entry.detached = false;
        entry.silent = false;
        for (const other of room.values()) {
            if (other.peerId !== peerId && !other.detached) {
                other.callbacks.onPeerJoin?.(peerId);
                entry.callbacks.onPeerJoin?.(other.peerId);
            }
        }
    }

    function simulateSilentDrop(roomCode, peerId) {
        const room = rooms.get(roomCode);
        if (!room) return;
        const entry = room.get(peerId);
        if (entry) entry.silent = true;
    }

    function restoreSilentDrop(roomCode, peerId) {
        const room = rooms.get(roomCode);
        if (!room) return;
        const entry = room.get(peerId);
        if (entry) entry.silent = false;
    }

    function injectRawMessage(roomCode, targetPeerId, packet, fromPeerId = 'injected-peer') {
        const room = rooms.get(roomCode);
        if (!room) return;
        const target = room.get(targetPeerId);
        if (target && !target.detached) {
            target.callbacks.onMessage?.(packet, fromPeerId);
        }
    }

    return {
        createTransport,
        simulateDisconnect,
        simulateReconnect,
        simulateSilentDrop,
        restoreSilentDrop,
        injectRawMessage,
    };
}
