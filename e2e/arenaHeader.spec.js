import { test, expect } from '@playwright/test';
import { CURRENT_VERSION } from '../js/config/version.js';
import { ALL_PARTS } from '../js/data/parts.js';
import { ARENAS } from '../js/data/arenas.js';

const owned = (id) => {
    const base = ALL_PARTS.find((p) => p.id === id);
    return { ...structuredClone(base), instanceId: `i-${id}`, currentHP: base.stats.hp };
};

for (const [width, height] of [[360, 640], [390, 844]]) {
    test(`${width}x${height}: Energiezahl im Gegner-Kopf ist bei jedem Boss-Namen ganz lesbar`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
        await page.goto('/');
        await page.evaluate(({ version, save }) => {
            localStorage.clear();
            localStorage.setItem('roboArena_lastSeenVersion', version);
            localStorage.setItem('roboArenaSave_v1', JSON.stringify(save));
        }, {
            version: CURRENT_VERSION,
            save: { credits: 100, tools: [], inventory: [], robot: { 'L-Arm': owned('wpn001'), 'R-Arm': null, Rumpf: owned('arm013'), Beine: null, Energie: owned('pwr012') } },
        });
        await page.reload();
        await page.click('#nav-arena');
        await page.click('#ladder-start-battle-btn');

        for (const name of ARENAS.map((a) => a.boss.name)) {
            const m = await page.evaluate(async (name) => {
                const { gameState } = await import('/js/state/gameState.js');
                const { updateEnergyBars } = await import('/js/ui/renderArena.js');
                const side = gameState.battleState.sim.sides.b;
                side.maxEnergy = side.currentEnergy = 140;
                updateEnergyBars(gameState.battleState.sim);
                const title = document.getElementById('arena-opponent-title');
                title.textContent = `💀 ${name}`;
                const rect = (id) => document.getElementById(id).getBoundingClientRect();
                const value = document.getElementById('opponent-energy-text');
                return {
                    text: value.textContent,
                    valueRight: rect('opponent-energy-text').right,
                    cardRight: rect('arena-opponent').right,
                    viewport: window.innerWidth,
                    gap: rect('opponent-energy-text').left - rect('arena-opponent-title').right,
                    clipped: value.scrollWidth - value.clientWidth,
                    nameWidth: rect('arena-opponent-title').width,
                };
            }, name);
            expect(m.text).toBe('140/140 E');
            expect(m.valueRight, name).toBeLessThanOrEqual(m.cardRight - 1);
            expect(m.cardRight, name).toBeLessThanOrEqual(m.viewport);
            expect(m.gap, name).toBeGreaterThanOrEqual(0);
            expect(m.clipped, name).toBeLessThanOrEqual(0);
            expect(m.nameWidth, name).toBeGreaterThan(40);
        }
    });
}
