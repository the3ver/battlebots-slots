import { test, expect } from '@playwright/test';

test.describe('3D-Modelle Übersichtsseite (modelle.html)', () => {
    test('lädt alle 61 Teile ohne JS-Fehler mit höchstens einem WebGL-Kontext', async ({ page }) => {
        const errors = [];
        page.on('pageerror', (err) => errors.push(err.message));

        await page.addInitScript(() => {
            window.__webglContextCount = 0;
            const origGetContext = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function (type, ...args) {
                if (typeof type === 'string' && type.toLowerCase().includes('webgl')) {
                    window.__webglContextCount += 1;
                }
                return origGetContext.call(this, type, ...args);
            };
        });

        await page.goto('/modelle.html');
        await page.waitForSelector('body[data-catalog-ready="true"]');

        const cardCount = await page.locator('.part-card').count();
        const okCount = await page.locator('.part-viewport[data-mount-state="ok"]').count();
        const webglCount = await page.evaluate(() => window.__webglContextCount);

        expect(errors).toEqual([]);
        expect(cardCount).toBe(61);
        expect(okCount).toBe(61);
        expect(webglCount).toBeLessThanOrEqual(1);
        expect(webglCount).toBe(1);
    });

    test('Animation verändert Darstellung nach 1 s und Modus-Umschalter wirkt', async ({ page }) => {
        // Software-WebGL auf dem CI-Runner: ein Elementfoto dauert dort 5 bis 7 s, der Test 32 bis 34 s.
        test.setTimeout(90_000);
        const errors = [];
        page.on('pageerror', (err) => errors.push(err.message));

        await page.goto('/modelle.html');
        await page.waitForSelector('body[data-catalog-ready="true"]');

        const firstViewport = page.locator('.part-card').first().locator('.part-viewport');
        const shotA = await firstViewport.screenshot();
        await page.waitForTimeout(1050);
        const shotB = await firstViewport.screenshot();

        expect(Buffer.compare(shotA, shotB)).not.toBe(0);

        await page.click('#btn-mode-hologramm');
        await expect(page.locator('body')).toHaveAttribute('data-mode', 'hologramm');
        const shotHolo = await firstViewport.screenshot();
        expect(Buffer.compare(shotB, shotHolo)).not.toBe(0);

        expect(errors).toEqual([]);
    });

    test('prefers-reduced-motion liefert stehendes Bild', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.goto('/modelle.html');
        await page.waitForSelector('body[data-catalog-ready="true"]');

        const firstViewport = page.locator('.part-card').first().locator('.part-viewport');
        const shotA = await firstViewport.screenshot();
        await page.waitForTimeout(1050);
        const shotB = await firstViewport.screenshot();

        expect(Buffer.compare(shotA, shotB)).toBe(0);
    });

    test('blockiertes WebGL aktiviert den 2D-Rückfall ohne JS-Fehler', async ({ page }) => {
        const errors = [];
        page.on('pageerror', (err) => errors.push(err.message));

        await page.addInitScript(() => {
            const origGetContext = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function (type, ...args) {
                if (typeof type === 'string' && type.toLowerCase().includes('webgl')) {
                    return null;
                }
                return origGetContext.call(this, type, ...args);
            };
        });

        await page.goto('/modelle.html');
        await page.waitForSelector('body[data-catalog-ready="true"]');

        const fallbackCount = await page.locator('.part-viewport[data-mount-state="fallback"]').count();
        const firstFallbackVisible = await page.locator('.part-card').first().locator('.part-fallback svg').isVisible();

        expect(errors).toEqual([]);
        expect(fallbackCount).toBe(61);
        expect(firstFallbackVisible).toBe(true);
    });

    test('?diagnose=1 zeigt die reguläre Übersicht ohne JS-Fehler', async ({ page }) => {
        const errors = [];
        page.on('pageerror', (err) => errors.push(err.message));

        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto('/modelle.html?diagnose=1');
        await page.waitForSelector('body[data-catalog-ready="true"]');

        expect(errors).toEqual([]);
        expect(await page.locator('.part-card').count()).toBe(61);
        expect(await page.locator('.diagnose-card').count()).toBe(0);
    });
});
