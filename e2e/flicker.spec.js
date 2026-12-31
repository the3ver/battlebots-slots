import { test, expect } from '@playwright/test';

test.describe('Ursachenprobe', () => {
    test('alt-mit-main 1: 6 Karten liefern über mehrere Frames je Karte das Einzelbild ohne veraltete oder leere Frames', async ({ page }) => {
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

    test('alt-mit-main 2: 6 Karten liefern über mehrere Frames je Karte das Einzelbild ohne veraltete oder leere Frames', async ({ page }) => {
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

    test('alt-mit-main 3: 6 Karten liefern über mehrere Frames je Karte das Einzelbild ohne veraltete oder leere Frames', async ({ page }) => {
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

    test('alt-ohne-main 1: 6 Karten liefern über mehrere Frames je Karte das Einzelbild ohne veraltete oder leere Frames', async ({ page }) => {
        await page.route('**/js/main.js', (r) => r.abort());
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

    test('alt-ohne-main 2: 6 Karten liefern über mehrere Frames je Karte das Einzelbild ohne veraltete oder leere Frames', async ({ page }) => {
        await page.route('**/js/main.js', (r) => r.abort());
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

    test('alt-ohne-main 3: 6 Karten liefern über mehrere Frames je Karte das Einzelbild ohne veraltete oder leere Frames', async ({ page }) => {
        await page.route('**/js/main.js', (r) => r.abort());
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

});
