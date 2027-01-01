import { test, expect } from '@playwright/test';
import { CURRENT_VERSION } from '../js/config/version.js';
import { ALL_PARTS } from '../js/data/parts.js';
import { createPlaywrightTransportHub } from './transportHub.js';

// Der Gast kann dem Gastgeber nichts anhaben, bevor dieser angreift: So bestimmt jeder Test,
// wann der Kampf endet (nach dem ersten Angriff in wenigen Sekunden).
const STRONG = { 'L-Arm': 'wpn014', 'R-Arm': 'wpn015', Rumpf: 'arm004', Beine: 'leg004', Energie: 'pwr004' };
const WEAK = { 'L-Arm': 'wpn001', 'R-Arm': null, Rumpf: 'arm001', Beine: 'leg001', Energie: null };

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };

// PROOF=<ordner> speichert Bilder, jeweils in Handy- und Desktopgröße.
const PROOF = process.env.PROOF;
async function shot(page, name) {
    if (!PROOF) return;
    const before = page.viewportSize();
    for (const viewport of [PHONE, DESKTOP]) {
        await page.setViewportSize(viewport);
        await page.waitForTimeout(150);
        await page.screenshot({ path: `${PROOF}/${name}-${viewport.width}.png` });
    }
    await page.setViewportSize(before);
}

function save(ids) {
    const robot = Object.fromEntries(Object.entries(ids).map(([slot, id]) => {
        const part = ALL_PARTS.find((p) => p.id === id);
        // Beschädigt gespeichert: Gekämpft wird trotzdem mit voll reparierten Kopien.
        return [slot, part ? { ...part, instanceId: `${slot}-${id}`, currentHP: 3 } : null];
    }));
    return JSON.stringify({ credits: 250, inventory: [], tools: [], robot });
}

const storedSave = (page) => page.evaluate(() => localStorage.getItem('roboArenaSave_v1'));

async function openLobby(page, ids, viewport) {
    await page.setViewportSize(viewport);
    await page.goto('/?online=1');
    await page.evaluate(({ version, json }) => {
        localStorage.clear();
        localStorage.setItem('roboArena_lastSeenVersion', version);
        localStorage.setItem('roboArenaSave_v1', json);
    }, { version: CURRENT_VERSION, json: save(ids) });
    await page.reload();
    await page.click('#nav-online');
}

async function setup(browser, { hubOptions, hostViewport = PHONE, guestViewport = DESKTOP, hostBot = STRONG, guestBot = WEAK } = {}) {
    const hub = createPlaywrightTransportHub(hubOptions);
    const contexts = [await browser.newContext(), await browser.newContext()];
    const host = await hub.attachContext(contexts[0], 'host');
    const guest = await hub.attachContext(contexts[1], 'guest');
    const errors = [];
    [host, guest].forEach((page) => page.on('pageerror', (error) => errors.push(error.message)));
    await openLobby(host, hostBot, hostViewport);
    await openLobby(guest, guestBot, guestViewport);
    await host.click('#online-create-btn');
    const code = (await host.locator('#online-room-code').textContent()).trim();
    await guest.fill('#online-code-input', code);
    await guest.click('#online-join-btn');
    await expect(host.locator('#online-ready-btn')).toBeEnabled();
    await expect(guest.locator('#online-ready-btn')).toBeEnabled();
    const saves = [await storedSave(host), await storedSave(guest)];

    return {
        hub,
        code,
        host,
        guest,
        async done() {
            // Kein Schaden, keine Credits, kein Fortschritt.
            expect([await storedSave(host), await storedSave(guest)]).toEqual(saves);
            expect(errors).toEqual([]);
            await Promise.all(contexts.map((context) => context.close()));
        },
    };
}

const weaponButton = (page, slot = 'L-Arm') => page.locator(`#arena-controls button[data-slot="${slot}"]`);
const resultTitle = (page) => page.locator('#online-result-title');

async function waitForFight({ host, guest }) {
    for (const page of [host, guest]) {
        await expect(page.locator('#arena-countdown-overlay')).toBeHidden({ timeout: 10000 });
        await expect(weaponButton(page)).toBeEnabled();
    }
}

async function startFight(match) {
    await match.host.click('#online-ready-btn');
    await expect(match.guest.locator('#online-ready-status')).toHaveText('Gegner ist bereit.');
    await match.guest.click('#online-ready-btn');
    await waitForFight(match);
}

