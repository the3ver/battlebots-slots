import { test, expect } from '@playwright/test';
import { CURRENT_VERSION } from '../js/config/version.js';
import { ALL_PARTS } from '../js/data/parts.js';

const part = (id, instanceId) => {
    const base = ALL_PARTS.find((p) => p.id === id);
    return { ...structuredClone(base), instanceId, currentHP: base.stats.hp };
};

function save() {
    return {
        credits: 500,
        inventory: [],
        tools: [],
        robot: {
            'L-Arm': part('wpn001', 'p-larm'), 'R-Arm': part('wpn002', 'p-rarm'),
            Rumpf: part('arm013', 'p-rumpf'), Beine: part('leg004', 'p-beine'), Energie: part('pwr004', 'p-energie'),
        },
    };
}

// Echter Kampf mit festem Gegner: lange Namen, eine langsame und eine Energiewaffe.
async function openFight(page) {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/');
    await page.evaluate(({ version, data }) => {
        localStorage.clear();
        localStorage.setItem('roboArena_lastSeenVersion', version);
        localStorage.setItem('roboArenaSave_v1', JSON.stringify(data));
    }, { version: CURRENT_VERSION, data: save() });
    await page.reload();
    await page.click('#nav-arena');
    await page.click('#ladder-start-battle-btn');
    await page.evaluate(async (robot) => {
        const { gameState } = await import('/js/state/gameState.js');
        const { createBattle } = await import('/js/services/battleSim.js');
        const { renderArena } = await import('/js/ui/renderArena.js');
        gameState.opponent = robot;
        gameState.battleState.sim = createBattle({ robotA: gameState.player.robot, robotB: robot, seed: 1 });
        renderArena(gameState.battleState, gameState.player.robot, robot);
    }, {
        'L-Arm': part('wpn016', 'o-larm'), 'R-Arm': part('wpn017', 'o-rarm'),
        Rumpf: part('arm013', 'o-rumpf'), Beine: part('leg004', 'o-beine'), Energie: part('pwr001', 'o-energie'),
    });
    for (const stepMs of [1000, 1000, 1000, 750, 350]) await page.clock.fastForward(stepMs);
    await expect(page.locator('#arena-countdown-overlay')).toBeHidden();
}

const chip = (page, slot) => page.locator(`#opponent-robot-parts [data-slot="${slot}"] .arena-enemy-cd`);

const readChip = (page, slot) => chip(page, slot).evaluate((el) => ({ state: el.dataset.state, text: el.textContent }));

function layout(page) {
    return page.evaluate(() => {
        const rect = (el) => el.getBoundingClientRect();
        const inside = (r, outer) => r.top >= outer.top - 1 && r.bottom <= outer.bottom + 1
            && r.left >= outer.left - 1 && r.right <= outer.right + 1;
        const view = { top: 0, left: 0, right: window.innerWidth, bottom: window.innerHeight };
        return {
            scrollX: document.documentElement.scrollWidth - window.innerWidth,
            scrollY: document.documentElement.scrollHeight - window.innerHeight,
            outside: [...document.querySelectorAll('.arena-part-row, #arena-controls button')]
                .filter((el) => !inside(rect(el), view)).length,
            chips: [...document.querySelectorAll('.arena-enemy-cd:not(.hidden)')].map((el) => {
                const row = el.closest('.arena-part-row');
                const name = row.querySelector('.arena-part-title');
                // Die Anzeige macht die Zeile nicht höher als ohne sie
                const height = rect(row).height;
                el.style.display = 'none';
                const extraHeight = height - rect(row).height;
                el.style.display = '';
                return {
                    inRow: inside(rect(el), rect(row)),
                    besideName: rect(name).right <= rect(el).left + 0.5,
                    nameWidth: rect(name).width,
                    unclipped: el.scrollWidth <= el.clientWidth,
                    extraHeight,
                };
            }),
        };
    });
}

test.describe('Abklingzeit der Gegnerwaffen', () => {
    for (const [width, height] of [[360, 640], [390, 844], [1280, 800]]) {
        test(`${width}x${height}: lädt mit Restzeit, wird bereit, ohne Scrollen und Überlappung`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await openFight(page);
            await expect(chip(page, 'L-Arm')).toHaveText('Bereit');
            await expect(page.locator('#player-robot-parts .arena-enemy-cd')).toHaveCount(0);

            // Jede Änderung der Anzeige mitschreiben: "Bereit" steht oft nur einen Tick lang.
            await chip(page, 'L-Arm').evaluate((el) => {
                window.__seen = [];
                new MutationObserver(() => window.__seen.push({ state: el.dataset.state, text: el.textContent }))
                    .observe(el, { childList: true, attributes: true, attributeFilter: ['data-state'] });
            });
            for (let i = 0; i < 200 && (await readChip(page, 'L-Arm')).state !== 'cooldown'; i++) await page.clock.runFor(50);
            expect((await readChip(page, 'L-Arm')).state).toBe('cooldown');

            const m = await layout(page);
            expect(m.scrollX).toBeLessThanOrEqual(0);
            expect(m.scrollY).toBeLessThanOrEqual(2);
            expect(m.outside).toBe(0);
            expect(m.chips).toHaveLength(2);
            for (const c of m.chips) {
                expect(c).toMatchObject({ inRow: true, besideName: true, unclipped: true });
                expect(c.nameWidth).toBeGreaterThan(50);
                expect(Math.abs(c.extraHeight)).toBeLessThanOrEqual(1);
            }

            // Länger als die Abklingzeit der Klinge (2,8 s)
            await page.clock.runFor(3500);
            const seen = await page.evaluate(() => window.__seen);
            const from = seen.findIndex((s) => s.state === 'cooldown');
            const to = seen.findIndex((s, i) => i > from && s.state === 'ready');
            expect(to).toBeGreaterThan(from);
            expect(seen[to].text).toBe('Bereit');
            const run = seen.slice(from, to);
            for (const s of run) expect(s.text).toMatch(/^Lädt \d\.\ds$/);
            const left = run.map((s) => Number(s.text.match(/[\d.]+/)[0]));
            expect(left.length).toBeGreaterThan(10);
            expect(left).toEqual([...left].sort((a, b) => b - a));
        });
    }

    test('Energie fehlt und zerstörte Waffe', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await openFight(page);
        const enemy = (change) => page.evaluate(async (change) => {
            const { gameState } = await import('/js/state/gameState.js');
            const side = gameState.battleState.sim.sides.b;
            if (change === 'drain') side.currentEnergy = 0;
            else side.parts['L-Arm'].currentHP = 0;
        }, change);

        await enemy('drain');
        await page.clock.runFor(50);
        await expect(chip(page, 'R-Arm')).toHaveText('E fehlt');

        await enemy('destroy');
        await page.clock.runFor(50);
        await expect(chip(page, 'L-Arm')).toHaveAttribute('data-state', 'destroyed');
        await expect(chip(page, 'L-Arm')).toBeHidden();
        await expect(page.locator('#opponent-robot-parts [data-slot="L-Arm"]')).toContainText('ZERSTÖRT');
    });
});
