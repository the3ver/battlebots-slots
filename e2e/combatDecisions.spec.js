import { test, expect } from '@playwright/test';
import { CURRENT_VERSION } from '../js/config/version.js';
import { ALL_PARTS } from '../js/data/parts.js';

function makeEquippedSave() {
    const pick = (id, instanceId) => {
        const base = ALL_PARTS.find((p) => p.id === id);
        return {
            ...JSON.parse(JSON.stringify(base)),
            instanceId,
            currentHP: base.stats.hp,
        };
    };
    return {
        credits: 500,
        inventory: [pick('wpn002', 'inv-schlag')],
        tools: [],
        robot: {
            'L-Arm': pick('wpn007', 'p-larm'), // Hydraulik-Presse (Schlag -> stark gg. Rumpf)
            'R-Arm': pick('wpn005', 'p-rarm'), // Laser-Pistole (Energie -> stark gg. Arme)
            'Rumpf': pick('arm004', 'p-rumpf'), // Stahlpanzer
            'Beine': pick('leg004', 'p-beine'), // Hydraulik-Beine
            'Energie': pick('pwr004', 'p-energie'), // Fusionskern
        },
    };
}

async function advanceCountdown(page) {
    for (const stepMs of [1000, 1000, 1000, 750, 350]) {
        await page.clock.fastForward(stepMs);
    }
    await expect(page.locator('#arena-countdown-overlay')).toBeHidden();
}

async function openEquippedArena(page) {
    await page.goto('/');
    const saveData = makeEquippedSave();
    await page.evaluate(({ version, save }) => {
        localStorage.clear();
        localStorage.setItem('roboArena_lastSeenVersion', version);
        localStorage.setItem('roboArenaSave_v1', JSON.stringify(save));
    }, { version: CURRENT_VERSION, save: saveData });

    await page.reload();
    await expect(page.locator('#workshop-view')).toHaveClass(/active-view/);
    await page.click('#nav-arena');
    await page.click('#ladder-start-battle-btn');
    await expect(page.locator('#arena-view')).toHaveClass(/active-view/);
}

