// Reine Hilfsfunktionen für scripts/proof.mjs (ohne Browser testbar).
import { join, normalize } from 'node:path';

export function parseArgs(args) {
    let path = '/';
    let name = 'proof';
    const clicks = [];
    for (let i = 0; i < args.length; i++) {
        if (args[i] === '--click') clicks.push(args[++i]);
        else if (args[i] === '--name') name = args[++i];
        else path = args[i];
    }
    return { path, name, clicks };
}

// Liefert den Dateipfad unter root oder null, wenn die URL root verlässt.
export function resolveFile(root, reqUrl) {
    const urlPath = decodeURIComponent(new URL(reqUrl, 'http://x').pathname);
    const file = join(root, normalize(urlPath.endsWith('/') ? urlPath + 'index.html' : urlPath));
    return file.startsWith(root) ? file : null;
}
