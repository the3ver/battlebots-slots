/**
 * Node-seitiger Test-Transport-Hub, der zwei getrennte Playwright Browser-Kontexte
 * deterministisch und ohne Internet verbindet.
 */
export function createPlaywrightTransportHub({ delayMs = 0, jitterMs = 0, tamper = (packet) => packet } = {}) {
    const rooms = new Map();
    const peers = new Map(); // peerId -> { roomCode, page, detached }

    const sent = []; // alle Nachrichten, wie sie abgeschickt wurden

    // Mit Schwankung überholen sich Nachrichten, wie im echten Netz.
    const later = () => new Promise((resolve) => setTimeout(resolve, delayMs + (Math.random() * 2 - 1) * jitterMs));

    function getRoom(roomCode) {
        if (!rooms.has(roomCode)) rooms.set(roomCode, new Set());
        return rooms.get(roomCode);
    }

    async function deliver(page, eventName, ...args) {
        if (page.isClosed()) return;
        try {
            await page.evaluate(({ eventName, args }) => {
                window.__BBS_HUB_DISPATCH__?.(eventName, ...args);
            }, { eventName, args });
        } catch {
            // Page closed during teardown
        }
    }

    async function attachContext(context, peerId) {
        const page = await context.newPage();
        const base = peerId;
        let loads = 0;
        let document_ = null;

        /** Wie bei Trystero: Eine neu geladene Seite ist ein neuer Peer, der alte geht. */
        async function newDocument(documentId) {
            if (documentId === document_) return;
            document_ = documentId;
            if (++loads === 1) return;
            const old = peers.get(peerId);
            if (old) {
                old.detached = true;
                const room = rooms.get(old.roomCode);
                room?.delete(peerId);
                for (const otherId of room ?? []) {
                    const other = peers.get(otherId);
                    if (other && !other.detached) await deliver(other.page, 'peerLeave', peerId);
                }
            }
            peerId = `${base}-${loads}`;
        }

        await page.exposeFunction('__bbsHubConnect', async (roomCode, documentId) => {
            await newDocument(documentId);
            const room = getRoom(roomCode);
            const existingIds = [...room].filter(id => id !== peerId && !peers.get(id)?.detached);
            peers.set(peerId, { roomCode, page, detached: false });
            room.add(peerId);

            setTimeout(async () => {
                for (const otherId of existingIds) {
                    const other = peers.get(otherId);
                    if (!other || other.detached) continue;
                    await deliver(other.page, 'peerJoin', peerId);
                    await deliver(page, 'peerJoin', otherId);
                }
            }, 10);
        });

        await page.exposeFunction('__bbsHubSend', async (roomCode, packet, targetPeerId = null) => {
            const sender = peers.get(peerId);
            if (!sender || sender.detached) return;
            const room = rooms.get(roomCode);
            if (!room) return;
            for (const otherId of room) {
                if (otherId === peerId) continue;
                if (targetPeerId !== null && targetPeerId !== undefined && otherId !== targetPeerId) continue;
                const other = peers.get(otherId);
                if (other && !other.detached) {
                    sent.push({ from: peerId, packet });
                    const arriving = tamper(packet, peerId);
                    if (delayMs || jitterMs) {
                        later().then(() => !other.detached && deliver(other.page, 'message', arriving, peerId));
                    } else {
                        await deliver(other.page, 'message', arriving, peerId);
                    }
                }
            }
        });

        await page.exposeFunction('__bbsHubLeave', async (roomCode) => {
            const sender = peers.get(peerId);
            if (!sender || sender.detached) return;
            sender.detached = true;
            const room = rooms.get(roomCode);
            if (!room) return;
            room.delete(peerId);
            for (const otherId of room) {
                const other = peers.get(otherId);
                if (other && !other.detached) {
                    await deliver(other.page, 'peerLeave', peerId);
                }
            }
        });

        await page.addInitScript(() => {
            let activeCallbacks = null;
            const documentId = Math.random().toString(36).slice(2);
            window.__BBS_HUB_DISPATCH__ = (eventName, ...args) => {
                if (!activeCallbacks) return;
                if (eventName === 'peerJoin') activeCallbacks.onPeerJoin?.(...args);
                else if (eventName === 'peerLeave') activeCallbacks.onPeerLeave?.(...args);
                else if (eventName === 'message') activeCallbacks.onMessage?.(...args);
            };
            window.__BBS_ONLINE_TRANSPORT__ = {
                async connect(roomCode, callbacks) {
                    activeCallbacks = callbacks;
                    callbacks.onInfo?.('Test-Transport');
                    await window.__bbsHubConnect(roomCode, documentId);
                    return {
                        send(packet, targetPeerId) {
                            window.__bbsHubSend(roomCode, packet, targetPeerId ?? null);
                        },
                        leave() {
                            activeCallbacks = null;
                            window.__bbsHubLeave(roomCode);
                        },
                    };
                },
            };
        });

        return page;
    }

    async function simulateDisconnect(peerId) {
        const entry = peers.get(peerId);
        if (!entry || entry.detached) return;
        entry.detached = true;
        const room = rooms.get(entry.roomCode);
        if (!room) return;
        for (const otherId of room) {
            if (otherId === peerId) continue;
            const other = peers.get(otherId);
            if (other && !other.detached) {
                await deliver(other.page, 'peerLeave', peerId);
            }
        }
    }

    async function simulateReconnect(peerId) {
        const entry = peers.get(peerId);
        if (!entry) return;
        entry.detached = false;
        const room = rooms.get(entry.roomCode);
        if (!room) return;
        for (const otherId of room) {
            if (otherId === peerId) continue;
            const other = peers.get(otherId);
            if (other && !other.detached) {
                await deliver(other.page, 'peerJoin', peerId);
                await deliver(entry.page, 'peerJoin', otherId);
            }
        }
    }

    async function injectPacket(targetPeerId, packet, fromPeerId = 'injected') {
        const target = peers.get(targetPeerId);
        if (!target || target.detached) return;
        await deliver(target.page, 'message', packet, fromPeerId);
    }

    return { attachContext, simulateDisconnect, simulateReconnect, injectPacket, sent };
}
