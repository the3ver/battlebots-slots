import { test, expect } from '@playwright/test';
import { CURRENT_VERSION } from '../js/config/version.js';
import { ALL_PARTS } from '../js/data/parts.js';

function equippedSave() {
    const pick = (id) => {
        const base = ALL_PARTS.find((p) => p.id === id);
        return { ...JSON.parse(JSON.stringify(base)), instanceId: `i-${id}`, currentHP: base.stats.hp };
    };
    return {
        credits: 500,
        inventory: [],
        tools: [],
        robot: { 'L-Arm': pick('wpn007'), 'R-Arm': pick('wpn005'), Rumpf: pick('arm004'), Beine: pick('leg004'), Energie: pick('pwr004') },
    };
}

// startBattle() würfelt den Gegner beim Bestätigen. Danach einen neuen Kampf mit festen Teilen aufbauen.
async function setOpponent(page, ids) {
    await page.evaluate(async (ids) => {
        const { gameState } = await import('/js/state/gameState.js');
        const { ALL_PARTS } = await import('/js/data/parts.js');
        const { createBattle } = await import('/js/services/battleSim.js');
        const { renderArena } = await import('/js/ui/renderArena.js');
        gameState.opponent = Object.fromEntries(Object.entries(ids).map(([slot, id]) => {
            const base = ALL_PARTS.find((part) => part.id === id);
            return [slot, { ...base, instanceId: `o-${slot}`, currentHP: base.stats.hp }];
        }));
        gameState.battleState.sim = createBattle({ robotA: gameState.player.robot, robotB: gameState.opponent, seed: 1 });
        renderArena(gameState.battleState, gameState.player.robot, gameState.opponent);
    }, ids);
}

async function openArena(page, { opponent } = {}) {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/');
    await page.evaluate(({ version, save }) => {
        localStorage.clear();
        localStorage.setItem('roboArena_lastSeenVersion', version);
        localStorage.setItem('roboArenaSave_v1', JSON.stringify(save));
    }, { version: CURRENT_VERSION, save: equippedSave() });
    await page.reload();
    await page.click('#nav-arena');
    await page.click('[data-dialog-action="confirm"]');
    if (opponent) await setOpponent(page, opponent);
    for (const stepMs of [1000, 1000, 1000, 750, 350]) await page.clock.fastForward(stepMs);
    await expect(page.locator('#arena-countdown-overlay')).toBeHidden();
}

// Rechtester Punkt der sichtbaren Gegner-Geometrie (rechts davon ist freie Fläche).
function enemyRightEdge(page) {
    return page.evaluate(async () => {
        const { getArenaScene } = await import('/js/ui/renderArena.js');
        const rect = document.getElementById('arena-stage').getBoundingClientRect();
        let edge = null;
        for (let y = rect.top; y < rect.bottom; y += 3) {
            for (let x = rect.right - 1; x > rect.left + rect.width / 2; x -= 2) {
                const hit = getArenaScene().pickPartAtClientPoint(x, y, { tolerance: 0 });
                if (hit?.side !== 'b') continue;
                if (!edge || x > edge.x) edge = { x, y, slot: hit.slot };
                break;
            }
        }
        return edge;
    });
}

