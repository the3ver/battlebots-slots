// Reine Hilfsfunktionen für scripts/proof.mjs (ohne Browser testbar).
import { join, normalize } from 'node:path';

export function parseArgs(args) {
    let path = '/';
    let name = 'proof';
    const clicks = [];
    const value = (i) => {
        const v = args[i + 1];
        if (v === undefined || v.startsWith('--')) throw new Error(`${args[i]} braucht einen Wert`);
        return v;
    };
    for (let i = 0; i < args.length; i++) {
        if (args[i] === '--click') clicks.push(value(i++));
        else if (args[i] === '--name') name = value(i++);
        else if (args[i].startsWith('--')) throw new Error(`unbekanntes Flag ${args[i]}`);
        else path = args[i];
    }
    return { path, name, clicks };
}

// Liefert den Dateipfad unter root oder null bei ungültiger oder fremder URL.
export function resolveFile(root, reqUrl) {
    let urlPath;
    try {
        urlPath = decodeURIComponent(new URL(reqUrl, 'http://x').pathname);
    } catch {
        return null;
    }
    const file = join(root, normalize(urlPath.endsWith('/') ? urlPath + 'index.html' : urlPath));
    return file.startsWith(root) ? file : null;
}
