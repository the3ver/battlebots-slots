import { test } from '@playwright/test';

// Schreibt jede webgl2-Anfrage mit: Fehlertext des Browsers, noch offene alte Kontexte, Zeit seit loseContext.
function probe(page) {
    return page.addInitScript(() => {
        const p = window.__probe = { created: 0, fails: [], contexts: [], lostEvents: 0, lastLose: 0 };
        const orig = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
            if (type !== 'webgl2') return orig.call(this, type, ...args);
            let message = '';
            this.addEventListener('webglcontextcreationerror', (e) => { message = e.statusMessage; });
            const since = p.lastLose ? Math.round(performance.now() - p.lastLose) : -1;
            const gl = orig.call(this, type, ...args);
            if (!gl) {
                const fail = {
                    n: p.created, message, msSinceLose: since, lostEvents: p.lostEvents,
                    stillAlive: p.contexts.filter((c) => !c.isContextLost()).length,
                };
                p.fails.push(fail);
                for (const ms of [0, 100, 1000]) {
                    setTimeout(() => {
                        const again = orig.call(document.createElement('canvas'), 'webgl2');
                        fail[`retry${ms}`] = Boolean(again);
                        again?.getExtension('WEBGL_lose_context')?.loseContext();
                    }, ms);
                }
                return gl;
            }
            p.created += 1;
            p.contexts.push(gl);
            this.addEventListener('webglcontextlost', () => { p.lostEvents += 1; });
            const getExtension = gl.getExtension.bind(gl);
            gl.getExtension = (name) => {
                const ext = getExtension(name);
                if (name !== 'WEBGL_lose_context' || !ext) return ext;
                return { loseContext: () => { p.lastLose = performance.now(); ext.loseContext(); }, restoreContext: () => ext.restoreContext() };
            };
            return gl;
        };
    });
}

for (const keep of [false, true]) {
    test(`Messung: 150 mal Karte montieren und abbauen, Renderer ${keep ? 'bleibt' : 'wird abgebaut'}`, async ({ page }) => {
        test.setTimeout(400000);
        await probe(page);
        await page.route('**/__diag.html', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }));
        await page.goto('/__diag.html');
        const result = await page.evaluate(async (keep) => {
            const { mountPart } = await import('./js/models/index.js');
            const mount = async () => {
                const el = document.createElement('div');
                el.style.cssText = 'width:96px;height:96px';
                document.body.appendChild(el);
                return { el, h: await mountPart(el, 'wpn001', { mode: 'fest' }) };
            };
            if (keep) await mount();
            let notOk = 0;
            for (let i = 0; i < 150; i++) {
                const card = await mount();
                if (!card.h.ok) notOk++;
                await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
                card.h.unmount();
                card.el.remove();
            }
            await new Promise((r) => setTimeout(r, 1500));
            const p = window.__probe;
            return { notOk, created: p.created, fails: p.fails.length, sample: p.fails.slice(0, 6) };
        }, keep);
        console.log('MESS', keep ? 'bleibt' : 'abbauen', JSON.stringify(result));
    });
}

for (let lauf = 1; lauf <= 8; lauf++) {
    test(`Messung: Spiel, 20 Ansichtswechsel, Lauf ${lauf}`, async ({ page }) => {
        test.setTimeout(120000);
        await probe(page);
        await page.goto('/');
        await page.evaluate(() => localStorage.clear());
        await page.reload();
        await page.waitForTimeout(1500);
        const whatsNew = page.locator('#confirm-whats-new-btn');
        if (await whatsNew.isVisible()) await whatsNew.click();
        await page.locator('#market-items .card button:not([disabled])').first().click();
        await page.click('#confirm-buy-btn');
        for (let i = 0; i < 20; i++) {
            await page.click('#nav-workshop');
            await page.waitForTimeout(30);
            await page.click('#nav-market');
            await page.waitForTimeout(30);
        }
        await page.waitForTimeout(2000);
        const r = await page.evaluate(() => ({
            created: window.__probe.created, fails: window.__probe.fails,
            ok: document.querySelectorAll('#market-items .part-preview[data-mount-state="ok"]').length,
        }));
        console.log('MESS spiel', lauf, JSON.stringify(r));
    });
}
