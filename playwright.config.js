import { existsSync } from 'node:fs';
import { defineConfig, devices, firefox } from '@playwright/test';

const hasFirefox = existsSync(firefox.executablePath());
const hasDisplay = process.platform !== 'linux' || Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);

const projects = [
    {
        name: 'chromium',
        use: { ...devices['Desktop Chrome'] },
    },
];

// 3D-Specs zusätzlich in Firefox prüfen, sobald Firefox (und unter Linux ein Display/xvfb) verfügbar ist.
// So bleibt CI ohne installiertes Firefox grün, bis .github/workflows/ci.yml erweitert wird.
if (hasFirefox && hasDisplay) {
    projects.push({
        name: 'firefox-3d',
        testMatch: /(flicker|modelle|partModels3d|diag)\.spec\.js$/,
        // Software-WebGL auf dem CI-Runner: ein Elementfoto von modelle.html dauert 5 bis 7 s,
        // modelle.spec.js:33 braucht damit 32 bis 34 s.
        timeout: 90_000,
        use: { ...devices['Desktop Firefox'] },
    });
}

export default defineConfig({
    testDir: './e2e',
    fullyParallel: false,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 1 : 0,
    workers: 1,
    reporter: 'list',
    use: {
        baseURL: process.env.E2E_ORIGIN,
        trace: 'on-first-retry',
    },
    projects,
    // Eigener Server je Lauf, aus diesem Checkout, auf freiem Port. Er meldet seine Adresse,
    // Playwright legt sie in E2E_ORIGIN ab; die Worker lesen die Config danach erneut.
    // Ohne `port`/`url` kann Playwright keinen fremden Server mitbenutzen.
    webServer: {
        command: 'node scripts/static-server.mjs',
        wait: { stdout: /listening on (?<e2e_origin>http:\/\/\S+)/ },
        timeout: 30000,
    },
});
