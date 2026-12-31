import { test, expect } from '@playwright/test';
import { CURRENT_VERSION } from '../js/config/constants.js';
import { ALL_PARTS } from '../js/data/parts.js';
import { PROTOCOL_VERSION } from '../js/net/botPayload.js';

/**
 * Node-seitiger Test-Transport-Hub, der zwei getrennte Playwright Browser-Kontexte
 * deterministisch und ohne Internet verbindet.
 */
function createPlaywrightTransportHub() {
    const rooms = new Map();
    const peers = new Map(); // peerId -> { roomCode, page, detached }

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

        await page.exposeFunction('__bbsHubConnect', async (roomCode) => {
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
                    await deliver(other.page, 'message', packet, peerId);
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
                    await window.__bbsHubConnect(roomCode);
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

    return { attachContext, simulateDisconnect, simulateReconnect, injectPacket };
}

async function seedSaveAndOpenOnline(page, robot) {
    page.on('dialog', d => d.accept());
    await page.goto('/?online=1');
    await page.evaluate(({ version, robotData }) => {
        localStorage.clear();
        localStorage.setItem('roboArena_lastSeenVersion', version);
        localStorage.setItem('roboArenaSave_v1', JSON.stringify({
            credits: 250,
            inventory: [],
            tools: [],
            robot: robotData,
        }));
    }, { version: CURRENT_VERSION, robotData: robot });
    await page.reload();
    await page.click('#nav-online');
    await expect(page.locator('#online-view')).toHaveClass(/active-view/);
}

const HOST_ROBOT = {
    'L-Arm': { id: 'wpn001', instanceId: 'h-l', name: 'Rostiger Bohrer', type: 'Waffe', slot: 'Arm', cost: 20, rarity: 'gewöhnlich', stats: { damage: 8, cooldown: 2000, hp: 30 }, currentHP: 3 },
    'R-Arm': null,
    'Rumpf': { id: 'arm001', instanceId: 'h-r', name: 'Schrottplatten', type: 'Panzerung', slot: 'Rumpf', cost: 25, rarity: 'gewöhnlich', stats: { hp: 120 }, currentHP: 10 },
    'Beine': { id: 'leg001', instanceId: 'h-b', name: 'Rostige Servos', type: 'Antrieb', slot: 'Beine', cost: 15, rarity: 'gewöhnlich', stats: { hp: 70, dodge: 0.05, speed: 0.05 }, currentHP: 7 },
    'Energie': null,
};

const GUEST_ROBOT = {
    'L-Arm': { id: 'wpn005', instanceId: 'g-l', name: 'Laser-Pistole', type: 'Waffe', slot: 'Arm', cost: 70, rarity: 'selten', stats: { damage: 20, cooldown: 1800, hp: 50, energyCost: 8 }, currentHP: 50 },
    'R-Arm': null,
    'Rumpf': { id: 'arm004', instanceId: 'g-r', name: 'Stahlpanzer', type: 'Panzerung', slot: 'Rumpf', cost: 60, rarity: 'selten', stats: { hp: 200 }, currentHP: 200 },
    'Beine': null,
    'Energie': { id: 'pwr001', instanceId: 'g-e', name: 'Kleine Batterie', type: 'Energie', slot: 'Energie', cost: 10, rarity: 'gewöhnlich', stats: { hp: 50, energyGen: 4, maxEnergy: 30 }, currentHP: 50 },
};

test.describe('Online-Verbindung (Aufgabe 10)', () => {
    test('hides Online entry by default without ?online=1 and does not load Trystero', async ({ page }) => {
        const loadedUrls = [];
        page.on('request', req => loadedUrls.push(req.url()));

        await page.goto('/');
        await page.evaluate(v => localStorage.setItem('roboArena_lastSeenVersion', v), CURRENT_VERSION);
        await page.reload();

        await expect(page.locator('#nav-online')).toBeHidden();
        expect(loadedUrls.some(u => u.includes('trystero'))).toBe(false);
    });

    test('connects two contexts, exchanges bots, keeps savegame intact, and handles reconnect', async ({ browser }) => {
        const hub = createPlaywrightTransportHub();
        const ctxHost = await browser.newContext();
        const ctxGuest = await browser.newContext();

        try {
            const hostPage = await hub.attachContext(ctxHost, 'host');
            const guestPage = await hub.attachContext(ctxGuest, 'guest');

            await hostPage.clock.install();

            await seedSaveAndOpenOnline(hostPage, HOST_ROBOT);
            await seedSaveAndOpenOnline(guestPage, GUEST_ROBOT);

            // Host erstellt Raum
            await hostPage.click('#online-create-btn');
            const roomCode = (await hostPage.locator('#online-room-code').textContent()).trim();
            expect(roomCode).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);

            // Gast tritt bei
            await guestPage.fill('#online-code-input', roomCode);
            await guestPage.click('#online-join-btn');

            // Beide sehen den Bot des anderen und seinen Gesamtwert
            await expect(hostPage.locator('#online-status')).toContainText('Verbunden – beide Bots bereit');
            await expect(guestPage.locator('#online-status')).toContainText('Verbunden – beide Bots bereit');

            await expect(hostPage.locator('#online-local-power')).toHaveText('Wert: 60 C');
            await expect(hostPage.locator('#online-remote-power')).toHaveText('Wert: 140 C');
            await expect(hostPage.locator('#online-remote-bot')).toContainText('Laser-Pistole');
            await expect(hostPage.locator('#online-remote-bot')).toContainText('Stahlpanzer');

            await expect(guestPage.locator('#online-local-power')).toHaveText('Wert: 140 C');
            await expect(guestPage.locator('#online-remote-power')).toHaveText('Wert: 60 C');
            await expect(guestPage.locator('#online-remote-bot')).toContainText('Rostiger Bohrer');
            await expect(guestPage.locator('#online-remote-bot')).toContainText(`HP ${ALL_PARTS.find((p) => p.id === 'wpn001').stats.hp}`);

            // Eigener Spielstand (beschädigte HP) wurde nicht verändert
            const savedHostHP = await hostPage.evaluate(() => {
                const raw = JSON.parse(localStorage.getItem('roboArenaSave_v1'));
                return raw.robot['L-Arm'].currentHP;
            });
            expect(savedHostHP).toBe(3);

            // Verbindungsabbruch -> 15 s Countdown -> Wiederkehr innerhalb der Zeit setzt fort
            await hub.simulateDisconnect('guest');
            await expect(hostPage.locator('#online-status')).toContainText('15 s');
            await hostPage.clock.runFor(4000);
            await expect(hostPage.locator('#online-status')).toContainText('11 s');

            await hub.simulateReconnect('guest');
            await expect(hostPage.locator('#online-status')).toContainText('Verbunden – beide Bots bereit');

            // Erneuter Abbruch ohne Wiederkehr -> Ende nach 15 s mit Hinweis
            await hub.simulateDisconnect('guest');
            await expect(hostPage.locator('#online-status')).toContainText('15 s');
            await hostPage.clock.runFor(15000);
            await expect(hostPage.locator('#online-status')).toContainText('Verbindung abgebrochen');
            await expect(hostPage.locator('#online-lobby-controls')).toBeVisible();
        } finally {
            await ctxHost.close();
            await ctxGuest.close();
        }
    });

    test('rejects wrong protocol version and manipulated bot data', async ({ browser }) => {
        const hub = createPlaywrightTransportHub();
        const ctxHost = await browser.newContext();

        try {
            const hostPage = await hub.attachContext(ctxHost, 'host');
            await seedSaveAndOpenOnline(hostPage, HOST_ROBOT);

            // 1. Falsche Protokollversion
            await hostPage.click('#online-create-btn');
            await expect(hostPage.locator('#online-room-code')).not.toHaveText('------');
            await hub.injectPacket('host', { type: 'hello', v: 999 });
            await expect(hostPage.locator('#online-status')).toContainText('Unterschiedliche Protokollversion');
            await expect(hostPage.locator('#online-lobby-controls')).toBeVisible();

            // 2. Manipulierte Bot-Daten (falsches Teil / HTML-Injection-Versuch)
            await hostPage.click('#online-create-btn');
            await expect(hostPage.locator('#online-room-code')).not.toHaveText('------');
            await hub.injectPacket('host', { type: 'hello', v: PROTOCOL_VERSION });
            await hub.injectPacket('host', {
                type: 'bot',
                v: PROTOCOL_VERSION,
                slots: {
                    'L-Arm': 'arm001', // Panzerung im Waffen-Slot
                    'Rumpf': '<img src=x onerror=window.__xss=1>',
                },
            });
            await expect(hostPage.locator('#online-status')).toContainText('Ungültige Bot-Daten');
            await expect(hostPage.locator('#online-remote-power')).toHaveText('Wert: —');
            const xssTriggered = await hostPage.evaluate(() => Boolean(window.__xss));
            expect(xssTriggered).toBe(false);
        } finally {
            await ctxHost.close();
        }
    });

    test('B2 & B3: rejects third browser with Raum voll and leaves room when navigating away', async ({ browser }) => {
        const hub = createPlaywrightTransportHub();
        const ctxHost = await browser.newContext();
        const ctxGuest = await browser.newContext();
        const ctxThird = await browser.newContext();

        try {
            const hostPage = await hub.attachContext(ctxHost, 'host');
            const guestPage = await hub.attachContext(ctxGuest, 'guest');
            const thirdPage = await hub.attachContext(ctxThird, 'third');

            await seedSaveAndOpenOnline(hostPage, HOST_ROBOT);
            await seedSaveAndOpenOnline(guestPage, GUEST_ROBOT);
            await seedSaveAndOpenOnline(thirdPage, HOST_ROBOT);

            await hostPage.click('#online-create-btn');
            const roomCode = (await hostPage.locator('#online-room-code').textContent()).trim();

            await guestPage.fill('#online-code-input', roomCode);
            await guestPage.click('#online-join-btn');
            await expect(hostPage.locator('#online-status')).toContainText('Verbunden – beide Bots bereit');
            await expect(guestPage.locator('#online-status')).toContainText('Verbunden – beide Bots bereit');

            // Dritter Browser tritt demselben Raum bei -> Raum voll
            await thirdPage.fill('#online-code-input', roomCode);
            await thirdPage.click('#online-join-btn');
            await expect(thirdPage.locator('#online-status')).toContainText('Raum voll');

            // Host und Gast bleiben ungestört verbunden
            await expect(hostPage.locator('#online-status')).toContainText('Verbunden – beide Bots bereit');
            await expect(guestPage.locator('#online-status')).toContainText('Verbunden – beide Bots bereit');

            // B3: Wechsel von Online zum Markt beendet die Sitzung und sendet leave
            await guestPage.click('#nav-market');
            await expect(guestPage.locator('#market-view')).toHaveClass(/active-view/);
            await expect(hostPage.locator('#online-status')).toContainText('Gegner hat den Raum verlassen');
        } finally {
            await ctxHost.close();
            await ctxGuest.close();
            await ctxThird.close();
        }
    });
});
