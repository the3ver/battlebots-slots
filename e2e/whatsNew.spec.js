import { test, expect } from '@playwright/test';
import { CURRENT_VERSION } from '../js/config/version.js';

test.describe('Whats New / Changelog Flow', () => {
    test('should automatically open Whats New modal on fresh visit with unread version', async ({ page }) => {
        await page.goto('/');
        await page.evaluate(() => localStorage.clear());
        await page.reload();

        const modal = page.locator('#whats-new-modal');
        await expect(modal).toBeVisible();
        await expect(modal).toContainText("WAS GIBT'S NEUES?");
        await expect(modal).toContainText(`v${CURRENT_VERSION}`);
        await expect(page.locator('#app-version')).toHaveText(`v${CURRENT_VERSION}`);

        // Click "Verstanden & Weiterspielen"
        const confirmBtn = page.locator('#confirm-whats-new-btn');
        await expect(confirmBtn).toBeVisible();
        await confirmBtn.click();

        // Modal should hide
        await expect(modal).toBeHidden();

        // Verify version was recorded in localStorage
        const storedVersion = await page.evaluate(() => localStorage.getItem('roboArena_lastSeenVersion'));
        expect(storedVersion).toBe(CURRENT_VERSION);

        // Reload page - modal should NOT open automatically anymore
        await page.reload();
        await expect(modal).toBeHidden();
    });

    test('should allow manually opening and closing Whats New modal via header version button', async ({ page }) => {
        await page.goto('/');
        await page.evaluate(version => {
            localStorage.clear();
            localStorage.setItem('roboArena_lastSeenVersion', version);
        }, CURRENT_VERSION);
        await page.reload();

        const modal = page.locator('#whats-new-modal');
        await expect(modal).toBeHidden();

        // Click header version button
        const versionBtn = page.locator('#whats-new-btn');
        await expect(versionBtn).toBeVisible();
        await versionBtn.click();

        // Modal should open
        await expect(modal).toBeVisible();
        await expect(modal).toContainText("WAS GIBT'S NEUES?");

        // Click close (X) button
        const closeBtn = page.locator('#close-whats-new-btn');
        await closeBtn.click();
        await expect(modal).toBeHidden();
    });

    test('should toggle older versions accordion inside Whats New modal', async ({ page }) => {
        await page.goto('/');
        await page.evaluate(version => {
            localStorage.clear();
            localStorage.setItem('roboArena_lastSeenVersion', version);
        }, CURRENT_VERSION);
        await page.reload();

        // Open modal
        await page.click('#whats-new-btn');

        const olderBtn = page.locator('#toggle-older-versions-btn');
        const olderContainer = page.locator('#older-versions-container');

        await expect(olderBtn).toBeVisible();
        await expect(olderContainer).toBeHidden();

        // Click accordion toggle
        await olderBtn.click();
        await expect(olderContainer).toBeVisible();
        await expect(olderContainer).toContainText('v1.2.0');
        await expect(olderContainer).toContainText('v1.1.0');
        await expect(olderContainer).toContainText('v1.0.0');

        // Click again to hide
        await olderBtn.click();
        await expect(olderContainer).toBeHidden();
    });
});

