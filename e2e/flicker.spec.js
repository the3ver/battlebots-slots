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
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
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

    test('6 Karten liefern über mehrere Frames je Karte das Einzelbild ohne veraltete oder leere Frames', async ({ page }) => {
        await page.goto('/');
        await page.evaluate(() => {
            localStorage.clear();
            document.body.innerHTML = '';
        });

        const stats = await page.evaluate(async () => {
            const { mountPart } = await import('./js/models/index.js');
            const specs = [
                { id: 'wpn001', w: 96, h: 96, mode: 'fest' },
                { id: 'arm001', w: 64, h: 64, mode: 'hologramm' },
                { id: 'leg001', w: 128, h: 128, mode: 'fest' },
                { id: 'pwr002', w: 80, h: 80, mode: 'hologramm' },
                { id: 'wpn009', w: 112, h: 112, mode: 'fest' },
                { id: 'tool002', w: 64, h: 64, mode: 'hologramm' },
            ];

            // Echte requestAnimationFrame-Durchläufe (Browser-Compositor läuft dazwischen),
            // aber deterministische Zeitstempel für identische Drehwinkel zwischen Einzel- und 6-Karten-Lauf.
            const origRAF = window.requestAnimationFrame.bind(window);
            let fakeNow = 1000;
            let waiters = [];
            window.requestAnimationFrame = (cb) => origRAF(() => {
                cb(fakeNow);
                const ls = waiters;
                waiters = [];
                for (const fn of ls) fn();
            });
            const waitFrame = (ts) => {
                fakeNow = ts;
                return new Promise((resolve) => waiters.push(resolve));
            };

            const timestamps = Array.from({ length: 12 }, (_, i) => 1000 + i * 60);
            const snap = (canvas) => new Uint8ClampedArray(
                canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
            );

            try {
                const soloFrames = [];
                for (const spec of specs) {
                    const el = document.createElement('div');
                    el.style.cssText = `width:${spec.w}px;height:${spec.h}px;position:fixed;left:0;top:0;z-index:9999`;
                    document.body.appendChild(el);
                    const h = await mountPart(el, spec.id, { mode: spec.mode });
                    const canvas = el.querySelector('canvas');
                    const frames = [];
                    for (const ts of timestamps) {
                        await waitFrame(ts);
                        frames.push(snap(canvas));
                    }
                    h.unmount();
                    el.remove();
                    soloFrames.push(frames);
                }

                const hosts = [];
                const handles = [];
                const canvases = [];
                for (let i = 0; i < specs.length; i++) {
                    const spec = specs[i];
                    const el = document.createElement('div');
                    el.style.cssText = `width:${spec.w}px;height:${spec.h}px;position:fixed;left:${(i % 3) * 130}px;top:${Math.floor(i / 3) * 130}px;z-index:9999`;
                    document.body.appendChild(el);
                    hosts.push(el);
                    handles.push(await mountPart(el, spec.id, { mode: spec.mode }));
                    canvases.push(el.querySelector('canvas'));
                }

                let blankFrames = 0;
                let maxLargeDiffRatio = 0;
                for (let f = 0; f < timestamps.length; f++) {
                    await waitFrame(timestamps[f]);
                    for (let c = 0; c < specs.length; c++) {
                        const a = soloFrames[c][f];
                        const b = snap(canvases[c]);
                        let nonEmptyA = 0;
                        let nonEmptyB = 0;
                        let largeDiff = 0;
                        for (let i = 0; i < a.length; i += 4) {
                            if (a[i + 3] > 0) nonEmptyA++;
                            if (b[i + 3] > 0) nonEmptyB++;
                            const d = Math.max(
                                Math.abs(a[i] - b[i]),
                                Math.abs(a[i + 1] - b[i + 1]),
                                Math.abs(a[i + 2] - b[i + 2]),
                                Math.abs(a[i + 3] - b[i + 3])
                            );
                            if (d > 20) largeDiff++;
                        }
                        if (nonEmptyB === 0 && nonEmptyA > 0) blankFrames++;
                        const ratio = nonEmptyA > 0 ? largeDiff / nonEmptyA : 0;
                        if (ratio > maxLargeDiffRatio) maxLargeDiffRatio = ratio;
                    }
                }

                for (const h of handles) h.unmount();
                for (const el of hosts) el.remove();
                return { blankFrames, maxLargeDiffRatio };
            } finally {
                window.requestAnimationFrame = origRAF;
            }
        });

        expect(stats.blankFrames).toBe(0);
        expect(stats.maxLargeDiffRatio).toBeLessThanOrEqual(0.005);
    });

    test('Helligkeit eines Hologramms schwankt zwischen aufeinanderfolgenden Frames nur gering', async ({ page }) => {
        // Isolierte leere Seite auf derselben Origin, damit main.js keine 3D-Karten mit
        // Echtzeit-startTime und laufender rAF-Schleife im Hintergrund startet.
        await page.route('**/__flicker-sandbox.html', (route) => route.fulfill({
            status: 200,
            contentType: 'text/html; charset=utf-8',
            body: '<!doctype html><html><body></body></html>',
        }));
        await page.goto('/__flicker-sandbox.html');

        const result = await page.evaluate(async () => {
            const { mountPart } = await import('./js/models/index.js');

            // Vollständig deterministische rAF-Steuerung mit festen Zeitpunkten (keine Echtzeit-Schleife).
            const origRAF = window.requestAnimationFrame.bind(window);
            const origCAF = window.cancelAnimationFrame.bind(window);
            let queued = [];
            let seq = 0;
            window.requestAnimationFrame = (cb) => {
                const id = ++seq;
                queued.push({ id, cb });
                return id;
            };
            window.cancelAnimationFrame = (id) => {
                queued = queued.filter((entry) => entry.id !== id);
            };
            const stepFrame = (timestamp) => {
                const batch = queued;
                queued = [];
                for (const entry of batch) {
                    entry.cb(timestamp);
                }
            };

            const host = document.createElement('div');
            host.style.cssText = 'width:64px;height:64px;position:fixed;left:8px;top:8px;z-index:9999';
            document.body.appendChild(host);

            try {
                const handle = await mountPart(host, 'pwr004', { mode: 'hologramm' });
                const canvas = host.querySelector('canvas');
                const ctx = canvas.getContext('2d');

                const samples = [];
                for (let f = 0; f < 16; f++) {
                    stepFrame(1000 + f * 16.67);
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
            } finally {
                window.requestAnimationFrame = origRAF;
                window.cancelAnimationFrame = origCAF;
            }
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

    test('WEBGL_lose_context zeigt 2D-Symbol wieder und stellt 3D-Karte nach Restore wieder her', async ({ page }) => {
        const errors = [];
        page.on('pageerror', (err) => errors.push(err.message));

        await page.addInitScript(() => {
            const origGetContext = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function (type, ...args) {
                const ctx = origGetContext.call(this, type, ...args);
                if (ctx && (type === 'webgl2' || type === 'webgl') && !window.__capturedViewerGl) {
                    window.__capturedViewerGl = ctx;
                }
                return ctx;
            };
        });

        await page.goto('/modelle.html');
        const firstCard = page.locator('.part-viewport[data-mount-state="ok"]').first();
        await expect(firstCard).toHaveAttribute('data-part-rendered', 'true');
        const fallback = firstCard.locator('.part-fallback');
        await expect(fallback).toBeHidden();

        const countNonEmptyPixels = () => firstCard.locator('canvas.part-3d-canvas').evaluate((canvas) => {
            const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
            let count = 0;
            for (let i = 3; i < data.length; i += 4) {
                if (data[i] > 0) count++;
            }
            return count;
        });

        expect(await countNonEmptyPixels()).toBeGreaterThan(100);

        // Kontextverlust auslösen
        const hasExt = await page.evaluate(() => {
            const gl = window.__capturedViewerGl;
            const ext = gl && gl.getExtension('WEBGL_lose_context');
            if (!ext) return false;
            window.__capturedLoseExt = ext;
            ext.loseContext();
            return true;
        });
        expect(hasExt).toBe(true);

        // Zwei Frames abwarten: 2D-Symbol muss sichtbar sein und Karte nicht leer gewischt
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        await expect(fallback).toBeVisible();
        await expect(firstCard).not.toHaveAttribute('data-part-rendered', 'true');

        // Wiederherstellen (auch unter prefers-reduced-motion)
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.evaluate(() => {
            window.__capturedLoseExt.restoreContext();
        });

        await expect(firstCard).toHaveAttribute('data-part-rendered', 'true');
        await expect(fallback).toBeHidden();
        expect(await countNonEmptyPixels()).toBeGreaterThan(100);
        expect(errors).toEqual([]);
    });
});
