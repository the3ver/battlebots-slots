import { test, expect } from '@playwright/test';

// Isolierte leere Seite auf derselben Origin, damit main.js keine 3D-Karten im Hintergrund
// montiert. requestAnimationFrame läuft nur auf Zuruf: window.__stepFrame(ts) führt die
// wartenden Callbacks mit festem Zeitstempel in einem echten Browser-Frame aus.
async function openSandbox(page) {
    await page.route('**/__flicker-sandbox.html', (route) => route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: '<!doctype html><html><body></body></html>',
    }));
    await page.goto('/__flicker-sandbox.html');
    await page.evaluate(() => {
        // webgl2 bleibt auf dem Runner direkt nach einem Abbau selten aus. Wie das Spiel beim nächsten
        // Ansichtswechsel versucht der Test es dann im nächsten Task erneut, höchstens einmal je Test.
        let remounts = 0;
        window.__mount = async (el, id, options) => {
            const { mountPart } = await import('/js/models/index.js');
            let handle = await mountPart(el, id, options);
            if (handle.reason === 'webgl-unavailable' && remounts < 1) {
                remounts += 1;
                await new Promise((resolve) => setTimeout(resolve, 0));
                handle = await mountPart(el, id, options);
            }
            if (!handle.ok) throw new Error(`3D-Karte ${id} ließ sich nicht montieren: ${handle.reason} (Wiederholungen: ${remounts})`);
            return handle;
        };

        const origRAF = window.requestAnimationFrame.bind(window);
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
        window.__stepFrame = (timestamp) => new Promise((resolve, reject) => origRAF(() => {
            const batch = queued;
            queued = [];
            if (batch.length === 0) reject(new Error(`kein Frame angefordert bei ${timestamp}`));
            for (const entry of batch) entry.cb(timestamp);
            resolve();
        }));
    });
}