/** Klickt auf beiden Seiten die freien Waffenknöpfe, bis beide ein Ergebnis zeigen. */
async function fightToEnd(pages, { pauseMs = 100 } = {}) {
    await expect(async () => {
        for (const page of pages) {
            for (const slot of ['L-Arm', 'R-Arm']) {
                const button = weaponButton(page, slot);
                if (await button.isVisible() && await button.isEnabled() && !(await resultTitle(page).isVisible())) {
                    await button.click({ timeout: 500 }).catch(() => {});
                }
            }
        }
        for (const page of pages) await expect(resultTitle(page)).toBeVisible({ timeout: pauseMs });
    }).toPass({ timeout: 60000, intervals: [50] });
}

const partHp = (page, list) => page.locator(`#${list}-robot-parts .arena-part-row`)
    .evaluateAll((rows) => rows.map((row) => row.querySelector('.hp-display')?.textContent ?? '-'));

async function expectSameOutcome({ hub, host, guest }) {
    await expect(resultTitle(host)).toHaveText('🏆 Sieg');
    await expect(resultTitle(guest)).toHaveText('💥 Niederlage');
    await expect(host.locator('#online-result-reason')).toHaveText(/Gegner/);
    await expect(guest.locator('#online-result-reason')).toHaveText(/Dein|Entwaffnet/);
    expect(await partHp(host, 'player')).toEqual(await partHp(guest, 'opponent'));
    expect(await partHp(host, 'opponent')).toEqual(await partHp(guest, 'player'));
    // Beide haben denselben Endstand [Tick, Prüfsumme] gemeldet.
    const ends = ['host', 'guest'].map((id) => hub.sent.filter((m) => m.from.startsWith(id) && m.packet.e).at(-1).packet);
    expect(ends[0].e).toEqual(ends[1].e);
    expect(ends[0].r).toBe(ends[1].r);
}

const hasNoScroll = (page) => page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight);

