import { test, expect } from '@playwright/test';
import { CURRENT_VERSION } from '../js/config/version.js';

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

// Zählt die Kontext-Anfragen und lässt die ersten `failures` webgl2-Anfragen scheitern.
// 'null': kein Kontext. 'renderer': Kontext kommt, aber Three.js scheitert am Aufbau.
function failWebGL2(page, failures, kind = 'null') {
    return page.addInitScript(({ failures, kind }) => {
        window.__webgl = { webgl2: 0, webgl1: 0, broken: [] };
        const origGetContext = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
            if (type === 'webgl') window.__webgl.webgl1 += 1;
            if (type !== 'webgl2') return origGetContext.call(this, type, ...args);
            window.__webgl.webgl2 += 1;
            const fail = window.__webgl.webgl2 <= failures;
            if (fail && kind === 'null') return null;
            const gl = origGetContext.call(this, type, ...args);
            if (fail) {
                gl.getShaderPrecisionFormat = () => null;
                window.__webgl.broken.push(gl);
            }
            return gl;
        };
    }, { failures, kind });
}

test.describe('3D-Modelle in Markt und Werkstatt', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/');
        await page.evaluate((version) => {
            localStorage.clear();
            localStorage.setItem('roboArena_lastSeenVersion', version);
        }, CURRENT_VERSION);
    });

    test('Markt und Kaufdialog zeigen Hologramm, Werkstatt nach Kauf und Ausrüsten fest', async ({ page }) => {
        const errors = [];
        page.on('pageerror', (err) => errors.push(err.message));

        await page.reload();

        // Markt: alle 6 Karten zeigen 3D-Hologramme und sind dekorativ (aria-hidden)
        const marketPreviews = page.locator('#market-items .part-preview[data-part-mode="hologramm"][data-mount-state="ok"]');
        await expect(marketPreviews).toHaveCount(6);
        await expect(page.locator('#market-items .part-preview[aria-hidden="true"]')).toHaveCount(6);
        await expect(page.locator('#market-items canvas.part-3d-canvas')).toHaveCount(6);

        // Kaufdialog öffnen -> zeigt Hologramm
        const buyButton = page.locator('#market-items .card button:not([disabled])').first();
        await buyButton.click();
        const modalPreview = page.locator('#confirm-buy-preview .part-preview[data-part-mode="hologramm"][data-mount-state="ok"][aria-hidden="true"]');
        await expect(modalPreview).toBeVisible();
        await expect(page.locator('#confirm-buy-preview canvas.part-3d-canvas')).toHaveCount(1);

        // Kaufen -> Dialog schließt und baut Modal-Canvas ab
        await page.click('#confirm-buy-btn');
        await expect(page.locator('#confirm-buy-preview canvas.part-3d-canvas')).toHaveCount(0);

        // Werkstatt: Inventar zeigt gekauftes Teil fest (nicht Hologramm)
        await page.click('#nav-workshop');
        const invPreview = page.locator('#inventory-items .part-preview[data-part-mode="fest"][data-mount-state="ok"][aria-hidden="true"]').first();
        await expect(invPreview).toBeVisible();
        await expect(page.locator('#market-items canvas.part-3d-canvas')).toHaveCount(0);

        // Ausrüsten (falls ausrüstbares Teil, nicht Werkzeug) -> Slot zeigt Teil fest
        const equipBtn = page.locator('#inventory-items button.btn-equip').first();
        if (await equipBtn.count() > 0) {
            await equipBtn.click();
            const slotPreview = page.locator('#robot-slots-visual .part-preview[data-part-mode="fest"][data-mount-state="ok"][aria-hidden="true"]').first();
            await expect(slotPreview).toBeVisible();
        }

        expect(errors).toEqual([]);
    });

    test('20-mal Ansicht wechseln lässt höchstens 1 WebGL-Kontext und keine verwaisten Canvas', async ({ page }) => {
        const errors = [];
        page.on('pageerror', (err) => errors.push(err.message));

        await instrumentWebGLTracking(page);
        await page.reload();
        await expect(page.locator('#market-items .part-preview[data-mount-state="ok"]')).toHaveCount(6);

        // Ein Teil kaufen, damit auch die Werkstatt 3D-Modelle montiert
        await page.locator('#market-items .card button:not([disabled])').first().click();
        await page.click('#confirm-buy-btn');

        for (let i = 0; i < 20; i++) {
            await page.click('#nav-workshop');
            await page.waitForTimeout(30);
            await page.click('#nav-market');
            await page.waitForTimeout(30);
        }

        await expect(page.locator('#market-items .part-preview[data-mount-state="ok"]')).toHaveCount(6);

        const state = await page.evaluate(() => ({
            webgl: window.__webglStats,
            totalCanvases: document.querySelectorAll('canvas.part-3d-canvas').length,
            marketCanvases: document.querySelectorAll('#market-items canvas.part-3d-canvas').length,
            workshopCanvases: document.querySelectorAll('#workshop-view canvas.part-3d-canvas').length,
            modalCanvases: document.querySelectorAll('#confirm-buy-preview canvas.part-3d-canvas').length,
        }));

        expect(errors).toEqual([]);
        expect(state.webgl.active).toBeLessThanOrEqual(1);
        expect(state.webgl.maxActive).toBeLessThanOrEqual(1);
        expect(state.marketCanvases).toBe(6);
        expect(state.workshopCanvases).toBe(0);
        expect(state.modalCanvases).toBe(0);
        expect(state.totalCanvases).toBe(6);
    });

    test('ohne WebGL bleiben bisherige Symbole sichtbar ohne JS-Fehler', async ({ page }) => {
        const errors = [];
        page.on('pageerror', (err) => errors.push(err.message));

        await page.addInitScript(() => {
            window.__webglAttempts = 0;
            const origGetContext = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function (type, ...args) {
                if (typeof type === 'string' && type.toLowerCase().includes('webgl')) {
                    window.__webglAttempts += 1;
                    return null;
                }
                return origGetContext.call(this, type, ...args);
            };
        });

        await page.reload();

        await expect(page.locator('#market-items .part-preview[data-mount-state="fallback"]')).toHaveCount(6);
        await expect(page.locator('#market-items .part-preview-fallback svg').first()).toBeVisible();
        await expect(page.locator('canvas.part-3d-canvas')).toHaveCount(0);

        const attemptsAfterFirstLoad = await page.evaluate(() => window.__webglAttempts);
        expect(attemptsAfterFirstLoad).toBe(1);

        // Neuzeichnen im Markt -> keine Dauerversuche
        await page.locator('#market-filter-chips .filter-chip').first().click();
        await expect(page.locator('#market-items .part-preview[data-mount-state="fallback"]')).toHaveCount(6);

        // Kaufen & in Werkstatt wechseln -> ebenfalls Fallback-Symbol ohne Fehler
        await page.locator('#market-items .card button:not([disabled])').first().click();
        await expect(page.locator('#confirm-buy-preview .part-preview[data-mount-state="fallback"]')).toBeVisible();
        await expect(page.locator('#confirm-buy-preview .part-preview-fallback svg')).toBeVisible();
        await page.click('#confirm-buy-btn');

        await page.click('#nav-workshop');
        const invFallback = page.locator('#inventory-items .part-preview[data-mount-state="fallback"] .part-preview-fallback svg').first();
        if (await page.locator('#inventory-items .card').count() > 0) {
            await expect(invFallback).toBeVisible();
        }
        await expect(page.locator('canvas.part-3d-canvas')).toHaveCount(0);
        const attemptsAfterSwitch = await page.evaluate(() => window.__webglAttempts);
        expect(attemptsAfterSwitch).toBeLessThanOrEqual(5);
        expect(errors).toEqual([]);
    });

    for (const [kind, name] of [['null', 'webgl2 liefert einmal keinen Kontext'], ['renderer', 'der Renderer-Aufbau scheitert einmal']]) {
        test(`${name}: beim nächsten Ansichtswechsel erscheinen wieder 6 3D-Karten`, async ({ page }) => {
            const errors = [];
            page.on('pageerror', (err) => errors.push(err.message));
            // Firefox gibt Error-Objekte im Konsolentext nicht aus, deshalb die Argumente selbst mitschreiben
            await page.addInitScript(() => {
                window.__warnings = [];
                const origWarn = console.warn.bind(console);
                console.warn = (...args) => { window.__warnings.push(args.map(String).join(' ')); origWarn(...args); };
            });
            await failWebGL2(page, 1, kind);
            await page.reload();

            // Alle 6 Karten teilen sich den einen fehlgeschlagenen Versuch
            await expect(page.locator('#market-items .part-preview[data-mount-state="fallback"]')).toHaveCount(6);
            expect(await page.evaluate(() => window.__webgl.webgl2)).toBe(1);

            await page.click('#nav-workshop');
            await page.click('#nav-market');
            await expect(page.locator('#market-items .part-preview[data-mount-state="ok"]')).toHaveCount(6);
            await expect(page.locator('#market-items canvas.part-3d-canvas')).toHaveCount(6);

            const state = await page.evaluate(() => ({
                webgl1: window.__webgl.webgl1,
                openBroken: window.__webgl.broken.filter((gl) => !gl.isContextLost()).length,
            }));
            expect(state).toEqual({ webgl1: 0, openBroken: 0 });
            // Scheitert der Aufbau mit einer Ausnahme, steht die Ursache in der Konsole
            if (kind === 'renderer') expect(await page.evaluate(() => window.__warnings.join('\n'))).toMatch(/3D-Vorschau.*precision/);
            expect(errors).toEqual([]);
        });
    }

    test('dauerhaft kein WebGL: höchstens 5 Versuche, 2D-Symbol, kein JS-Fehler', async ({ page }) => {
        const errors = [];
        page.on('pageerror', (err) => errors.push(err.message));
        await failWebGL2(page, 1000); // Infinity übersteht addInitScript nicht
        await page.reload();
        await expect(page.locator('#market-items .part-preview[data-mount-state="fallback"]')).toHaveCount(6);

        for (let i = 0; i < 10; i++) {
            await page.click('#nav-workshop');
            await page.click('#nav-market');
            await expect(page.locator('#market-items .part-preview[data-mount-state="fallback"]')).toHaveCount(6);
        }

        await expect(page.locator('#market-items .part-preview-fallback svg').first()).toBeVisible();
        expect(await page.evaluate(() => [window.__webgl.webgl2, window.__webgl.webgl1])).toEqual([5, 0]);
        expect(errors).toEqual([]);
    });

    test('390px Breite hat in Markt und Werkstatt kein Querscrollen', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.reload();
        await expect(page.locator('#market-items .part-preview[data-mount-state="ok"]')).toHaveCount(6);

        const marketOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(marketOverflow).toBeLessThanOrEqual(0);

        await page.locator('#market-items .card button:not([disabled])').first().click();
        await page.click('#confirm-buy-btn');
        await page.click('#nav-workshop');

        const workshopOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(workshopOverflow).toBeLessThanOrEqual(0);
    });

    test('alle Teilenamen aus ALL_PARTS sind im Markt bei 390x844 und 1280x800 vollständig lesbar', async ({ page }) => {
        for (const viewport of [
            { width: 390, height: 844 },
            { width: 1280, height: 800 },
        ]) {
            await page.setViewportSize(viewport);
            await page.reload();

            const result = await page.evaluate(async () => {
                const [{ ALL_PARTS }, { renderMarket }] = await Promise.all([
                    import('/js/data/parts.js'),
                    import('/js/ui/renderMarket.js'),
                ]);
                renderMarket(ALL_PARTS, { credits: 99999 }, () => {});
                const cards = [...document.querySelectorAll('#market-items .card')];
                const clipped = [];
                for (const card of cards) {
                    const h4 = card.querySelector('h4');
                    if (!h4) continue;
                    const cs = getComputedStyle(h4);
                    const horizontallyClipped = h4.scrollWidth > h4.clientWidth + 1;
                    const verticallyClipped = cs.overflowY !== 'visible' && h4.scrollHeight > h4.clientHeight + 1;
                    if (horizontallyClipped || verticallyClipped) {
                        clipped.push({
                            name: h4.textContent.trim(),
                            scrollW: h4.scrollWidth,
                            clientW: h4.clientWidth,
                            scrollH: h4.scrollHeight,
                            clientH: h4.clientHeight,
                        });
                    }
                }
                return {
                    total: ALL_PARTS.length,
                    rendered: cards.length,
                    overflowX: document.documentElement.scrollWidth - window.innerWidth,
                    clipped,
                };
            });

            expect(result.rendered).toBe(result.total);
            expect(result.overflowX).toBeLessThanOrEqual(0);
            expect(result.clipped, `Abgeschnittene Namen bei ${viewport.width}x${viewport.height}`).toEqual([]);
        }
    });

    test('nach Ladefehler von Three.js gelingt der nächste Versuch beim Neuzeichnen und beim Ansichtswechsel', async ({ page }) => {
        const errors = [];
        page.on('pageerror', (err) => errors.push(err.message));

        let blockThree = true;
        await page.route('**/three.module.min.js*', (route) => {
            if (blockThree) {
                return route.abort();
            }
            return route.continue();
        });

        // 1. Neuzeichnen im Markt (Filter-Chip "Alle" mit denselben Keys)
        await page.reload();
        await expect(page.locator('#market-items .part-preview[data-mount-state="fallback"]')).toHaveCount(6);
        await expect(page.locator('#market-items canvas.part-3d-canvas')).toHaveCount(0);

        blockThree = false;
        await page.locator('#market-filter-chips .filter-chip').first().click();
        await expect(page.locator('#market-items .part-preview[data-mount-state="ok"]')).toHaveCount(6);
        await expect(page.locator('#market-items canvas.part-3d-canvas')).toHaveCount(6);

        // 2. Ansichtswechsel (Werkstatt -> Markt) nach frischem Ladefehler
        blockThree = true;
        await page.reload();
        await expect(page.locator('#market-items .part-preview[data-mount-state="fallback"]')).toHaveCount(6);
        await expect(page.locator('#market-items canvas.part-3d-canvas')).toHaveCount(0);

        blockThree = false;
        await page.click('#nav-workshop');
        await page.click('#nav-market');
        await expect(page.locator('#market-items .part-preview[data-mount-state="ok"]')).toHaveCount(6);
        await expect(page.locator('#market-items canvas.part-3d-canvas')).toHaveCount(6);
        expect(errors).toEqual([]);
    });
});