test.describe('3D-Flacker-Schutz (Atlas, Nachbarkarten & Hologramm-Ruhe)', () => {
    test('Karte zeigt mit 6 Nachbarn dasselbe Bild wie allein (Pixelvergleich bei festem Winkel)', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await openSandbox(page);

        // 1) Zielkarte allein bei festem Winkel aufnehmen
        const soloPixels = await page.evaluate(async () => {
            const el = document.createElement('div');
            el.style.cssText = 'width:128px;height:128px;position:fixed;left:0;top:0;z-index:9999';
            document.body.appendChild(el);
            const h = await window.__mount(el, 'wpn001', { mode: 'fest' });
            await window.__stepFrame(1000);
            const canvas = el.querySelector('canvas');
            const data = Array.from(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data);
            h.unmount();
            el.remove();
            return data;
        });

        // 2) Zielkarte zusammen mit 6 Nachbarn unterschiedlicher Größe montieren
        // Ohne Frame-Zuruf zeichnet beim Montieren nichts; danach rendert ein Atlas-Durchgang alle Karten.
        await page.evaluate(async () => {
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
                window.__testHandles.push(await window.__mount(el, spec.id, { mode: spec.mode }));
            }
            await window.__stepFrame(1000);
        });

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

    test('6 Karten liefern über mehrere Frames je Karte das Einzelbild ohne veraltete oder leere Frames', async ({ page, browserName }) => {
        await openSandbox(page);

        // Kantenpixel hängen beim Software-Rendering des CI-Runners von Lage und Größe des Atlas ab.
        // Referenz sind deshalb dieselben 6 Karten in gleicher Lage, frisch montiert mit genau einem Frame.
        // Dazu der Vergleich mit der einzeln gezeichneten Karte: Er findet eine Karte, die dauerhaft
        // das falsche Bild zeigt. Firefox braucht dafür Spielraum für die Lage (Runner höchstens 0,0197,
        // vertauschte Karte 1,27).
        const stats = await page.evaluate(async () => {
            const specs = [
                { id: 'wpn001', w: 96, h: 96, mode: 'fest' },
                { id: 'arm001', w: 64, h: 64, mode: 'hologramm' },
                { id: 'leg001', w: 128, h: 128, mode: 'fest' },
                { id: 'pwr002', w: 80, h: 80, mode: 'hologramm' },
                { id: 'wpn009', w: 112, h: 112, mode: 'fest' },
                { id: 'tool002', w: 64, h: 64, mode: 'hologramm' },
            ];

            const timestamps = Array.from({ length: 12 }, (_, i) => 1000 + i * 60);
            const snap = (canvas) => new Uint8ClampedArray(
                canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
            );

            // Atlas-Größe und Zelle jeder Kopie mitschreiben, um die gleiche Lage zu belegen.
            let layout = [];
            const origDrawImage = CanvasRenderingContext2D.prototype.drawImage;
            CanvasRenderingContext2D.prototype.drawImage = function (source, ...args) {
                if (args.length === 8) layout.push([source.width, source.height, ...args.slice(0, 4)].join(','));
                return origDrawImage.call(this, source, ...args);
            };
            const takeLayout = () => {
                const taken = layout.join(';');
                layout = [];
                return taken;
            };

            const mount = async (spec, left, top) => {
                const el = document.createElement('div');
                el.style.cssText = `width:${spec.w}px;height:${spec.h}px;position:fixed;left:${left}px;top:${top}px;z-index:9999`;
                document.body.appendChild(el);
                const handle = await window.__mount(el, spec.id, { mode: spec.mode });
                return { el, handle, canvas: el.querySelector('canvas') };
            };
            const drop = (card) => {
                card.handle.unmount();
                card.el.remove();
            };
            // Eine Hilfskarte setzt die Startzeit auf den ersten Zeitpunkt und geht vor dem nächsten Frame,
            // so bekommen die 6 Karten auch bei späteren Zeitpunkten nur die angeforderten Frames.
            const mountGrid = async () => {
                const primer = await mount({ id: 'wpn001', w: 64, h: 64, mode: 'fest' }, 400, 400);
                await window.__stepFrame(timestamps[0]);
                const cards = [];
                for (let i = 0; i < specs.length; i++) {
                    cards.push(await mount(specs[i], (i % 3) * 130, Math.floor(i / 3) * 130));
                }
                drop(primer);
                takeLayout();
                return cards;
            };

            const gridRefs = [];
            for (const ts of timestamps) {
                const cards = await mountGrid();
                await window.__stepFrame(ts);
                gridRefs.push({ layout: takeLayout(), images: cards.map((card) => snap(card.canvas)) });
                cards.forEach(drop);
            }

            const soloRefs = [];
            for (const spec of specs) {
                const card = await mount(spec, 0, 0);
                const frames = [];
                for (const ts of timestamps) {
                    await window.__stepFrame(ts);
                    frames.push(snap(card.canvas));
                }
                drop(card);
                soloRefs.push(frames);
            }

            let comparisons = 0;
            let emptyReferences = 0;
            let blankFrames = 0;
            let layoutMismatches = 0;
            let maxGridRatio = 0;
            let maxSoloRatio = 0;
            const compare = (a, b) => {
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
                comparisons++;
                if (nonEmptyA === 0) emptyReferences++;
                if (nonEmptyB === 0) blankFrames++;
                return nonEmptyA > 0 ? largeDiff / nonEmptyA : 0;
            };

            const cards = await mountGrid();
            for (let f = 0; f < timestamps.length; f++) {
                await window.__stepFrame(timestamps[f]);
                if (takeLayout() !== gridRefs[f].layout) layoutMismatches++;
                for (let c = 0; c < specs.length; c++) {
                    const current = snap(cards[c].canvas);
                    maxGridRatio = Math.max(maxGridRatio, compare(gridRefs[f].images[c], current));
                    maxSoloRatio = Math.max(maxSoloRatio, compare(soloRefs[c][f], current));
                }
            }
            cards.forEach(drop);
            CanvasRenderingContext2D.prototype.drawImage = origDrawImage;
            return { comparisons, emptyReferences, blankFrames, layoutMismatches, maxGridRatio, maxSoloRatio };
        });

        expect(stats.comparisons).toBe(144);
        expect(stats.emptyReferences).toBe(0);
        expect(stats.blankFrames).toBe(0);
        expect(stats.maxGridRatio).toBeLessThanOrEqual(0.005);
        expect(stats.maxSoloRatio).toBeLessThanOrEqual(browserName === 'chromium' ? 0.005 : 0.05);
        expect(stats.layoutMismatches).toBe(0);
    });

    test('Helligkeit eines Hologramms schwankt zwischen aufeinanderfolgenden Frames nur gering', async ({ page }) => {
        await openSandbox(page);

        const result = await page.evaluate(async () => {

            const host = document.createElement('div');
            host.style.cssText = 'width:64px;height:64px;position:fixed;left:8px;top:8px;z-index:9999';
            document.body.appendChild(host);

            const handle = await window.__mount(host, 'pwr004', { mode: 'hologramm' });
            const canvas = host.querySelector('canvas');
            const ctx = canvas.getContext('2d');

            const samples = [];
            for (let f = 0; f < 16; f++) {
                await window.__stepFrame(1000 + f * 16.67);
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
