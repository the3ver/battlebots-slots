import { test, expect } from '@playwright/test';
import { CURRENT_VERSION } from '../js/config/version.js';

test.describe('Market View & Purchasing Flow', () => {
    test.beforeEach(async ({ page }) => {
        // Clear local storage before each test to start fresh
        await page.goto('/');
        await page.evaluate(version => {
            localStorage.clear();
            localStorage.setItem('roboArena_lastSeenVersion', version);
        }, CURRENT_VERSION);

        await page.reload();
    });


    test('should load market view by default with 100 initial credits', async ({ page }) => {
        const creditsEl = page.locator('#player-credits');
        await expect(creditsEl).toHaveText('100');

        const marketView = page.locator('#market-view');
        await expect(marketView).toHaveClass(/active-view/);

        const marketCards = page.locator('#market-items .card');
        await expect(marketCards).toHaveCount(6);

        // Filter chips should be rendered
        const filterChips = page.locator('#market-filter-chips .filter-chip');
        await expect(filterChips).not.toHaveCount(0);
        await expect(filterChips.first()).toHaveClass(/active/);
    });

    test('should filter market items by clicking category filter chips', async ({ page }) => {
        const filterChips = page.locator('#market-filter-chips .filter-chip');
        const count = await filterChips.count();

        if (count > 1) {
            // Click the second category chip (e.g. 'Waffen' or 'Panzerung')
            const secondChip = filterChips.nth(1);
            await secondChip.click();
            await expect(secondChip).toHaveClass(/active/);

            // Filtered count should match
            const cardsAfterFilter = page.locator('#market-items .card');
            const filteredCount = await cardsAfterFilter.count();
            expect(filteredCount).toBeGreaterThan(0);

            // Click back to 'Alle'
            const allChip = filterChips.first();
            await allChip.click();
            await expect(allChip).toHaveClass(/active/);
            await expect(page.locator('#market-items .card')).toHaveCount(6);
        }
    });

    test('should open purchase modal and successfully buy an affordable item', async ({ page }) => {
        // Find the first enabled buy button in the market
        const buyButton = page.locator('#market-items .card button:not([disabled])').first();
        await expect(buyButton).toBeVisible();

        // Click buy to open confirmation modal
        await buyButton.click();

        const modal = page.locator('#confirm-buy-modal');
        await expect(modal).toBeVisible();
        await expect(modal).not.toHaveClass(/hidden/);

        // Confirm purchase
        const confirmBtn = page.locator('#confirm-buy-btn');
        await confirmBtn.click();

        // Modal should close
        await expect(modal).toHaveClass(/hidden/);

        // Credits should be less than initial 100
        const creditsText = await page.locator('#player-credits').innerText();
        const credits = parseInt(creditsText, 10);
        expect(credits).toBeLessThan(100);

        // Toast notification should show up
        const toast = page.locator('#toast');
        await expect(toast).toBeVisible();
        await expect(toast).toContainText('gekauft');
    });

    test('should allow cancelling the purchase modal', async ({ page }) => {
        const buyButton = page.locator('#market-items .card button:not([disabled])').first();
        await buyButton.click();

        const modal = page.locator('#confirm-buy-modal');
        await expect(modal).not.toHaveClass(/hidden/);

        const cancelBtn = page.locator('#cancel-buy-btn');
        await cancelBtn.click();

        await expect(modal).toHaveClass(/hidden/);
        await expect(page.locator('#player-credits')).toHaveText('100');
    });
});
