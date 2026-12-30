import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { CURRENT_VERSION } from '../js/config/version.js';
import { CURRENT_VERSION as RE_EXPORTED } from '../js/config/constants.js';
import { CHANGELOG_HISTORY } from '../js/data/changelog.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

describe('Version', () => {
    it('is identical in package.json, package-lock.json, version.js and the top changelog entry', () => {
        const lock = JSON.parse(read('package-lock.json'));
        expect(JSON.parse(read('package.json')).version).toBe(CURRENT_VERSION);
        expect(lock.version).toBe(CURRENT_VERSION);
        expect(lock.packages[''].version).toBe(CURRENT_VERSION);
        expect(CHANGELOG_HISTORY[0].version).toBe(CURRENT_VERSION);
        expect(RE_EXPORTED).toBe(CURRENT_VERSION);
    });

    it('is not hard-coded in index.html, README or the e2e specs', () => {
        const files = ['index.html', 'README.md', ...readdirSync(new URL('../e2e', import.meta.url)).map(f => `e2e/${f}`)];
        expect(files.filter(f => read(f).includes(CURRENT_VERSION))).toEqual([]);
    });

    it('has no version label of any release in index.html or README', () => {
        expect(['index.html', 'README.md'].filter(f => /\bv\d+\.\d+\.\d+/.test(read(f)))).toEqual([]);
    });
});
