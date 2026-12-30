import { test, expect } from '@playwright/test';

test.describe('3D-Flacker-Schutz (Atlas, Nachbarkarten & Hologramm-Ruhe)', () => {
    test('Karte zeigt mit 6 Nachbarn dasselbe Bild wie allein (Pixelvergleich bei festem Winkel)', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.goto('/');
        await page.evaluate(() => {
            localStorage.clear();
            document.body.innerHTML = '';
        });

        // 1) Zielkarte allein bei festem Winkel aufnehmen
        const soloPixels = await page.evaluate(async () => {
            const { mountPart } = await import('./js/models/index.js');
            const el = document.createElement('div');
            el.style.cssText = 'width:128px;height:128px;position:fixed;left:0;top:0;z-index:9999';
            document.body.appendChild(el);
            const h = await mountPart(el, 'wpn001', { mode: 'fest' });
            const canvas = el.querySelector('canvas');
            const data = Array.from(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data);
            h.unmount();
            el.remove();
            return data;
        });

        // 2) Zielkarte zusammen mit 6 Nachbarn unterschiedlicher Größe montieren
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await page.evaluate(async () => {
            const { mountPart } = await import('./js/models/index.js');
            const specs = [
                { id: 'arm001', w: 64, h: 64, mode: 'hologramm' },
                { id: 'leg001', w: 96, h: 96, mode: 'fest' },
                { id: 'pwr002', w: 160, h: 160, mode: 'hologramm' },
                { id: 'wpn009', w: 64, h: 64, mode: 'fest' },
                { id: 'arm008', w: 112, h: 112, mode: 'hologramm' },
                { id: 'tool002', w: 80, h: 80, mode: 'fest' },
                { id: 'wpn001', w: 128, h: 128, mode: 'fest', target: true },
            ];
            window.__testHosts = [];
            window.__testHandles = [];
            for (const spec of specs) {
                const el = document.createElement('div');
                el.style.cssText = `width:${spec.w}px;height:${spec.h}px;position:fixed;left:0;top:0;z-index:9999`;
                if (spec.target) el.id = 'atlas-target-host';
                document.body.appendChild(el);
                window.__testHosts.push(el);
                window.__testHandles.push(await mountPart(el, spec.id, { mode: spec.mode }));
            }
        });

        // Auf reduced-motion umschalten -> rendert alle montierten Karten gleichzeitig in EINEM Atlas-Durchgang bei INITIAL_ANGLE_Y
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.waitForTimeout(50);

        const diffStats = await page.evaluate((solo) => {
            const targetCanvas = document.querySelector('#atlas-target-host canvas');
            const multi = targetCanvas.getContext('2d').getImageData(0, 0, targetCanvas.width, targetCanvas.height).data;
            let maxChannelDiff = 0;
            let differingPixels = 0;
            let nonEmptyPixels = 0;
            for (let i = 0; i < solo.length; i += 4) {
                if (solo[i + 3] > 0) nonEmptyPixels += 1;
                const d = Math.max(
                    Math.abs(solo[i] - multi[i]),
                    Math.abs(solo[i + 1] - multi[i + 1]),
                    Math.abs(solo[i + 2] - multi[i + 2]),
                    Math.abs(solo[i + 3] - multi[i + 3])
                );
                if (d > maxChannelDiff) maxChannelDiff = d;
                if (d > 2) differingPixels += 1;
            }
            for (const h of window.__testHandles) h.unmount();
            for (const el of window.__testHosts) el.remove();
            return { sameLength: solo.length === multi.length, nonEmptyPixels, maxChannelDiff, differingPixels };
        }, soloPixels);

        expect(diffStats.sameLength).toBe(true);
        expect(diffStats.nonEmptyPixels).toBeGreaterThan(200);
        expect(diffStats.differingPixels).toBe(0);
        expect(diffStats.maxChannelDiff).toBeLessThanOrEqual(2);
    });

    test('Helligkeit eines Hologramms schwankt zwischen aufeinanderfolgenden Frames nur gering', async ({ page }) => {
        await page.goto('/');
        await page.evaluate(() => {
            localStorage.clear();
            document.body.innerHTML = '';
        });

        const result = await page.evaluate(async () => {
            const { mountPart } = await import('./js/models/index.js');

            const host = document.createElement('div');
            host.style.cssText = 'width:64px;height:64px;position:fixed;left:8px;top:8px;z-index:9999';
            document.body.appendChild(host);

            const handle = await mountPart(host, 'pwr004', { mode: 'hologramm' });
            const canvas = host.querySelector('canvas');
            const ctx = canvas.getContext('2d');

            const samples = [];
            for (let f = 0; f < 16; f++) {
                await new Promise((r) => requestAnimationFrame(r));
                const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
                let sum = 0;
                for (let i = 0; i < data.length; i += 4) {
                    const a = data[i + 3] / 255;
                    sum += (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) * a;
                }
                samples.push(sum / (canvas.width * canvas.height));
            }

            handle.unmount();
            host.remove();

            const steady = samples.slice(2);
            let maxDelta = 0;
            let maxRelDelta = 0;
            const mean = steady.reduce((a, b) => a + b, 0) / steady.length;
            for (let i = 1; i < steady.length; i++) {
                const d = Math.abs(steady[i] - steady[i - 1]);
                if (d > maxDelta) maxDelta = d;
                if (mean > 0 && d / mean > maxRelDelta) maxRelDelta = d / mean;
            }
            return { mean, maxDelta, maxRelDelta };
        });

        expect(result.mean).toBeGreaterThan(2);
        expect(result.maxDelta).toBeLessThanOrEqual(2.0);
        expect(result.maxRelDelta).toBeLessThanOrEqual(0.03);
    });

    test('Diagnose-Ansicht modelle.html?diagnose=1 zeigt alt, neu, direkt und GPU-Kenndaten', async ({ page }) => {
        const errors = [];
        page.on('pageerror', (err) => errors.push(err.message));

        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto('/modelle.html?diagnose=1&mode=hologramm');
        await page.waitForSelector('body[data-diagnose-ready="true"]');

        await expect(page.locator('.diagnose-card[data-diagnose-path="alt"] canvas')).toBeVisible();
        await expect(page.locator('.diagnose-card[data-diagnose-path="neu"] canvas')).toBeVisible();
        await expect(page.locator('.diagnose-card[data-diagnose-path="direkt"] canvas')).toBeVisible();

        const gpuText = await page.locator('#diag-gpu').textContent();
        const depthText = await page.locator('#diag-depth').textContent();
        const dprText = await page.locator('#diag-dpr').textContent();

        expect((gpuText || '').trim().length).toBeGreaterThan(0);
        expect(Number(depthText)).toBeGreaterThanOrEqual(16);
        expect(Number(dprText)).toBeGreaterThan(0);
        expect(errors).toEqual([]);
    });
});
