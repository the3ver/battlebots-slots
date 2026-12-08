import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { parseArgs, resolveFile } from '../scripts/proof-lib.mjs';

describe('proof parseArgs', () => {
    it('liest Pfad, Klickfolge und Namen', () => {
        expect(parseArgs(['/', '--click', '#a', '--click', '#b', '--name', 'x']))
            .toEqual({ path: '/', name: 'x', clicks: ['#a', '#b'] });
    });

    it('bricht ab, wenn einem Flag der Wert fehlt', () => {
        expect(() => parseArgs(['--click'])).toThrow(/--click/);
        expect(() => parseArgs(['--name'])).toThrow(/--name/);
        expect(() => parseArgs(['--click', '--name', 'x'])).toThrow(/--click/);
    });

    it('bricht bei unbekanntem Flag ab', () => {
        expect(() => parseArgs(['--foo'])).toThrow(/--foo/);
    });
});

describe('proof resolveFile', () => {
    const root = '/srv/game';

    it('löst Dateien unter root auf, / auf index.html', () => {
        expect(resolveFile(root, '/')).toBe(join(root, 'index.html'));
        expect(resolveFile(root, '/js/main.js')).toBe(join(root, 'js/main.js'));
    });

    it('bleibt bei Traversal-Versuchen unter root', () => {
        expect(resolveFile(root, '/..%2f..%2fgame-secret/x.txt')).toBe(join(root, 'game-secret/x.txt'));
    });

    it('lehnt ungültiges URI-Encoding ab statt zu werfen', () => {
        expect(resolveFile(root, '/%E0%A4%A')).toBeNull();
    });
});
