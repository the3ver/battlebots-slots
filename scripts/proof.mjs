// Screenshot aus Nutzersicht: npm run proof -- [url-pfad] [--click <selector>]... [--name <datei>]
// Startet einen statischen Server auf der Repo-Wurzel, öffnet Chromium headless,
// klickt die Selektoren der Reihe nach und speichert proof/<name>.png.
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { parseArgs } from './proof-lib.mjs';
import { startServer, root } from './static-server.mjs';

const { path, name, clicks } = parseArgs(process.argv.slice(2));

const { server, origin } = await startServer();
const url = `${origin}${path.startsWith('/') ? path : '/' + path}`;

const browser = await chromium.launch();
try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.on('dialog', d => { console.log(`dialog: ${d.message()}`); d.accept(); });
    page.on('pageerror', e => console.log(`pageerror: ${e.message}`));
    await page.goto(url);
    for (const sel of clicks) {
        await page.click(sel);
        console.log(`click: ${sel}`);
    }
    await page.waitForTimeout(500);
    await mkdir(join(root, 'proof'), { recursive: true });
    const out = join(root, 'proof', `${name}.png`);
    await page.screenshot({ path: out, fullPage: true });
    console.log(`screenshot: ${out}`);
} finally {
    await browser.close();
    server.close();
}
