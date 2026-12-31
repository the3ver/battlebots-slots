import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const unique = (matches) => [...new Set([...matches].map((m) => m[1]))].sort();

// Als Text gelesen: Die Config legt firefox-3d nur an, wenn Firefox auf diesem Rechner installiert ist.
describe('CI und Playwright-Projekte', () => {
    it('ci.yml fährt genau die Projekte aus playwright.config.js', () => {
        const configured = unique(read('playwright.config.js').matchAll(/\bname:\s*'([^']+)'/g));
        const inCi = unique(read('.github/workflows/ci.yml').matchAll(/--project[= ]([\w-]+)/g));
        expect(configured.length).toBeGreaterThan(0);
        expect(inCi).toEqual(configured);
    });
});
