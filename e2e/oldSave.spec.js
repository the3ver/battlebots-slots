import { test, expect } from '@playwright/test';
import { CURRENT_VERSION } from '../js/config/version.js';
import { ALL_PARTS } from '../js/data/parts.js';

const owned = (id, cost) => {
    const base = ALL_PARTS.find((p) => p.id === id);
    return { ...structuredClone(base), cost, instanceId: `i-${id}`, currentHP: base.stats.hp };
};

test('Spielstand mit alten Preisen lädt, der Verkauf zählt den niedrigeren Preis', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    await page.evaluate(({ version, save }) => {
        localStorage.clear();
        localStorage.setItem('roboArena_lastSeenVersion', version);
        localStorage.setItem('roboArenaSave_v1', JSON.stringify(save));
    }, {
        version: CURRENT_VERSION,
        // Dyson für 800 gekauft (heute 250), Vibro-Klinge für 350 (heute 800)
        save: { credits: 0, tools: [], inventory: [owned('pwr012', 800), owned('wpn014', 350)], robot: { 'L-Arm': null, 'R-Arm': null, Rumpf: null, Beine: null, Energie: null } },
    });
    await page.reload();

    const sell = (id) => page.locator(`.btn-sell[data-id="i-${id}"]`);
    await expect(sell('pwr012')).toHaveText(/Verkaufen \(188 C\)/);
    await expect(sell('wpn014')).toHaveText(/Verkaufen \(263 C\)/);
    await sell('pwr012').click();
    await page.getByRole('button', { name: 'Verkaufen', exact: true }).click();
    await expect(page.locator('#player-credits')).toHaveText('188');
    expect(errors).toEqual([]);
});

test('Partikel-Kanone aus 1.5.0 trifft in Werkstatt und Kampf mit dem heutigen Wert', async ({ page }) => {
    const cannon = owned('wpn017', 580);
    cannon.stats.damage = 50;
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/');
    await page.evaluate(({ version, save }) => {
        localStorage.clear();
        localStorage.setItem('roboArena_lastSeenVersion', version);
        localStorage.setItem('roboArenaSave_v1', JSON.stringify(save));
    }, {
        version: CURRENT_VERSION,
        save: {
            credits: 100, tools: [], inventory: [{ ...cannon, instanceId: 'spare' }],
            robot: { 'L-Arm': cannon, 'R-Arm': null, Rumpf: owned('arm006', 90), Beine: null, Energie: owned('pwr004', 80) },
        },
    });
    await page.reload();

    await expect(page.locator('#inventory-items')).toContainText(/DAMAGE\s*65/);
    await page.click('#nav-arena');
    await page.click('#ladder-start-battle-btn');
    const damage = await page.evaluate(async () => {
        const { gameState } = await import('/js/state/gameState.js');
        return gameState.battleState.sim.sides.a.parts['L-Arm'].stats.damage;
    });
    expect(damage).toBe(65);
    // Gespeichert bleibt, was gespeichert war
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('roboArenaSave_v1')));
    expect(stored.robot['L-Arm'].stats.damage).toBe(50);
});
