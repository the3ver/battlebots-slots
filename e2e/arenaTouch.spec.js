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

async function openArena(page) {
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
