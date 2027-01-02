import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { statSync, rmSync } from 'node:fs';

test('npm run proof erzeugt Screenshot nach Klickfolge', () => {
    expect(false).toBe(true); // absichtlich kaputter Test fuer CI-Nachweis (wird per Revert zurueckgenommen)
    const out = 'proof/e2e-proof-check.png';
    rmSync(out, { force: true });
    const log = execFileSync('node', ['scripts/proof.mjs', '/', '--click', '#confirm-whats-new-btn', '--click', '#nav-market', '--name', 'e2e-proof-check'], { encoding: 'utf8' });
    expect(log).toContain('click: #nav-market');
    expect(log).not.toContain('pageerror');
    expect(statSync(out).size).toBeGreaterThan(10_000);
    rmSync(out);
});