test.describe('Antippen in der Arena-Szene (390x844, Touch)', () => {
    // reducedMotion: die Bots stehen still, der Abstand zum Teil ist damit fest.
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });

    test('beim Eintritt in die Arena springt die Bühne nicht nachträglich', async ({ page }) => {
        // CSS-Übergänge fast anhalten: Was beim Eintritt animiert ist, läuft dann beim Messen noch.
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Animation.enable');
        await cdp.send('Animation.setPlaybackRate', { playbackRate: 0.01 });
        await openArena(page);
        const stage = () => page.evaluate(() => {
            const { top, height } = document.getElementById('arena-stage').getBoundingClientRect();
            return { top, height };
        });
        const atOverlayHidden = await stage();
        await page.evaluate(() => {
            for (const a of document.getAnimations()) if (a instanceof CSSTransition) a.finish();
        });
        expect(await stage()).toEqual(atOverlayHidden);
    });

    test('ein Fingertipp 14 px neben einem Gegner-Teil wählt es, 45 px daneben nicht', async ({ page }) => {
        await openArena(page);
        const edge = await enemyRightEdge(page);
        expect(edge).not.toBeNull();
        const row = page.locator(`#opponent-robot-parts .arena-part-row[data-slot="${edge.slot}"]`);
        const targeted = page.locator('#opponent-robot-parts .arena-part-row[data-targeted="true"]');

        await page.touchscreen.tap(edge.x + 45, edge.y);
        await expect(targeted).toHaveCount(0);

        await page.touchscreen.tap(edge.x + 14, edge.y);
        await expect(row).toHaveAttribute('data-targeted', 'true');
    });

    test('ein Tipp kostet höchstens 60 Raycasts, auch ins Leere', async ({ page }) => {
        await openArena(page);
        const edge = await enemyRightEdge(page);
        await page.evaluate(async () => {
            const THREE = await import('/js/vendor/three.module.min.js');
            const orig = THREE.Raycaster.prototype.intersectObjects;
            window.__raycasts = 0;
            THREE.Raycaster.prototype.intersectObjects = function (...args) {
                window.__raycasts += 1;
                return orig.apply(this, args);
            };
        });
        const stage = await page.locator('#arena-stage').boundingBox();
        // ins Leere, weit daneben, knapp daneben
        const points = [[stage.x + stage.width / 2, stage.y + stage.height - 6], [edge.x + 45, edge.y], [edge.x + 14, edge.y]];
        for (const [x, y] of points) {
            await page.evaluate(() => { window.__raycasts = 0; });
            await page.touchscreen.tap(x, y);
            const raycasts = await page.evaluate(() => window.__raycasts);
            expect(raycasts).toBeGreaterThan(0);
            expect(raycasts).toBeLessThanOrEqual(60);
        }
    });

    test('ein Wrack verdeckt kein Ziel: Tipp darauf wählt das nächste intakte Teil', async ({ page }) => {
        await openArena(page);
        // Punkt auf einem Gegner-Teil (nicht Rumpf), neben dem in höchstens 12 px ein anderes Teil liegt
        const spot = await page.evaluate(async () => {
            const { getArenaScene } = await import('/js/ui/renderArena.js');
            const scene = getArenaScene();
            const rect = document.getElementById('arena-stage').getBoundingClientRect();
            const at = (x, y) => scene.pickPartAtClientPoint(x, y, { tolerance: 0 });
            for (let y = rect.top; y < rect.bottom; y += 3) {
                for (let x = rect.left + rect.width / 2; x < rect.right; x += 3) {
                    const hit = at(x, y);
                    if (hit?.side !== 'b' || hit.slot === 'Rumpf') continue;
                    for (const [dx, dy] of [[12, 0], [-12, 0], [0, 12], [0, -12]]) {
                        const other = at(x + dx, y + dy);
                        if (other?.side === 'b' && other.slot !== hit.slot) return { x, y, slot: hit.slot };
                    }
                }
            }
            return null;
        });
        expect(spot).not.toBeNull();

        await page.evaluate(async (slot) => {
            const { gameState } = await import('/js/state/gameState.js');
            gameState.battleState.sim.sides.b.parts[slot].currentHP = 0;
        }, spot.slot);
        await page.clock.runFor(500);
        await expect(page.locator(`#opponent-robot-parts .arena-part-row[data-slot="${spot.slot}"]`)).toHaveClass(/is-destroyed/);

        await page.touchscreen.tap(spot.x, spot.y);
        const targeted = page.locator('#opponent-robot-parts .arena-part-row[data-targeted="true"]');
        await expect(targeted).toHaveCount(1);
        await expect(targeted).not.toHaveAttribute('data-slot', spot.slot);
    });

    test('neben einem Wrack wählt jeder Tipp ein intaktes Teil in Reichweite', async ({ page }) => {
        const opponent = { 'L-Arm': 'wpn005', 'R-Arm': 'wpn006', Rumpf: 'arm004', Beine: 'leg005', Energie: 'pwr003' };
        await openArena(page, { opponent });
        const mounted = await page.evaluate(async () => {
            const { gameState } = await import('/js/state/gameState.js');
            return Object.fromEntries(Object.entries(gameState.battleState.sim.sides.b.parts).map(([slot, part]) => [slot, part?.id]));
        });
        expect(mounted).toEqual(opponent);
        await page.evaluate(async () => {
            const { gameState } = await import('/js/state/gameState.js');
            gameState.battleState.sim.sides.b.parts['R-Arm'].currentHP = 0;
        });
        await page.clock.runFor(500);
        await expect(page.locator('#opponent-robot-parts .arena-part-row[data-slot="R-Arm"]')).toHaveClass(/is-destroyed/);
        // Kampf anhalten und Effekte auslaufen lassen: Das Raster braucht für jeden Lauf dieselbe Geometrie.
        await page.evaluate(async () => {
            const { gameState } = await import('/js/state/gameState.js');
            gameState.battleState.active = false;
        });
        await page.clock.runFor(2000);

        const result = await page.evaluate(async () => {
            const { getArenaScene } = await import('/js/ui/renderArena.js');
            const scene = getArenaScene();
            const rect = document.getElementById('arena-stage').getBoundingClientRect();
            const at = (x, y, options) => scene.pickPartAtClientPoint(x, y, options);
            const intact = (hit) => hit?.side === 'b' && hit.slot !== 'R-Arm';
            const wreck = [];
            const visible = [];
            for (let y = rect.top; y < rect.bottom; y += 2) {
                for (let x = rect.left + rect.width / 2; x < rect.right; x += 1) {
                    const hit = at(x, y, { tolerance: 0 });
                    if (intact(hit)) visible.push({ x, y });
                    else if (hit?.side === 'b' && x % 2 < 1) wreck.push({ x, y });
                }
            }
            const near = wreck.filter((w) => visible.some((v) => Math.hypot(v.x - w.x, v.y - w.y) <= 20));

            const THREE = await import('/js/vendor/three.module.min.js');
            const orig = THREE.Raycaster.prototype.intersectObjects;
            let raycasts = 0;
            THREE.Raycaster.prototype.intersectObjects = function (...args) {
                raycasts += 1;
                return orig.apply(this, args);
            };
            const missed = [];
            let maxRaycasts = 0;
            for (const w of near) {
                raycasts = 0;
                if (!intact(at(w.x, w.y))) missed.push(w);
                maxRaycasts = Math.max(maxRaycasts, raycasts);
            }
            THREE.Raycaster.prototype.intersectObjects = orig;
            return { tapped: near.length, missed, maxRaycasts };
        });
        expect(result.tapped).toBeGreaterThan(50);
        expect(result.missed).toEqual([]);
        // Wrack und Linien sind nicht im Raycast: ein direkter Schuss, dann trifft fast der erste Kandidat.
        expect(result.maxRaycasts).toBeLessThanOrEqual(5);
    });

    for (const kind of ['kein Kontext', 'Renderer-Aufbau scheitert']) {
        test(`${kind}: 2D-Arena, nur webgl2 angefragt, kein offener Kontext`, async ({ page }) => {
            const warnings = [];
            page.on('console', (msg) => { if (msg.type() === 'warning') warnings.push(msg.text()); });
            const errors = [];
            page.on('pageerror', (err) => errors.push(err.message));
            await page.addInitScript((kind) => {
                window.__arenaGl = { webgl1: 0, broken: [] };
                const orig = HTMLCanvasElement.prototype.getContext;
                HTMLCanvasElement.prototype.getContext = function (type, ...args) {
                    const arena = this.classList.contains('arena-3d-canvas');
                    if (arena && type === 'webgl') window.__arenaGl.webgl1 += 1;
                    if (!arena || type !== 'webgl2') return orig.call(this, type, ...args);
                    if (kind === 'kein Kontext') return null;
                    const gl = orig.call(this, type, ...args);
                    gl.getShaderPrecisionFormat = () => null;
                    window.__arenaGl.broken.push(gl);
                    return gl;
                };
            }, kind);
            await openArena(page);

            await expect.poll(() => page.evaluate(async () => {
                const { getArenaScene } = await import('/js/ui/renderArena.js');
                return getArenaScene().getMode();
            })).toBe('2d');
            const state = await page.evaluate(async () => {
                return {
                    webgl1: window.__arenaGl.webgl1,
                    open: window.__arenaGl.broken.filter((gl) => !gl.isContextLost()).length,
                };
            });
            expect(state).toEqual({ webgl1: 0, open: 0 });
            if (kind === 'Renderer-Aufbau scheitert') {
                expect(warnings.join('\n')).toContain('3D-Arena');
            }
            expect(errors).toEqual([]);
        });
    }
});