test.describe('Online-Kampf (Aufgabe 11)', () => {
    // Echte Zeit: Countdown und Kämpfe in zwei Fenstern, auf langsamen Rechnern über 30 s.
    test.describe.configure({ timeout: 90000 });

    test('zwei Spieler kämpfen mit Klicks bis zum Ende, Revanche, Verlassen', async ({ browser }) => {
        const match = await setup(browser);
        const { host, guest } = match;
        await expect(host.locator('#online-remote-power')).toContainText('Wert:');
        await shot(host, 'warteraum-gastgeber');
        await shot(guest, 'warteraum-gast');

        await startFight(match);
        await expect(host.locator('#arena-combat-badge')).toHaveText('Online-Kampf');
        await expect(host.locator('#nav-market')).toBeDisabled();
        // Abklingzeit des Gegners wie im normalen Kampf.
        await expect(host.locator('#opponent-robot-parts .arena-enemy-cd').first()).toBeVisible();
        expect(await hasNoScroll(host)).toBe(true);

        // Knopf reagiert sofort, der Tick folgt.
        await weaponButton(guest).click();
        await expect(weaponButton(guest)).toContainText(/Befehl läuft|Lädt/);
        await weaponButton(host).click();
        await expect(weaponButton(host)).toContainText('Lädt');
        await shot(host, 'kampf-gastgeber');
        await shot(guest, 'kampf-gast');

        await fightToEnd([host, guest]);
        await expectSameOutcome(match);
        await shot(host, 'ergebnis-gastgeber');
        await shot(guest, 'ergebnis-gast');

        // Revanche braucht beide.
        await host.click('#online-rematch-btn');
        await expect(guest.locator('#online-result-status')).toHaveText('Gegner will eine Revanche.');
        await expect(host.locator('#online-rematch-btn')).toHaveText('Warte auf Gegner…');
        await guest.click('#online-rematch-btn');
        await waitForFight(match);
        await fightToEnd([host, guest]);
        await expectSameOutcome(match);

        await guest.click('#online-exit-btn');
        await expect(guest.locator('#online-lobby-controls')).toBeVisible();
        await expect(guest.locator('#nav-market')).toBeEnabled();
        await expect(host.locator('#online-result-status')).toHaveText('Gegner hat den Raum verlassen.');
        await expect(host.locator('#online-rematch-btn')).toBeDisabled();
        await host.click('#online-exit-btn');
        await expect(host.locator('#online-view')).toHaveClass(/active-view/);
        await match.done();
    });

    test('150 ms ± 100 ms Verzögerung: gleiches Ergebnis', async ({ browser }) => {
        const match = await setup(browser, {
            hubOptions: { delayMs: 150, jitterMs: 100 },
            hostViewport: { width: 360, height: 640 },
        });
        await startFight(match);
        expect(await hasNoScroll(match.host)).toBe(true);
        await weaponButton(match.guest).click();
        await fightToEnd([match.host, match.guest]);
        await expectSameOutcome(match);
        await match.done();
    });

    test('Kampfstart schließt den offenen Dialog "Neues Spiel starten?"', async ({ browser }) => {
        const match = await setup(browser);
        const { host, guest } = match;
        await host.click('#online-ready-btn');
        await host.click('#new-game-btn');
        const dialog = host.locator('[data-app-dialog="confirm"]');
        await expect(dialog).toBeVisible();
        await expect(guest.locator('#online-ready-status')).toHaveText('Gegner ist bereit.');
        await guest.click('#online-ready-btn');

        await expect(dialog).toHaveCount(0);
        await waitForFight(match);
        // done() prüft zudem, dass der Spielstand unverändert ist
        await match.done();
    });

    test('beide ohne Rumpf: Schaden und Zerstörung landen in der richtigen Zeile', async ({ browser }) => {
        const match = await setup(browser, {
            hostBot: { ...STRONG, Rumpf: null },
            guestBot: { ...WEAK, Rumpf: null },
        });
        const { host, guest } = match;
        await startFight(match);
        const torso = (page, list) => page.locator(`#${list}-robot-parts .arena-part-row[data-slot="Rumpf"]`);

        await torso(host, 'opponent').click();
        await weaponButton(host).click();
        await expect(resultTitle(host)).toBeVisible({ timeout: 20000 });
        await expect(resultTitle(guest)).toBeVisible();

        for (const [page, hit, spared] of [[host, 'opponent', 'player'], [guest, 'player', 'opponent']]) {
            await expect(torso(page, hit).locator('.hp-display')).toHaveText('0/60');
            await expect(torso(page, hit)).toHaveAttribute('data-part-state', 'destroyed');
            await expect(torso(page, spared).locator('.hp-display')).toHaveText('60/60');
            await expect(torso(page, spared)).toHaveAttribute('data-part-state', 'intact');
            const ids = await page.locator("[id^='part-']").evaluateAll((nodes) => nodes.map((node) => node.id));
            expect(new Set(ids).size).toBe(ids.length);
        }
        await match.done();
    });

    test('Abbruch und Rückkehr innerhalb von 15 s, danach Aufgeben', async ({ browser }) => {
        const match = await setup(browser);
        const { hub, host, guest } = match;
        await startFight(match);

        await hub.simulateDisconnect('guest');
        await expect(host.locator('#arena-net-overlay')).toContainText(/noch 1[0-5] s/);
        await shot(host, 'abbruch-gastgeber');
        await expect(host.locator('#arena-net-overlay')).toContainText(/noch 1[0-2] s/);
        await hub.simulateReconnect('guest');
        await expect(host.locator('#arena-net-overlay')).toBeHidden();
        await expect(guest.locator('#arena-net-overlay')).toBeHidden();

        // Tab im Hintergrund: beide pausieren.
        const setHidden = (hidden) => guest.evaluate((value) => {
            Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
            document.dispatchEvent(new Event('visibilitychange'));
        }, hidden);
        await setHidden(true);
        await expect(host.locator('#arena-net-overlay')).toContainText('Gegner pausiert');
        await setHidden(false);
        await expect(host.locator('#arena-net-overlay')).toBeHidden();

        // Aufgeben zählt als Niederlage.
        await guest.click('#arena-surrender-btn');
        await expect(guest.locator('#arena-surrender-btn')).toHaveText('⚠️ Wirklich aufgeben?');
        await guest.waitForTimeout(450);
        await guest.click('#arena-surrender-btn');
        await expect(resultTitle(guest)).toHaveText('🏳️ Niederlage');
        await expect(guest.locator('#online-result-reason')).toHaveText('Du hast aufgegeben');
        await expect(resultTitle(host)).toHaveText('🏆 Sieg');
        await expect(host.locator('#online-result-reason')).toHaveText('Gegner hat aufgegeben');
        await match.done();
    });

    for (const [who, reloader, stayer] of [['Gastgeber', 'host', 'guest'], ['Gast', 'guest', 'host']]) {
        test(`${who} lädt mitten im Kampf neu und tritt wieder bei: neuer Kampf bis zum Ergebnis`, async ({ browser }) => {
            const match = await setup(browser);
            await startFight(match);

            await match[reloader].reload();
            await match[reloader].click('#nav-online');
            await expect(match[reloader].locator('#online-code-input')).toHaveValue(match.code);
            await match[reloader].click('#online-join-btn');
            await expect(resultTitle(match[stayer])).toHaveText('Ende ohne Wertung');
            await expect(match[stayer].locator('#online-result-reason')).toContainText('neu geladen');

            await match[stayer].click('#online-rematch-btn');
            await expect(match[reloader].locator('#online-ready-status')).toHaveText('Gegner ist bereit.');
            await match[reloader].click('#online-ready-btn');
            await waitForFight(match);
            await fightToEnd([match.host, match.guest]);
            await expectSameOutcome(match);
            await match.done();
        });
    }

    test('Navigation ist im Online-Kampf gesperrt und danach wieder frei', async ({ browser }) => {
        const match = await setup(browser);
        const { host, guest } = match;
        const navs = ['#nav-market', '#nav-workshop', '#nav-arena', '#nav-online'];

        /** Tippt jeden Nav-Knopf und ruft navigateTo direkt: Beide bleiben im Kampf. */
        async function cannotLeave() {
            for (const page of [host, guest]) {
                for (const nav of navs) {
                    await page.locator(nav).click({ force: true });
                }
                await page.evaluate(async () => {
                    const { navigateTo } = await import('/js/main.js');
                    ['market', 'workshop', 'arena', 'online'].forEach(navigateTo);
                });
                await expect(page.locator('#arena-combat-panel')).toBeVisible();
                await expect(resultTitle(page)).toBeHidden();
                for (const nav of navs) await expect(page.locator(nav)).toBeDisabled();
            }
        }

        await host.click('#online-ready-btn');
        await guest.click('#online-ready-btn');
        await expect(host.locator('#arena-countdown-overlay')).toBeVisible();
        await cannotLeave(); // Countdown
        await waitForFight(match);
        await cannotLeave(); // Kampf

        await guest.evaluate(() => {
            Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
            document.dispatchEvent(new Event('visibilitychange'));
        });
        await expect(host.locator('#arena-net-overlay')).toContainText('Gegner pausiert');
        // Das Overlay verdeckt nur die Arena, nicht die Navigation.
        await cannotLeave(); // Pause
        await guest.evaluate(() => {
            delete document.hidden;
            document.dispatchEvent(new Event('visibilitychange'));
        });
        await expect(host.locator('#arena-net-overlay')).toBeHidden();

        await fightToEnd([host, guest]);
        // Ergebnisfenster bei laufender 15-s-Frist: noch nicht "beendet".
        await match.hub.simulateDisconnect('guest');
        await expect(host.locator('#online-result-status')).toContainText(/unterbrochen.*1[0-5] s/);
        await host.click('#online-exit-btn');
        for (const nav of navs) await expect(host.locator(nav)).toBeEnabled();
        await host.click('#nav-market');
        await expect(host.locator('#market-view')).toHaveClass(/active-view/);
        await match.done();
    });

    test('Abbruch ohne Rückkehr: nach 15 s Ende ohne Wertung', async ({ browser }) => {
        const match = await setup(browser);
        await startFight(match);
        await match.hub.simulateDisconnect('guest');
        await expect(resultTitle(match.host)).toHaveText('Ende ohne Wertung', { timeout: 20000 });
        await expect(match.host.locator('#online-result-reason')).toContainText('Verbindung abgebrochen');
        await expect(match.host.locator('#online-rematch-btn')).toBeDisabled();
        // Die getrennte Seite merkt es am Herzschlag und endet ebenfalls ohne Wertung.
        await expect(resultTitle(match.guest)).toHaveText('Ende ohne Wertung', { timeout: 20000 });
        await match.done();
    });

    test('verfälschte Prüfsumme: klare Meldung, auf keiner Seite ein Ergebnis', async ({ browser }) => {
        const match = await setup(browser, {
            hubOptions: {
                tamper: (packet, from) => (from === 'guest' && packet.c ? { ...packet, c: [packet.c[0], packet.c[1] ^ 1] } : packet),
            },
        });
        await match.host.click('#online-ready-btn');
        await match.guest.click('#online-ready-btn');
        for (const page of [match.host, match.guest]) {
            await expect(resultTitle(page)).toHaveText('Ende ohne Wertung', { timeout: 20000 });
            await expect(page.locator('#online-result-reason')).toContainText('weichen voneinander ab');
        }
        await match.done();
    });
});