test.describe('Kampfentscheidungen (Aufgabe 6) – Touch 390x844', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('Ziel in HP-Liste und Szene antippen, Treffer nur dort, Kampf endet bei zerstörtem Rumpf ohne Scrollen', async ({ page }) => {
        // Ohne Wippen und Ausfallschritte: Sonst schiebt sich zwischen Messen und Tippen ein anderes Teil unter den Finger.
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
        await openEquippedArena(page);
        await advanceCountdown(page);

        // Kein Scrollen bei 390x844 und Waffennamen auf den Knöpfen vollständig sichtbar (inkl. "Hydraulik-Presse")
        const layoutCheck = await page.evaluate(() => {
            const weaponBtnNames = [...document.querySelectorAll('.arena-weapon-btn .arena-btn-name')].map((el) => ({
                text: el.textContent.trim(),
                scrollWidth: el.scrollWidth,
                clientWidth: el.clientWidth,
                scrollHeight: el.scrollHeight,
                clientHeight: el.clientHeight,
                truncated: el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1,
            }));
            return {
                overflow: document.documentElement.scrollHeight - window.innerHeight,
                weaponBtnNames,
            };
        });
        expect(layoutCheck.overflow).toBeLessThanOrEqual(2);
        expect(layoutCheck.weaponBtnNames.map((w) => w.text)).toContain('Hydraulik-Presse');
        for (const w of layoutCheck.weaponBtnNames) {
            expect(w.truncated, `Waffenknopf abgeschnitten: ${w.text} (${w.scrollWidth}x${w.scrollHeight} > ${w.clientWidth}x${w.clientHeight})`).toBe(false);
        }

        // 1. Ziel in der Gegner-HP-Liste per Touch antippen (Rumpf) -> markiert + stark sichtbar
        const enemyTorsoRow = page.locator('#opponent-robot-parts .arena-part-row[data-slot="Rumpf"]');
        await enemyTorsoRow.tap();
        await expect(enemyTorsoRow).toHaveAttribute('data-targeted', 'true');
        await expect(enemyTorsoRow).toHaveAttribute('data-strong', 'true');
        await expect(page.locator('.arena-target-pill')).toContainText('Ziel: Rumpf');
        await expect(page.locator('.arena-target-pill')).toContainText('stark');
        await expect(page.locator('button[data-action="player-attack"][data-slot="L-Arm"]')).toHaveAttribute('data-strong-target', 'true');

        // Nochmal tippen hebt Ziel auf
        await enemyTorsoRow.tap();
        await expect(enemyTorsoRow).toHaveAttribute('data-targeted', 'false');
        await expect(page.locator('.arena-target-pill')).toBeHidden();

        // 2. Ziel in der Szene antippen (3D-Raycasting oder 2D-Teil)
        // Uhr anhalten: die Modelle dürfen sich zwischen Messen und Antippen nicht bewegen
        await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
        const sceneTapPoint = await page.evaluate(async () => {
            const { getArenaScene } = await import('/js/ui/renderArena.js');
            const stage = document.getElementById('arena-stage');
            const rect = stage.getBoundingClientRect();
            const scene = getArenaScene();
            // Gegner-Teil nach exakter Geometrie (ohne Fingertoleranz), davon den Punkt nahe am Schwerpunkt:
            // Randpunkte verliert das Wippen der Bots zwischen Messen und Tippen.
            const hitsBySlot = new Map();
            for (let x = rect.left + rect.width * 0.55; x <= rect.left + rect.width * 0.92; x += 4) {
                for (let y = rect.top + rect.height * 0.2; y <= rect.top + rect.height * 0.85; y += 4) {
                    const hit = scene.pickPartAtClientPoint(x, y, { tolerance: 0 });
                    if (hit && hit.side === 'b' && hit.slot) {
                        if (!hitsBySlot.has(hit.slot)) hitsBySlot.set(hit.slot, []);
                        hitsBySlot.get(hit.slot).push({ x, y });
                    }
                }
            }
            // Größtes Teil zuerst
            const [slot, pts] = [...hitsBySlot.entries()].sort((a, b) => b[1].length - a[1].length)[0] ?? [];
            if (!slot) return null;
            const cx = pts.reduce((sum, p) => sum + p.x, 0) / pts.length;
            const cy = pts.reduce((sum, p) => sum + p.y, 0) / pts.length;
            const inner = pts.reduce((best, p) => (Math.hypot(p.x - cx, p.y - cy) < Math.hypot(best.x - cx, best.y - cy) ? p : best));
            return { ...inner, slot };
        });

        expect(sceneTapPoint, 'Gegner-Teil in der Arena-Szene sollte antippbar sein').not.toBeNull();
        await page.touchscreen.tap(sceneTapPoint.x, sceneTapPoint.y);
        await expect(page.locator(`#opponent-robot-parts .arena-part-row[data-slot="${sceneTapPoint.slot}"]`)).toHaveAttribute('data-targeted', 'true');
        await page.clock.resume();

        // 3. Rumpf als Ziel wählen, Gegner-Ausweichen ausschalten, angreifen -> Treffer landet NUR am Rumpf
        if (sceneTapPoint.slot !== 'Rumpf') {
            await enemyTorsoRow.tap();
        }
        await expect(enemyTorsoRow).toHaveAttribute('data-targeted', 'true');

        const hpBefore = await page.evaluate(async () => {
            const { gameState } = await import('/js/state/gameState.js');
            const sim = gameState.battleState.sim;
            // Gegner-Dodge & Dash ausschalten, damit der Treffer deterministisch trifft; Gegner-Rumpf auf 25 HP setzen
            if (sim.sides.b.parts['Beine']) {
                sim.sides.b.parts['Beine'].stats.dodge = 0;
                sim.sides.b.parts['Beine'].currentHP = 100;
            }
            sim.sides.b.dashUntilMs = 0;
            sim.sides.b.lastDashMs = sim.timeMs;
            sim.sides.b.parts['Rumpf'].currentHP = 25;
            if (sim.sides.b.parts['L-Arm']) sim.sides.b.parts['L-Arm'].currentHP = 50;
            return Object.fromEntries(
                Object.entries(sim.sides.b.parts).map(([k, v]) => [k, v ? v.currentHP : null])
            );
        });

        const lArmBtn = page.locator('button[data-action="player-attack"][data-slot="L-Arm"]');
        await lArmBtn.tap();
        await page.clock.fastForward(100);

        // Rumpf ist auf 0 -> Kampf endet sofort trotz intakter Gegner-Waffe!
        const hpAfter = await page.evaluate(async () => {
            const { gameState } = await import('/js/state/gameState.js');
            const sim = gameState.battleState.sim;
            return {
                ended: sim.ended,
                result: sim.result,
                parts: Object.fromEntries(
                    Object.entries(sim.sides.b.parts).map(([k, v]) => [k, v ? v.currentHP : null])
                ),
            };
        });

        expect(hpAfter.parts['Rumpf']).toBe(0);
        // Andere Teile wurden nicht getroffen
        expect(hpAfter.parts['L-Arm']).toBe(hpBefore['L-Arm']);
        expect(hpAfter.ended).toBe(true);
        expect(hpAfter.result).toEqual({ winner: 'a', reason: 'torso' });

        await expect(page.locator('#battle-result-modal')).toBeVisible();
        await expect(page.locator('#battle-result-title')).toContainText('Rumpf zerstört');
        await expect(page.locator('#battle-result-base')).toContainText('Gegner-Rumpf zerstört');
    });

    test('Markt und Werkstatt zeigen Kategorie-Stärke-Hinweis je Waffe', async ({ page }) => {
        await page.goto('/');
        const saveData = makeEquippedSave();
        await page.evaluate(({ version, save }) => {
            localStorage.clear();
            localStorage.setItem('roboArena_lastSeenVersion', version);
            localStorage.setItem('roboArenaSave_v1', JSON.stringify(save));
        }, { version: CURRENT_VERSION, save: saveData });

        await page.reload();
        await expect(page.locator('#workshop-view')).toHaveClass(/active-view/);
        await expect(page.locator('#robot-slots-visual [data-weapon-strength]').first()).toBeVisible();
        await expect(page.locator('#inventory-items [data-weapon-strength]').first()).toContainText('Schlag');

        await page.click('#nav-market');
        await expect(page.locator('#market-view')).toHaveClass(/active-view/);
        const marketWeaponBadge = page.locator('#market-items [data-weapon-strength]').first();
        if (await marketWeaponBadge.count() > 0) {
            await expect(marketWeaponBadge).toBeVisible();
        }
    });
});
