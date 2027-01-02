import { test, expect } from '@playwright/test';
import { CURRENT_VERSION } from '../js/config/version.js';
import { ALL_PARTS } from '../js/data/parts.js';

function makePart(id, suffix) {
    const base = ALL_PARTS.find((p) => p.id === id);
    return {
        ...JSON.parse(JSON.stringify(base)),
        instanceId: `theme-${id}-${suffix}`,
        currentHP: base.stats.hp,
    };
}

function makeUnlockedSave(selectedArenaId = 1) {
    return {
        credits: 2500,
        inventory: [],
        tools: [],
        robot: {
            'L-Arm': makePart('wpn007', 'la'),
            'R-Arm': makePart('wpn005', 'ra'),
            'Rumpf': makePart('arm006', 'ru'),
            'Beine': makePart('leg005', 'be'),
            'Energie': makePart('pwr005', 'en'),
        },
        progression: {
            highestUnlockedArena: 5,
            selectedArenaId,
            arenaWins: { 1: 5, 2: 3, 3: 3, 4: 3, 5: 3 },
            defeatedBosses: [1, 2, 3, 4],
            completedLadder: false,
        },
    };
}

async function seedAndOpenArena(page, arenaId) {
    await page.clock.install({ time: new Date('2027-01-01T00:00:00Z') });
    await page.goto('/');
    await page.evaluate(({ version, save }) => {
        localStorage.clear();
        localStorage.setItem('roboArena_lastSeenVersion', version);
        localStorage.setItem('roboArenaSave_v1', JSON.stringify(save));
    }, { version: CURRENT_VERSION, save: makeUnlockedSave(arenaId) });
    await page.reload();
    await page.click('#nav-arena');
    await expect(page.locator('#arena-ladder-panel')).toBeVisible();
}

async function startFightAndSkipCountdown(page, arenaId) {
    await page.click(`.ladder-arena-btn[data-arena-id="${arenaId}"]`);
    await page.click('#ladder-start-battle-btn');
    for (const stepMs of [1000, 1000, 1000, 750, 350]) {
        await page.clock.fastForward(stepMs);
    }
    await expect(page.locator('#arena-countdown-overlay')).toBeHidden();
    await expect(page.locator('#arena-stage')).toHaveAttribute('data-render-mode', /webgl|2d/);
}

