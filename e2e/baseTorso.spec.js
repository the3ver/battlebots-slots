import { test, expect } from '@playwright/test';
import { createPlaywrightTransportHub } from './transportHub.js';

// PROOF=<ordner> speichert Bilder in drei Größen.
const PROOF = process.env.PROOF;
const SIZES = [{ width: 360, height: 640 }, { width: 390, height: 844 }, { width: 1280, height: 800 }];

async function shot(page, name) {
    if (!PROOF) return;
    const before = page.viewportSize();
    const pause = () => new Promise((resolve) => setTimeout(resolve, 700));
    for (const size of SIZES) {
        await page.setViewportSize(size);
        await pause();
        await page.screenshot({ path: `${PROOF}/${name}-${size.width}x${size.height}.png` });
    }
    await page.setViewportSize(before);
}

/** Für die Bilder: Toast ablaufen lassen, Roboter-Slots nach oben. */
async function showSlots(page) {
    await page.clock.runFor(5000);
    await page.locator('#robot-slots-visual').evaluate((el) => el.scrollIntoView({ block: 'start' }));
}

/** Neuer Spieler: leerer Speicher, Neuigkeiten weggeklickt. */
async function newPlayer(page, path = '/') {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    await page.click('#confirm-whats-new-btn');
    await expect(page.locator('#player-credits')).toHaveText('100');
}

// Das Angebot ist Zufall: neu laden (neues Angebot), bis es die Teileart führt
async function buyCheapest(page, type) {
    let pick = null;
    for (let attempt = 0; attempt < 20 && !pick; attempt++) {
        if (attempt > 0) await page.reload();
        await page.click('#nav-market');
        pick = await page.evaluate(async (wanted) => {
            const { gameState } = await import('./js/state/gameState.js');
            const offer = gameState.marketItems.filter((item) => item.type === wanted);
            return offer.sort((a, b) => a.cost - b.cost)[0] ?? null;
        }, type);
    }
    expect(pick).not.toBeNull();
    await page.locator('#market-items .card', { hasText: pick.name }).getByRole('button', { name: /Kaufen/ }).click();
    await page.click('#confirm-buy-btn');
    return pick;
}

async function equipEverything(page) {
    await page.click('#nav-workshop');
    const equip = page.locator('#inventory-items .btn-equip');
    while (await equip.count()) await equip.first().click();
}

test('Neuer Spieler kämpft mit nur einer Waffe und kauft danach einen Rumpf', async ({ page }) => {
    test.setTimeout(240_000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await newPlayer(page);

    await buyCheapest(page, 'Waffe');
    await equipEverything(page);
    const torsoSlot = page.locator('#slot-pos-rumpf');
    await expect(torsoSlot).toContainText('Basis-Rumpf');
    await expect(torsoSlot).toContainText('Fest eingebaut');
    await expect(torsoSlot).toContainText('ab 180 HP');
    await expect(torsoSlot.locator('button')).toHaveCount(0);
    await showSlots(page);
    await shot(page, '1-werkstatt-basis-rumpf');

    await page.click('#nav-arena');
    // Die Zeit läuft nur über runFor, so endet der Kampf nicht zwischen Prüfung und Klick
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
    await page.click('#ladder-start-battle-btn');
    await page.clock.runFor(4200);
    const ownTorso = page.locator('#player-robot-parts .arena-part-row[data-slot="Rumpf"]');
    await expect(ownTorso).toContainText('Basis-Rumpf');
    await expect(ownTorso).toContainText('60/60');
    await shot(page, '2-kampf-basis-rumpf');

    const result = page.locator('#battle-result-modal');
    for (let i = 0; i < 300 && await result.isHidden(); i++) {
        const button = page.locator('#arena-controls button[data-slot="L-Arm"]');
        if (await button.isEnabled().catch(() => false)) await button.click({ force: true }).catch(() => {});
        await page.clock.runFor(400);
    }
    await expect(result).toBeVisible();
    await shot(page, '3-ergebnis');
    await page.click('#battle-result-close-btn');

    const torso = await buyCheapest(page, 'Panzerung');
    await equipEverything(page);
    await expect(torsoSlot).toContainText(torso.name);
    await expect(torsoSlot).not.toContainText('Basis-Rumpf');
    await showSlots(page);
    await shot(page, '4-werkstatt-gekaufter-rumpf');

    // Nach dem Ablegen ist der Basis-Rumpf wieder da
    await torsoSlot.locator('.btn-unequip').click();
    await expect(torsoSlot).toContainText('Basis-Rumpf');
    expect(errors).toEqual([]);
});

test('Online: Bots ohne Rumpf treten auf beiden Seiten mit Basis-Rumpf an', async ({ browser }) => {
    const hub = createPlaywrightTransportHub();
    const contexts = [await browser.newContext(), await browser.newContext()];
    const pages = [await hub.attachContext(contexts[0], 'host'), await hub.attachContext(contexts[1], 'guest')];
    const errors = [];
    for (const page of pages) {
        page.on('pageerror', (error) => errors.push(error.message));
        await newPlayer(page, '/?online=1');
        await buyCheapest(page, 'Waffe');
        await equipEverything(page);
        await page.click('#nav-online');
    }
    const [host, guest] = pages;
    await host.click('#online-create-btn');
    const code = (await host.locator('#online-room-code').textContent()).trim();
    await guest.fill('#online-code-input', code);
    await guest.click('#online-join-btn');
    for (const page of pages) {
        await expect(page.locator('#online-ready-btn')).toBeEnabled();
        for (const card of ['#online-local-bot', '#online-remote-bot']) {
            await expect(page.locator(`${card} [data-slot="Rumpf"]`)).toContainText('Basis-Rumpf');
        }
    }
    await shot(host, '5-online-warteraum');
    await host.click('#online-ready-btn');
    await guest.click('#online-ready-btn');
    for (const page of pages) {
        await expect(page.locator('#arena-countdown-overlay')).toBeHidden({ timeout: 10000 });
        await expect(page.locator('#opponent-robot-parts [data-slot="Rumpf"]')).toContainText('Basis-Rumpf');
    }
    await shot(host, '6-online-kampf');
    expect(errors).toEqual([]);
    await Promise.all(contexts.map((context) => context.close()));
});

test('Notlage ohne Credits mit kaputtem Rumpf: Notfall-Hilfe gibt eine Waffe, der Basis-Rumpf springt ein', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await newPlayer(page);
    await page.evaluate(() => {
        const torso = { id: 'arm001', name: 'Schrottplatten', type: 'Panzerung', slot: 'Rumpf', cost: 8, rarity: 'gewöhnlich', stats: { hp: 180 }, instanceId: 'kaputt', currentHP: 0 };
        localStorage.setItem('roboArenaSave_v1', JSON.stringify({
            credits: 0, inventory: [], tools: [], robot: { 'L-Arm': null, 'R-Arm': null, Rumpf: torso, Beine: null, Energie: null },
        }));
    });
    await page.reload();
    await page.click('#workshop-emergency-recovery-btn');
    await expect(page.locator('#slot-pos-rumpf')).toContainText('Zerstört: Im Kampf springt der Basis-Rumpf ein');
    await shot(page, '7-notlage');

    await page.click('#nav-arena');
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
    await page.click('#ladder-start-battle-btn');
    await page.clock.runFor(4200);
    await expect(page.locator('#player-robot-parts .arena-part-row[data-slot="Rumpf"]')).toContainText('60/60');
});
