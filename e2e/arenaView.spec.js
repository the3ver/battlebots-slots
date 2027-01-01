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
        inventory: [],
        tools: [],
        robot: {
            'L-Arm': pick('wpn005', 'p-larm'), // Laser-Pistole
            'R-Arm': pick('wpn001', 'p-rarm'), // Rostiger Bohrer
            'Rumpf': pick('arm002', 'p-rumpf'), // Titan-Brustpanzer
            'Beine': pick('leg002', 'p-beine'), // Hydr. Spinnenbeine
            'Energie': pick('pwr002', 'p-energie'), // Plasma-Zelle
        },
    };
}

function instrumentWebGLTracking(page) {
    return page.addInitScript(() => {
        window.__webglStats = { created: 0, lost: 0, active: 0, maxActive: 0 };
        const origGetContext = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
            const ctx = origGetContext.call(this, type, ...args);
            if (ctx && typeof type === 'string' && type.toLowerCase().includes('webgl')) {
                window.__webglStats.created += 1;
                window.__webglStats.active += 1;
                window.__webglStats.maxActive = Math.max(
                    window.__webglStats.maxActive,
                    window.__webglStats.active
                );
                const origGetExt = ctx.getExtension.bind(ctx);
                let countedLoss = false;
                ctx.getExtension = (name) => {
                    const ext = origGetExt(name);
                    if (name === 'WEBGL_lose_context' && ext && typeof ext.loseContext === 'function') {
                        const origLose = ext.loseContext.bind(ext);
                        return {
                            ...ext,
                            loseContext() {
                                if (!countedLoss) {
                                    countedLoss = true;
                                    window.__webglStats.lost += 1;
                                    window.__webglStats.active = Math.max(0, window.__webglStats.active - 1);
                                }
                                return origLose();
                            },
                        };
                    }
                    return ext;
                };
            }
            return ctx;
        };
    });
}