test.describe('Arena-Themen (Aufgabe 24)', () => {
    for (const arenaId of [1, 2, 3, 4, 5]) {
        test(`Arena ${arenaId}: eigenes Thema aktiv, ohne JS-Fehler, Zielwahl klappt`, async ({ page }) => {
            const errors = [];
            page.on('pageerror', (err) => errors.push(err.message));
            page.on('console', (msg) => {
                if (msg.type() === 'error') errors.push(msg.text());
            });

            await page.setViewportSize({ width: 390, height: 844 });
            await seedAndOpenArena(page, arenaId);

            // Leiter-Karte trägt das Thema der Arena
            await expect(page.locator(`.ladder-arena-btn[data-arena-id="${arenaId}"]`)).toHaveAttribute('data-arena-theme', `arena-${arenaId}`);

            await startFightAndSkipCountdown(page, arenaId);

            await expect(page.locator('body')).toHaveAttribute('data-arena-theme', `arena-${arenaId}`);
            await expect(page.locator('#arena-stage')).toHaveAttribute('data-arena-theme', `arena-${arenaId}`);

            // Ziel antippen trifft weiterhin (über Gegner-Zeile)
            const torsoRow = page.locator('#opponent-robot-parts .arena-part-row[data-slot="Rumpf"]');
            await torsoRow.click();
            await expect(torsoRow).toHaveAttribute('data-targeted', 'true');

            // Kein Scrollen und keine Überlappung bei 390x844
            const layout = await page.evaluate(() => {
                const overflowY = document.documentElement.scrollHeight - window.innerHeight;
                const overflowX = document.documentElement.scrollWidth - window.innerWidth;
                const stage = document.getElementById('arena-stage-wrap').getBoundingClientRect();
                const player = document.getElementById('arena-player').getBoundingClientRect();
                const controls = document.getElementById('arena-controls').getBoundingClientRect();
                const stageOverlapsPlayer = stage.bottom > player.top + 2;
                const playerOverlapsControls = player.bottom > controls.top + 2;
                return { overflowX, overflowY, stageOverlapsPlayer, playerOverlapsControls };
            });

            expect(layout.overflowX).toBeLessThanOrEqual(2);
            expect(layout.overflowY).toBeLessThanOrEqual(2);
            expect(layout.stageOverlapsPlayer).toBe(false);
            expect(layout.playerOverlapsControls).toBe(false);
            expect(errors).toEqual([]);
        });
    }

    test('360x640: kein Scrollen und keine Überlappung mit aktivem Arena-Thema', async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 640 });
        await seedAndOpenArena(page, 4);
        await startFightAndSkipCountdown(page, 4);

        const layout = await page.evaluate(() => {
            const overflowY = document.documentElement.scrollHeight - window.innerHeight;
            const overflowX = document.documentElement.scrollWidth - window.innerWidth;
            const stage = document.getElementById('arena-stage-wrap').getBoundingClientRect();
            const player = document.getElementById('arena-player').getBoundingClientRect();
            const controls = document.getElementById('arena-controls').getBoundingClientRect();
            return {
                overflowX,
                overflowY,
                stageOverlapsPlayer: stage.bottom > player.top + 2,
                playerOverlapsControls: player.bottom > controls.top + 2,
            };
        });

        expect(layout.overflowX).toBeLessThanOrEqual(2);
        expect(layout.overflowY).toBeLessThanOrEqual(2);
        expect(layout.stageOverlapsPlayer).toBe(false);
        expect(layout.playerOverlapsControls).toBe(false);
    });

    test('10 Kämpfe mit Themenwechsel: kein Speicherwachstum in renderer.info und sauberes Aufräumen beim Verlassen', async ({ page }) => {
        const errors = [];
        page.on('pageerror', (err) => errors.push(err.message));

        await page.setViewportSize({ width: 1280, height: 800 });
        await seedAndOpenArena(page, 1);
        await startFightAndSkipCountdown(page, 1);

        const result = await page.evaluate(async () => {
            const { gameState } = await import('/js/state/gameState.js');
            const { createBattle } = await import('/js/services/battleSim.js');
            const { renderArena, getArenaScene, unmountArena } = await import('/js/ui/renderArena.js');

            const statsLog = [];
            const order = [1, 2, 3, 4, 5, 1, 2, 3, 4, 5];

            for (const arenaId of order) {
                const sim = createBattle({
                    robotA: gameState.player.robot,
                    robotB: gameState.opponent,
                    seed: 100 + arenaId,
                });
                gameState.battleState.sim = sim;
                gameState.battleState.meta = { arenaId, isBoss: false };
                renderArena(gameState.battleState, gameState.player.robot, gameState.opponent);

                // Warten bis WebGL oder 2D bereit ist
                for (let i = 0; i < 40; i++) {
                    const mode = getArenaScene()?.getMode();
                    if (mode === 'webgl' || mode === '2d') break;
                    await new Promise((r) => setTimeout(r, 25));
                }

                const stats = getArenaScene()?.getRenderStats();
                statsLog.push({
                    arenaId,
                    bodyTheme: document.body.dataset.arenaTheme,
                    stageTheme: document.getElementById('arena-stage')?.dataset.arenaTheme,
                    ...stats,
                });
            }

            // Online-Kampf (kein meta.arenaId) -> neutral
            const onlineSim = createBattle({
                robotA: gameState.player.robot,
                robotB: gameState.opponent,
                seed: 999,
            });
            renderArena({ sim: onlineSim }, gameState.player.robot, gameState.opponent);
            for (let i = 0; i < 40; i++) {
                const mode = getArenaScene()?.getMode();
                if (mode === 'webgl' || mode === '2d') break;
                await new Promise((r) => setTimeout(r, 25));
            }
            const neutralStats = {
                bodyTheme: document.body.dataset.arenaTheme,
                stageTheme: document.getElementById('arena-stage')?.dataset.arenaTheme,
                ...getArenaScene()?.getRenderStats(),
            };

            // Beim Verlassen der Arena werden Thema & CSS-Variablen entfernt
            unmountArena();
            const afterUnmount = {
                bodyTheme: document.body.dataset.arenaTheme ?? null,
                pageBgVar: document.body.style.getPropertyValue('--arena-page-bg'),
            };

            return { statsLog, neutralStats, afterUnmount };
        });

        // Jede Arena hatte ihr eigenes Thema
        for (const entry of result.statsLog) {
            expect(entry.bodyTheme).toBe(`arena-${entry.arenaId}`);
            expect(entry.stageTheme).toBe(`arena-${entry.arenaId}`);
        }

        // Runde 2 (Einträge 5..9) darf nicht mehr Geometrien/Texturen haben als Runde 1 (Einträge 0..4)
        for (let i = 0; i < 5; i++) {
            expect(result.statsLog[i + 5].geometries).toBeLessThanOrEqual(result.statsLog[i].geometries);
            expect(result.statsLog[i + 5].textures).toBeLessThanOrEqual(result.statsLog[i].textures);
            if (result.neutralStats.mode === 'webgl') {
                expect(result.statsLog[i].calls - result.neutralStats.calls).toBeLessThanOrEqual(30);
            }
        }

        // Online-Kampf bleibt neutral
        expect(result.neutralStats.bodyTheme).toBe('neutral');
        expect(result.neutralStats.stageTheme).toBe('neutral');

        // Außerhalb der Arena keine Reste
        expect(result.afterUnmount.bodyTheme).toBeNull();
        expect(result.afterUnmount.pageBgVar).toBe('');
        expect(errors).toEqual([]);
    });

    test('Ohne WebGL (2D-Rückfall): Farben greifen ohne Fehler', async ({ page }) => {
        const errors = [];
        page.on('pageerror', (err) => errors.push(err.message));

        await page.addInitScript(() => {
            const origGetContext = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function (type, ...args) {
                if (type === 'webgl' || type === 'webgl2') return null;
                return origGetContext.call(this, type, ...args);
            };
        });

        await page.setViewportSize({ width: 390, height: 844 });
        await seedAndOpenArena(page, 3);
        await startFightAndSkipCountdown(page, 3);

        await expect(page.locator('#arena-stage')).toHaveAttribute('data-render-mode', '2d');
        await expect(page.locator('#arena-stage')).toHaveAttribute('data-arena-theme', 'arena-3');
        await expect(page.locator('.arena-2d-stage')).toBeVisible();
        expect(errors).toEqual([]);
    });
});
