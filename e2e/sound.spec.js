import { test, expect } from '@playwright/test';
import { CURRENT_VERSION } from '../js/config/version.js';
import { ALL_PARTS } from '../js/data/parts.js';

function part(id) {
    const base = ALL_PARTS.find((p) => p.id === id);
    return { ...structuredClone(base), instanceId: `p-${id}`, currentHP: base.stats.hp };
}

const SAVE = {
    credits: 500,
    inventory: [],
    tools: [],
    robot: {
        'L-Arm': part('wpn015'),
        'R-Arm': part('wpn016'),
        'Rumpf': part('arm013'),
        'Beine': part('leg010'),
        'Energie': part('pwr012'),
    },
};

// Zeichnet am echten AudioContext auf, welche Klänge wirklich starten.
async function observeAudio(page) {
    await page.addInitScript(() => {
        window.__sounds = [];
        window.__contexts = 0;
        const Real = window.AudioContext;
        window.AudioContext = class extends Real {
            constructor(...args) {
                super(...args);
                window.__contexts += 1;
            }
        };
        for (const proto of [OscillatorNode.prototype, AudioBufferSourceNode.prototype]) {
            const start = proto.start;
            proto.start = function (...args) {
                window.__sounds.push(this.soundName);
                return start.apply(this, args);
            };
        }
    });
}

// Die Kampf-Tests hören nur zu: Die 2D-Darstellung spart auf ausgelasteten Rechnern viel Zeit.
async function without3d(page) {
    test.slow();
    await page.addInitScript(() => {
        const getContext = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
            return String(type).includes('webgl') ? null : getContext.call(this, type, ...args);
        };
    });
}

async function openWorkshop(page, save = SAVE) {
    await page.addInitScript(() => {
        let seed = 43;
        Math.random = () => {
            seed = (seed * 48271) % 2147483647;
            return seed / 2147483647;
        };
    });
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/');
    await page.evaluate(({ version, data }) => {
        localStorage.setItem('roboArena_lastSeenVersion', version);
        localStorage.setItem('roboArenaSave_v1', JSON.stringify(data));
    }, { version: CURRENT_VERSION, data: save });
    await page.reload();
    await expect(page.locator('#workshop-view')).toHaveClass(/active-view/);
}

async function startBattle(page) {
    await page.click('#nav-arena');
    await page.click('#ladder-start-battle-btn');
    for (const ms of [1000, 1000, 1000, 750, 350]) await page.clock.fastForward(ms);
    await expect(page.locator('#arena-countdown-overlay')).toBeHidden();
}

async function fightToEnd(page) {
    const result = page.locator('#battle-result-modal');
    for (let i = 0; i < 600 && !(await result.isVisible()); i++) {
        await page.evaluate(() => {
            document.querySelector('button[data-action="player-attack"]:not([disabled])')?.click();
        });
        await page.clock.fastForward(250);
    }
    await expect(result).toBeVisible();
}

const heard = (page) => page.evaluate(() => [...new Set(window.__sounds)]);
const visibleToggle = (page) => page.locator('.sound-toggle:visible');

test.describe('Ton', () => {
    test('Kampf: Countdown, Angriff, Treffer, Zerstörung und Sieg klingen', async ({ page }) => {
        await without3d(page);
        const errors = [];
        page.on('pageerror', (err) => errors.push(err.message));
        await observeAudio(page);
        await openWorkshop(page);
        await startBattle(page);
        await fightToEnd(page);

        await expect(page.locator('#battle-result-title')).toContainText('Sieg');
        const sounds = await heard(page);
        expect(sounds).toEqual(expect.arrayContaining([
            'countdown', 'countdown_go', 'attack_stich', 'attack_klinge', 'hit', 'destroyed', 'victory',
        ]));
        expect(sounds).not.toContain('defeat');
        expect(errors).toEqual([]);
    });

    test('Aufgeben klingt nach Niederlage, ein Kauf nach Kauf', async ({ page }) => {
        await without3d(page);
        await observeAudio(page);
        await openWorkshop(page);
        await startBattle(page);
        await page.click('#arena-surrender-btn');
        await page.clock.fastForward(450);
        await page.click('#arena-surrender-btn');
        await expect(page.locator('#battle-result-modal')).toBeVisible();
        expect(await heard(page)).toContain('defeat');

        await page.click('#battle-result-close-btn');
        await page.click('#nav-market');
        await page.locator('#market-items .card button:not([disabled])').first().click();
        expect(await heard(page)).not.toContain('buy');
        await page.click('#confirm-buy-btn');
        expect(await heard(page)).toContain('buy');
    });

    test('stumm: kein Klang im ganzen Kampf, Einstellung bleibt nach Neuladen und Neuem Spiel', async ({ page }) => {
        await without3d(page);
        await observeAudio(page);
        await openWorkshop(page);
        // Vor dem ersten Tippen gibt es keinen AudioContext.
        expect(await page.evaluate(() => window.__contexts)).toBe(0);
        await expect(visibleToggle(page)).toHaveAttribute('aria-pressed', 'false');
        await visibleToggle(page).click();
        await expect(visibleToggle(page)).toHaveAttribute('aria-pressed', 'true');
        await page.evaluate(() => { window.__sounds.length = 0; });

        await startBattle(page);
        await fightToEnd(page);
        expect(await heard(page)).toEqual([]);

        await page.reload();
        await expect(visibleToggle(page)).toHaveAttribute('aria-pressed', 'true');

        await page.click('#new-game-btn');
        await page.click('.app-dialog-panel button:visible >> text=Neues Spiel');
        await expect(page.locator('#market-view')).toHaveClass(/active-view/);
        await page.reload();
        await expect(visibleToggle(page)).toHaveAttribute('aria-pressed', 'true');
        expect(await page.evaluate(() => window.__contexts)).toBe(0);
    });

    test('ohne AudioContext läuft der Kampf stumm und ohne JS-Fehler', async ({ page }) => {
        await without3d(page);
        const errors = [];
        page.on('pageerror', (err) => errors.push(err.message));
        await page.addInitScript(() => {
            delete window.AudioContext;
            delete window.webkitAudioContext;
        });
        await openWorkshop(page);
        await visibleToggle(page).click();
        await visibleToggle(page).click();
        await startBattle(page);
        await fightToEnd(page);
        expect(errors).toEqual([]);
    });

    for (const [width, height] of [[360, 640], [390, 844], [1280, 800]]) {
        test(`${width}x${height}: Schalter ist überall erreichbar, auch im Kampf, mindestens 44 px`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await observeAudio(page);
            await openWorkshop(page);

            const check = async () => {
                await expect(visibleToggle(page)).toHaveCount(1);
                const box = await visibleToggle(page).boundingBox();
                expect(box.width).toBeGreaterThanOrEqual(44);
                expect(box.height).toBeGreaterThanOrEqual(44);
                expect(box.x).toBeGreaterThanOrEqual(0);
                expect(box.x + box.width).toBeLessThanOrEqual(width);
            };

            await check();
            const header = await page.locator('header.hud-header').boundingBox();
            const newGame = await page.locator('#new-game-btn').boundingBox();
            expect(newGame.x + newGame.width).toBeLessThanOrEqual(header.x + header.width);

            await startBattle(page);
            await check();
            expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(2);

            // Im laufenden Kampf abschalten: danach startet nichts mehr.
            await visibleToggle(page).click();
            await page.evaluate(() => { window.__sounds.length = 0; });
            await page.locator('button[data-action="player-attack"]').first().click();
            await page.clock.fastForward(250);
            await page.clock.fastForward(250);
            expect(await heard(page)).toEqual([]);
        });
    }
});