async function advanceCountdown(page) {
    // runCountdown (ui/arenaCombat.js) uses chained timeouts: 1000, 1000, 1000, 700, 300 ms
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

test.describe('Neue 3D/2D Arena-Ansicht (Aufgabe 5)', () => {
    test('390x844: beide Bots, alle HP und alle Knöpfe ohne Scrollen sichtbar, Tippflächen >= 44 px', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
        await openEquippedArena(page);
        await advanceCountdown(page);
        await expect(page.locator('#arena-stage[data-render-mode="webgl"]')).toBeVisible();

        const metrics = await page.evaluate(() => {
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const scrollOverflow = document.documentElement.scrollHeight - vh;

            const checkInView = (selector) => {
                const el = document.querySelector(selector);
                if (!el) return { selector, missing: true };
                const r = el.getBoundingClientRect();
                return {
                    selector,
                    top: Math.round(r.top),
                    bottom: Math.round(r.bottom),
                    left: Math.round(r.left),
                    right: Math.round(r.right),
                    width: Math.round(r.width),
                    height: Math.round(r.height),
                    inViewport: r.top >= -1 && r.left >= -1 && r.right <= vw + 1 && r.bottom <= vh + 1,
                };
            };

            const buttons = [...document.querySelectorAll('#arena-controls button, #arena-surrender-btn')].map((btn) => {
                const r = btn.getBoundingClientRect();
                return {
                    text: btn.textContent.trim().slice(0, 30),
                    width: Math.round(r.width),
                    height: Math.round(r.height),
                    inViewport: r.top >= -1 && r.left >= -1 && r.right <= vw + 1 && r.bottom <= vh + 1,
                };
            });

            const partRows = [...document.querySelectorAll('#player-robot-parts .arena-part-row, #opponent-robot-parts .arena-part-row')].map((row) => {
                const r = row.getBoundingClientRect();
                return {
                    side: row.dataset.side,
                    slot: row.dataset.slot,
                    inViewport: r.top >= -1 && r.bottom <= vh + 1,
                };
            });

            return {
                vw,
                vh,
                scrollOverflow,
                stage: checkInView('#arena-stage'),
                playerPanel: checkInView('#arena-player'),
                opponentPanel: checkInView('#arena-opponent'),
                controls: checkInView('#arena-controls'),
                buttons,
                partRows,
                playerEnergyText: document.getElementById('player-energy-text')?.textContent,
                opponentEnergyText: document.getElementById('opponent-energy-text')?.textContent,
            };
        });

        expect(metrics.scrollOverflow).toBeLessThanOrEqual(2);
        expect(metrics.stage.inViewport).toBe(true);
        expect(metrics.stage.height).toBeGreaterThanOrEqual(180);
        expect(metrics.playerPanel.inViewport).toBe(true);
        expect(metrics.opponentPanel.inViewport).toBe(true);
        expect(metrics.controls.inViewport).toBe(true);
        expect(metrics.partRows).toHaveLength(10);
        for (const row of metrics.partRows) {
            expect(row.inViewport).toBe(true);
            expect(row.side).toMatch(/^[ab]$/);
            expect(row.slot).toBeTruthy();
        }
        expect(metrics.buttons.length).toBeGreaterThanOrEqual(4); // 2 weapons + dash + surrender
        for (const btn of metrics.buttons) {
            expect(btn.inViewport).toBe(true);
            expect(btn.height).toBeGreaterThanOrEqual(44);
            expect(btn.width).toBeGreaterThanOrEqual(44);
        }
        expect(metrics.playerEnergyText).toMatch(/\d+\/\d+\s*E/);
        expect(metrics.opponentEnergyText).toMatch(/\d+\/\d+\s*E/);
    });

    test('1280x800: beide Bots, alle HP und alle Knöpfe ohne Scrollen sichtbar', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
        await openEquippedArena(page);
        await advanceCountdown(page);
        await expect(page.locator('#arena-stage[data-render-mode="webgl"]')).toBeVisible();

        const metrics = await page.evaluate(() => {
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const rects = ['#arena-stage', '#arena-player', '#arena-opponent', '#arena-controls', '#arena-surrender-btn'].map((sel) => {
                const r = document.querySelector(sel).getBoundingClientRect();
                return {
                    sel,
                    inViewport: r.top >= -1 && r.left >= -1 && r.right <= vw + 1 && r.bottom <= vh + 1,
                    width: Math.round(r.width),
                    height: Math.round(r.height),
                };
            });
            return {
                scrollOverflow: document.documentElement.scrollHeight - vh,
                rects,
            };
        });

        expect(metrics.scrollOverflow).toBeLessThanOrEqual(2);
        for (const r of metrics.rects) {
            expect(r.inViewport).toBe(true);
        }
    });

    test('Kampf bis zum Ende spielbar, gesperrte Knöpfe zeigen Sperrgrund', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
        await openEquippedArena(page);
        await advanceCountdown(page);

        // Angriff auslösen -> Knopf geht auf Cooldown und zeigt "Lädt"
        const lArmBtn = page.locator('button[data-action="player-attack"][data-slot="L-Arm"]');
        await lArmBtn.click();
        await page.clock.fastForward(100);
        await expect(lArmBtn).toBeDisabled();
        await expect(lArmBtn).toHaveAttribute('data-disabled-reason', 'cooldown');
        await expect(lArmBtn.locator('.arena-btn-status')).toContainText('Lädt');

        // Dash auslösen -> geht auf Cooldown
        const dashBtn = page.locator('button[data-action="player-dash"]');
        await dashBtn.click();
        await page.clock.fastForward(100);
        await expect(dashBtn).toBeDisabled();
        await expect(dashBtn).toHaveAttribute('data-disabled-reason', 'cooldown');

        // Ziel auf gegnerischen Rumpf setzen und bis zum Kampfende weiterspielen (250ms Schritte = MAX_FRAME_DELTA_MS)
        await page.locator('#opponent-robot-parts .arena-part-row[data-slot="Rumpf"]').click();
        const resultModal = page.locator('#battle-result-modal');
        for (let stepIdx = 0; stepIdx < 480; stepIdx++) {
            if (await resultModal.isVisible()) break;
            await page.evaluate(() => {
                const btn = document.querySelector('button[data-action="player-attack"]:not([disabled])');
                if (btn) btn.click();
            });
            await page.clock.fastForward(250);
        }

        await expect(resultModal).toBeVisible();
    });

    test('ohne WebGL: 2D-Darstellung aktiv und Kampf voll spielbar', async ({ page }) => {
        await page.addInitScript(() => {
            const origGetContext = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function (type, ...args) {
                if (typeof type === 'string' && type.toLowerCase().includes('webgl')) {
                    return null;
                }
                return origGetContext.call(this, type, ...args);
            };
        });

        await page.setViewportSize({ width: 390, height: 844 });
        await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
        await openEquippedArena(page);
        await advanceCountdown(page);

        await expect(page.locator('#arena-stage[data-render-mode="2d"]')).toBeVisible();
        await expect(page.locator('.arena-2d-bot')).toHaveCount(2);
        await expect(page.locator('.arena-2d-part')).toHaveCount(10);

        const attackBtn = page.locator('button[data-action="player-attack"]').first();
        await attackBtn.click();
        await page.clock.fastForward(100);
        await expect(attackBtn).toBeDisabled();

        // Aufgeben funktioniert ebenfalls (2-Tipp-Bestätigung mit >= 400ms Abstand)
        await page.click('#arena-surrender-btn');
        await page.clock.fastForward(450);
        await page.click('#arena-surrender-btn');
        await expect(page.locator('#battle-result-modal')).toBeVisible();
    });

    test('nach 10 Kämpfen höchstens 1 WebGL-Kontext und beim Verlassen sauber abgebaut', async ({ page }) => {
        const errors = [];
        page.on('pageerror', (err) => errors.push(err.message));

        await instrumentWebGLTracking(page);
        await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
        await openEquippedArena(page);

        for (let i = 0; i < 10; i++) {
            await advanceCountdown(page);
            await expect(page.locator('#arena-stage[data-render-mode="webgl"]')).toBeVisible();

            const during = await page.evaluate(() => ({
                active: window.__webglStats.active,
                maxActive: window.__webglStats.maxActive,
                arenaCanvases: document.querySelectorAll('.arena-3d-canvas').length,
            }));
            expect(during.active).toBeLessThanOrEqual(1);
            expect(during.arenaCanvases).toBe(1);

            await page.click('#arena-surrender-btn');
            await page.clock.fastForward(450);
            await page.click('#arena-surrender-btn');
            await expect(page.locator('#battle-result-modal')).toBeVisible();
            await page.click('#battle-result-close-btn');
            await expect(page.locator('#workshop-view')).toHaveClass(/active-view/);

            if (i < 9) {
                await page.click('#nav-arena');
                await page.click('#ladder-start-battle-btn');
                await expect(page.locator('#arena-view')).toHaveClass(/active-view/);
            }
        }

        const after = await page.evaluate(() => ({
            webgl: window.__webglStats,
            arenaCanvases: document.querySelectorAll('.arena-3d-canvas').length,
        }));

        expect(after.arenaCanvases).toBe(0);
        expect(after.webgl.active).toBeLessThanOrEqual(1);
        expect(after.webgl.maxActive).toBeLessThanOrEqual(1);
        expect(errors).toEqual([]);
    });

    test('prefers-reduced-motion: Treffer erkennbar ohne Bot-Bewegung', async ({ page }) => {
        const errors = [];
        page.on('pageerror', (err) => errors.push(err.message));

        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
        await openEquippedArena(page);
        await advanceCountdown(page);

        await expect(page.locator('#arena-stage[data-render-mode="webgl"]')).toBeVisible();
        await page.locator('button[data-action="player-attack"]').first().click();
        await page.clock.fastForward(100);

        await expect(page.locator('.arena-callout.is-reduced').first()).toBeVisible();
        expect(errors).toEqual([]);
    });

    test('Bug 1 (XSS): Teilenamen im 2D-Rückfall werden nie als HTML eingefügt', async ({ page }) => {
        const xssName = 'Evil"><img src=x onerror="window.__xssFired=true">';
        await page.addInitScript(() => {
            const origGetContext = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function (type, ...args) {
                if (typeof type === 'string' && type.toLowerCase().includes('webgl')) {
                    return null;
                }
                return origGetContext.call(this, type, ...args);
            };
        });

        await page.setViewportSize({ width: 390, height: 844 });
        await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
        await page.goto('/');
        const saveData = makeEquippedSave();
        // Unbekannte ID: Nur dann kommt der Name aus dem Spielstand statt aus dem Katalog
        saveData.robot['L-Arm'].id = 'e2e-xss';
        saveData.robot['L-Arm'].name = xssName;
        await page.evaluate(({ version, save }) => {
            localStorage.clear();
            localStorage.setItem('roboArena_lastSeenVersion', version);
            localStorage.setItem('roboArenaSave_v1', JSON.stringify(save));
        }, { version: CURRENT_VERSION, save: saveData });

        await page.reload();
        // Reset flag after workshop load so we strictly test Arena (renderArena + arenaScene)
        await page.evaluate(() => { window.__xssFired = false; });
        await page.click('#nav-arena');
        await page.click('#ladder-start-battle-btn');
        await advanceCountdown(page);

        await expect(page.locator('#arena-stage[data-render-mode="2d"]')).toBeVisible();
        const result = await page.evaluate(() => ({
            xssFired: Boolean(window.__xssFired),
            injectedImages: document.querySelectorAll('#arena-stage img, #arena-player img, #arena-opponent img, #arena-controls img').length,
            partTitle: document.querySelector('.arena-2d-bot--own .arena-2d-part[data-slot="L-Arm"]')?.getAttribute('title'),
        }));

        expect(result.xssFired).toBe(false);
        expect(result.injectedImages).toBe(0);
        expect(result.partTitle).toBe(xssName);
    });

    test('Bug 2: Keine .damage-popup über HP-Zeilen; gleichzeitige Callouts gestapelt mit ZERSTÖRT oben', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
        await openEquippedArena(page);
        await advanceCountdown(page);

        // Einen Angriff auslösen -> prüfe keine .damage-popup in .arena-part-row
        await page.locator('button[data-action="player-attack"]').first().click();
        await page.clock.fastForward(100);

        const popupCount = await page.locator('.arena-part-row .damage-popup').count();
        expect(popupCount).toBe(0);

        // Gleichzeitige Callouts derselben Seite (hit + part_destroyed) über getArenaScene testen
        const calloutBoxes = await page.evaluate(async () => {
            const { getArenaScene } = await import('/js/ui/renderArena.js');
            const scene = getArenaScene();
            scene.playAnimations([
                { type: 'hit', side: 'b', slot: 'R-Arm', damage: 24, reflected: false },
                { type: 'part_destroyed', side: 'b', slot: 'R-Arm' },
            ]);
            const els = [...document.querySelectorAll('.arena-callout.is-right')];
            return els.map((el) => {
                const r = el.getBoundingClientRect();
                return {
                    text: el.textContent.trim(),
                    top: r.top,
                    bottom: r.bottom,
                    left: r.left,
                    right: r.right,
                };
            });
        });

        const destroyedBox = calloutBoxes.find((b) => b.text.includes('ZERSTÖRT'));
        const damageBox = calloutBoxes.find((b) => b.text === '-24');
        expect(destroyedBox).toBeTruthy();
        expect(damageBox).toBeTruthy();
        // ZERSTÖRT hat Vorrang (steht weiter oben) und überlappt nicht mit -24
        expect(destroyedBox.bottom).toBeLessThanOrEqual(damageBox.top + 1);
    });

    test('Bug 3: webglcontextlost fällt auf 2D zurück und der Kampf läuft weiter', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
        await openEquippedArena(page);
        await advanceCountdown(page);

        await expect(page.locator('#arena-stage[data-render-mode="webgl"]')).toBeVisible();

        await page.evaluate(() => {
            const canvas = document.querySelector('.arena-3d-canvas');
            const evt = new Event('webglcontextlost', { cancelable: true });
            canvas.dispatchEvent(evt);
        });

        await expect(page.locator('#arena-stage[data-render-mode="2d"]')).toBeVisible();
        await expect(page.locator('.arena-2d-bot')).toHaveCount(2);

        // Kampf läuft weiter: Angriff ist weiter bedienbar
        const attackBtn = page.locator('button[data-action="player-attack"]').first();
        await attackBtn.click();
        await page.clock.fastForward(100);
        await expect(attackBtn).toBeDisabled();
    });

    test('Bug 4a: 390x844 zeigt auch die längsten Teilenamen aus ALL_PARTS vollständig lesbar ohne Scrollen', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
        await page.goto('/');

        // Tatsächlich längste Teilenamen je Slot aus ALL_PARTS auswählen
        const longestByType = (type, index = 0) => {
            const matches = ALL_PARTS.filter((p) => p.type === type).sort((a, b) => b.name.length - a.name.length);
            const base = matches[index] || matches[0];
            return { ...JSON.parse(JSON.stringify(base)), instanceId: `p-${type}-${index}`, currentHP: base.stats.hp };
        };
        const longestSave = {
            credits: 500,
            inventory: [],
            tools: [],
            robot: {
                'L-Arm': longestByType('Waffe', 0),
                'R-Arm': longestByType('Waffe', 1),
                'Rumpf': longestByType('Panzerung', 0),
                'Beine': longestByType('Antrieb', 0),
                'Energie': longestByType('Energie', 0),
            },
        };
        await page.evaluate(({ version, save }) => {
            localStorage.clear();
            localStorage.setItem('roboArena_lastSeenVersion', version);
            localStorage.setItem('roboArenaSave_v1', JSON.stringify(save));
        }, { version: CURRENT_VERSION, save: longestSave });

        await page.reload();
        await page.click('#nav-arena');
        await page.click('#ladder-start-battle-btn');
        await advanceCountdown(page);

        const check = await page.evaluate(() => {
            const titles = [...document.querySelectorAll('.arena-part-title')].map((el) => ({
                text: el.textContent.trim(),
                scrollWidth: el.scrollWidth,
                clientWidth: el.clientWidth,
                truncated: el.scrollWidth > el.clientWidth + 1,
            }));
            const weaponButtonNames = [...document.querySelectorAll('.arena-weapon-btn .arena-btn-name')].map((el) => ({
                text: el.textContent.trim(),
                scrollWidth: el.scrollWidth,
                clientWidth: el.clientWidth,
                scrollHeight: el.scrollHeight,
                clientHeight: el.clientHeight,
                truncated: el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1,
            }));
            return {
                scrollOverflow: document.documentElement.scrollHeight - window.innerHeight,
                titles,
                weaponButtonNames,
            };
        });

        expect(check.scrollOverflow).toBeLessThanOrEqual(2);
        expect(check.titles.length).toBeGreaterThanOrEqual(5);
        for (const t of check.titles) {
            expect(t.truncated, `Name abgeschnitten: ${t.text} (${t.scrollWidth} > ${t.clientWidth})`).toBe(false);
        }
        expect(check.weaponButtonNames).toHaveLength(2);
        for (const w of check.weaponButtonNames) {
            expect(w.truncated, `Waffenknopf-Name abgeschnitten: ${w.text} (${w.scrollWidth}x${w.scrollHeight} > ${w.clientWidth}x${w.clientHeight})`).toBe(false);
        }
    });

    test('Bug 4b: 360x640 passt Szene, HP und Waffenknöpfe ohne Scrollen', async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 640 });
        await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
        await openEquippedArena(page);
        await advanceCountdown(page);

        const metrics = await page.evaluate(() => {
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const inView = (sel) => {
                const r = document.querySelector(sel).getBoundingClientRect();
                return r.top >= -1 && r.left >= -1 && r.right <= vw + 1 && r.bottom <= vh + 1;
            };
            const weaponBtns = [...document.querySelectorAll('button[data-action="player-attack"]')].map((b) => {
                const r = b.getBoundingClientRect();
                return { height: Math.round(r.height), inView: r.top >= -1 && r.bottom <= vh + 1 };
            });
            return {
                scrollOverflow: document.documentElement.scrollHeight - vh,
                stageInView: inView('#arena-stage'),
                playerInView: inView('#arena-player'),
                opponentInView: inView('#arena-opponent'),
                controlsInView: inView('#arena-controls'),
                weaponBtns,
            };
        });

        expect(metrics.scrollOverflow).toBeLessThanOrEqual(2);
        expect(metrics.stageInView).toBe(true);
        expect(metrics.playerInView).toBe(true);
        expect(metrics.opponentInView).toBe(true);
        expect(metrics.controlsInView).toBe(true);
        for (const b of metrics.weaponBtns) {
            expect(b.inView).toBe(true);
            expect(b.height).toBeGreaterThanOrEqual(44);
        }
    });

    test('Punkt 7: Aufgeben braucht zweiten Tipp ohne Browser-Dialog, Kampf läuft dabei weiter', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
        await page.goto('/');
        const saveData = makeEquippedSave();
        await page.evaluate(({ version, save }) => {
            localStorage.clear();
            localStorage.setItem('roboArena_lastSeenVersion', version);
            localStorage.setItem('roboArenaSave_v1', JSON.stringify(save));
        }, { version: CURRENT_VERSION, save: saveData });

        const surrenderDialogs = [];
        let inBattle = false;
        page.on('dialog', async (dialog) => {
            if (inBattle) surrenderDialogs.push(dialog.message());
            await dialog.accept();
        });

        await page.reload();
        await page.click('#nav-arena');
        await page.click('#ladder-start-battle-btn');
        await advanceCountdown(page);
        inBattle = true;

        // Angriff auslösen, damit Cooldown läuft und wir sehen, dass der Kampf weiterläuft
        const lArmBtn = page.locator('button[data-action="player-attack"][data-slot="L-Arm"]');
        await lArmBtn.click();
        await page.clock.fastForward(100);
        const statusBefore = await lArmBtn.locator('.arena-btn-status').textContent();

        // Erster Tipp auf Aufgeben: kein Dialog, Kampf läuft weiter
        const surrenderBtn = page.locator('#arena-surrender-btn');
        await surrenderBtn.click();
        expect(surrenderDialogs).toEqual([]);
        await expect(page.locator('#battle-result-modal')).toBeHidden();
        await expect(surrenderBtn).toHaveAttribute('data-confirm-armed', 'true');

        // Zu schneller zweiter Tipp nach 50 ms wird ignoriert (Schutz gegen Doppeltipp)
        await page.clock.fastForward(50);
        await surrenderBtn.click();
        expect(surrenderDialogs).toEqual([]);
        await expect(page.locator('#battle-result-modal')).toBeHidden();
        await expect(surrenderBtn).toHaveAttribute('data-confirm-armed', 'true');

        // Kampf läuft während Rückfrage weiter (Cooldown schreitet fort)
        await page.clock.fastForward(450);
        const statusAfter = await lArmBtn.locator('.arena-btn-status').textContent();
        expect(statusAfter).not.toBe(statusBefore);

        // Zweiter Tipp nach >= 400 ms bestätigt das Aufgeben ohne Browser-Dialog
        await surrenderBtn.click();
        expect(surrenderDialogs).toEqual([]);
        await expect(page.locator('#battle-result-modal')).toBeVisible();
        await expect(page.locator('#battle-result-title')).toContainText('Notausstieg');
    });
});
