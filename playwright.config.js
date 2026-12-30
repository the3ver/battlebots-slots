import { defineConfig, devices } from '@playwright/test';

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
    projects: [
        {
            name: 'chromium',
            use: { ...devices['Desktop Chrome'] },
        },
    ],
    // Eigener Server je Lauf, aus diesem Checkout, auf freiem Port. Er meldet seine Adresse,
    // Playwright legt sie in E2E_ORIGIN ab; die Worker lesen die Config danach erneut.
    // Ohne `port`/`url` kann Playwright keinen fremden Server mitbenutzen.
    webServer: {
        command: 'node scripts/static-server.mjs',
        wait: { stdout: /listening on (?<e2e_origin>http:\/\/\S+)/ },
        timeout: 30000,
    },
});
