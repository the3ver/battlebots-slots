// Statischer Server auf der Wurzel dieses Checkouts, auf einem freien Port.
// Genutzt von proof.mjs (Import) und playwright.config.js (direkt gestartet).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { resolveFile } from './proof-lib.mjs';

export const root = resolve(import.meta.dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };

export async function startServer() {
    const server = createServer(async (req, res) => {
        const file = resolveFile(root, req.url);
        if (!file) return res.writeHead(403).end();
        try {
            const body = await readFile(file);
            res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' }).end(body);
        } catch {
            res.writeHead(404).end();
        }
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    return { server, origin: `http://127.0.0.1:${server.address().port}` };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
    const { server } = await startServer();
    console.log(`listening on port ${server.address().port}`);
}
