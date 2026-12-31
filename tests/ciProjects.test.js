import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// Ganze Kommentarzeilen zählen nicht: Ein auskommentierter Job oder ein Projekt läuft nicht.
const read = (path, comment) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
    .split('\n')
    .filter((line) => !comment.test(line))
    .join('\n');
const unique = (matches) => [...new Set([...matches].map((m) => m[1]))].sort();

const config = read('playwright.config.js', /^\s*(\/\/|\/\*|\*)/);
const workflow = read('.github/workflows/ci.yml', /^\s*#/);
const PROJECT_FLAG = /--project[= ]["']?([\w-]+)/g;

// Job-Name -> Text des Jobs
const jobs = Object.fromEntries(workflow.split(/^jobs:$/m)[1]
    .split(/^ {2}(?=[\w-]+:$)/m)
    .slice(1)
    .map((block) => [block.slice(0, block.indexOf(':')), block]));

// Als Text gelesen: Die Config legt firefox-3d nur an, wenn Firefox auf diesem Rechner installiert ist.
describe('CI und Playwright-Projekte', () => {
    it('ci.yml fährt genau die Projekte aus playwright.config.js', () => {
        const configured = unique(config.matchAll(/\bname:\s*["']([^"']+)["']/g));
        expect(configured.length).toBeGreaterThan(0);
        expect(unique(workflow.matchAll(PROJECT_FLAG))).toEqual(configured);
    });

    it('der Pflicht-Job "test" wartet auf jeden Projekt-Job', () => {
        const projectJobs = Object.keys(jobs).filter((name) => jobs[name].match(PROJECT_FLAG)).sort();
        const needs = jobs.test?.match(/^\s*needs:\s*\[([^\]]*)\]/m)?.[1].split(',').map((n) => n.trim()) ?? [];
        expect(projectJobs.length).toBeGreaterThan(0);
        expect(needs.sort()).toEqual(expect.arrayContaining(projectJobs));
    });
});
