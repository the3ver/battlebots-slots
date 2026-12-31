import { mkdirSync, writeFileSync } from 'node:fs';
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

test('Messung: Abweichung Einzelbild gegen 6 Karten', async ({ page }) => {
    test.setTimeout(120000);
    await openSandbox(page);
    const { rows, images } = await page.evaluate(async () => {
        const { mountPart } = await import('./js/models/index.js');
        const specs = [['wpn001', 96, 'fest'], ['arm001', 64, 'hologramm'], ['leg001', 128, 'fest'],
            ['pwr002', 80, 'hologramm'], ['wpn009', 112, 'fest'], ['tool002', 64, 'hologramm']];
        const times = Array.from({ length: 12 }, (_, i) => 1000 + i * 60);
        const mount = async (i) => {
            const [id, size, mode] = specs[i];
            const el = document.createElement('div');
            el.style.cssText = `width:${size}px;height:${size}px;position:fixed;left:${(i % 3) * 130}px;top:${Math.floor(i / 3) * 130}px`;
            document.body.appendChild(el);
            const h = await mountPart(el, id, { mode });
            return { el, h, canvas: el.querySelector('canvas') };
        };
        const drop = (c) => { c.h.unmount(); c.el.remove(); };
        const sichtbar = (c) => {
            const o = document.createElement('canvas');
            o.width = c.width;
            o.height = c.height;
            const x = o.getContext('2d');
            x.fillStyle = '#0f172a';
            x.fillRect(0, 0, o.width, o.height);
            x.drawImage(c, 0, 0);
            return x.getImageData(0, 0, o.width, o.height).data;
        };
        const grab = (c) => ({ sicht: sichtbar(c.canvas), data: c.canvas.getContext('2d').getImageData(0, 0, c.canvas.width, c.canvas.height).data, url: c.canvas.toDataURL(), w: c.canvas.width });
        // Aufnahme der Karte i in vier Anordnungen, je 12 Frames mit denselben Zeitstempeln
        const record = async (i, setup) => {
            const all = [];
            const list = setup === 'allein' ? [i] : setup === 'nach-vorgaengern' ? [...Array(i + 1).keys()] : [0, 1, 2, 3, 4, 5];
            for (const k of list) all[k] = await mount(k);
            const frames = [];
            for (let f = 0; f < times.length; f++) {
                await window.__stepFrame(times[f]);
                // grosser Atlas bleibt bestehen, Karte i liegt danach allein bei (0,0)
                if (setup === 'grosser-atlas' && f === 0) {
                    all.forEach((c, k) => { if (k !== i) drop(c); });
                }
                frames.push(grab(all[i]));
            }
            all.forEach((c, k) => { if (setup !== 'grosser-atlas' || k === i) drop(c); });
            return frames;
        };
        const rows = [];
        const images = {};
        for (let i = 0; i < specs.length; i++) {
            const base = await record(i, 'allein');
            for (const setup of ['allein', 'nach-vorgaengern', 'grosser-atlas', 'alle-6']) {
                const other = await record(i, setup);
                let worst = null;
                let sichtMax = 0, sichtRatio = 0;
                for (let f = setup === 'grosser-atlas' ? 1 : 0; f < times.length; f++) {
                    const a = base[f].data;
                    const b = other[f].data;
                    let filled = 0, large = 0, any = 0;
                    const max = [0, 0, 0, 0];
                    const pixels = [];
                    for (let p = 0; p < a.length; p += 4) {
                        if (a[p + 3] > 0) filled++;
                        let d = 0;
                        for (let c = 0; c < 4; c++) {
                            const v = Math.abs(a[p + c] - b[p + c]);
                            max[c] = Math.max(max[c], v);
                            d = Math.max(d, v);
                        }
                        if (d > 0) any++;
                        if (d > 20) {
                            large++;
                            pixels.push({ x: (p / 4) % base[f].w, y: Math.floor(p / 4 / base[f].w), allein: [...a.slice(p, p + 4)], andere: [...b.slice(p, p + 4)] });
                        }
                    }
                    let sichtLarge = 0;
                    const sa = base[f].sicht;
                    const sb = other[f].sicht;
                    for (let p = 0; p < sa.length; p += 4) {
                        const d = Math.max(Math.abs(sa[p] - sb[p]), Math.abs(sa[p + 1] - sb[p + 1]), Math.abs(sa[p + 2] - sb[p + 2]));
                        sichtMax = Math.max(sichtMax, d);
                        if (d > 20) sichtLarge++;
                    }
                    sichtRatio = Math.max(sichtRatio, sichtLarge / filled);
                    const row = { karte: specs[i][0], setup, frame: f, filled, any, large, ratio: large / filled, maxRGBA: max, pixels: pixels.slice(0, 8) };
                    if (!worst || row.ratio > worst.ratio || (row.ratio === worst.ratio && row.any > worst.any)) {
                        worst = row;
                        images[`${specs[i][0]}-${setup}-allein`] = base[f].url;
                        images[`${specs[i][0]}-${setup}-andere`] = other[f].url;
                    }
                }
                rows.push({ ...worst, pixels: worst.pixels.slice(0, 2), sichtRatio, sichtMax });
            }
        }
        return { rows, images };
    });
    mkdirSync('diag', { recursive: true });
    for (const [name, url] of Object.entries(images)) writeFileSync(`diag/${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
    writeFileSync('diag/messung.json', JSON.stringify(rows, null, 1));
    for (const r of rows) console.log('MESSUNG', JSON.stringify(r));
});

for (const lauf of [1, 2, 3]) {
    test(`Zeiten modelle.spec:33, Lauf ${lauf}`, async ({ page }) => {
        test.setTimeout(180000);
        let t = Date.now();
        const lap = (name) => { console.log('ZEIT', lauf, name, Date.now() - t); t = Date.now(); };
        await page.goto('/modelle.html');
        await page.waitForSelector('body[data-catalog-ready="true"]');
        lap('katalog');
        const view = page.locator('.part-card').first().locator('.part-viewport');
        await view.screenshot();
        lap('bildA');
        await page.waitForTimeout(1050);
        await view.screenshot();
        lap('bildB');
        await page.click('#btn-mode-hologramm');
        lap('umschalten');
        await view.screenshot();
        lap('bildHolo');
    });
}

for (const lauf of [1, 2, 3, 4, 5, 6]) {
    test(`Zeiten partModels3d:92, Lauf ${lauf}`, async ({ page }) => {
        test.setTimeout(120000);
        await page.goto('/');
        await page.evaluate(() => localStorage.clear());
        const t = Date.now();
        await page.reload();
        await expect(page.locator('#market-items .part-preview[data-mount-state="ok"]')).toHaveCount(6, { timeout: 60000 });
        console.log('ZEIT', lauf, 'markt-6-ok', Date.now() - t);
    });
}
