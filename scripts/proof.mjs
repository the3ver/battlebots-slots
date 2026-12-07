// Screenshot aus Nutzersicht: npm run proof -- [url-pfad] [--click <selector>]... [--name <datei>]
// Startet einen statischen Server auf der Repo-Wurzel, öffnet Chromium headless,
// klickt die Selektoren der Reihe nach und speichert proof/<name>.png.
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const root = resolve(import.meta.dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };

const args = process.argv.slice(2);
let path = '/';
let name = 'proof';
const clicks = [];
for (let i = 0; i < args.length; i++) {
    if (args[i] === '--click') clicks.push(args[++i]);
    else if (args[i] === '--name') name = args[++i];
    else path = args[i];
}

const server = createServer(async (req, res) => {
    const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = join(root, normalize(urlPath.endsWith('/') ? urlPath + 'index.html' : urlPath));
    if (!file.startsWith(root)) return res.writeHead(403).end();
    try {
        const body = await readFile(file);
        res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' }).end(body);
    } catch {
        res.writeHead(404).end();
    }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}${path.startsWith('/') ? path : '/' + path}`;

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
