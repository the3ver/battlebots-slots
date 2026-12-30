import { test, expect } from '@playwright/test';
import { CURRENT_VERSION } from '../js/config/version.js';

test.describe('Game Save & Load Flow', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/');
        await page.evaluate(version => {
            localStorage.clear();
            localStorage.setItem('roboArena_lastSeenVersion', version);
        }, CURRENT_VERSION);

        await page.reload();
    });


    test('should save game and reload it from localStorage', async ({ page }) => {
        // 1. Buy an item
        const buyButton = page.locator('#market-items .card button:not([disabled])').first();
        await buyButton.click();
        await page.click('#confirm-buy-btn');

        const creditsAfterBuy = parseInt(await page.locator('#player-credits').innerText(), 10);

        // 2. Click Save Game button
        await page.click('#save-game-btn');

        const toast = page.locator('#toast');
        await expect(toast).toContainText('Spiel gespeichert');

        // 3. Reload page and accept load dialog
        page.on('dialog', async dialog => {
            if (dialog.message().includes('gespeicherter Spielstand')) {
                await dialog.accept();
            }
        });

        await page.reload();

        // 4. Verify workshop view opened and credits preserved
        const creditsAfterReload = parseInt(await page.locator('#player-credits').innerText(), 10);
        expect(creditsAfterReload).toBe(creditsAfterBuy);

        const workshopView = page.locator('#workshop-view');
        await expect(workshopView).toHaveClass(/active-view/);

        // 5. Verify inventory has the bought item
        const inventoryCards = page.locator('#inventory-items .card');
        await expect(inventoryCards).toHaveCount(1);
    });
});
