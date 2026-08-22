import { test, expect } from '@playwright/test';

test.describe('Workshop & Inventory Flow', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/');
        await page.evaluate(() => {
            localStorage.clear();
            localStorage.setItem('roboArena_lastSeenVersion', '1.3.0');
        });

        await page.reload();
    });


    test('should show empty inventory message initially in workshop', async ({ page }) => {
        await page.click('#nav-workshop');

        const workshopView = page.locator('#workshop-view');
        await expect(workshopView).toHaveClass(/active-view/);

        const inventoryItems = page.locator('#inventory-items');
        await expect(inventoryItems).toContainText('Dein Inventar ist leer');

        const silhouette = page.locator('.robot-silhouette-svg');
        await expect(silhouette).toBeVisible();
    });

    test('should buy item, view in inventory, equip it and unequip it', async ({ page }) => {
        // 1. Buy item on market
        const buyButton = page.locator('#market-items .card button:not([disabled])').first();
        await buyButton.click();
        await page.click('#confirm-buy-btn');

        // 2. Go to workshop
        await page.click('#nav-workshop');

        // 3. Verify item is in inventory
        const inventoryCard = page.locator('#inventory-items .card').first();
        await expect(inventoryCard).toBeVisible();

        const equipBtn = inventoryCard.locator('button.btn-equip');
        await expect(equipBtn).toBeVisible();

        // 4. Equip the item
        await equipBtn.click();

        // 5. Inventory should now be empty
        await expect(page.locator('#inventory-items')).toContainText('Dein Inventar ist leer');

        // 6. Robot slots should contain an unequip button
        const unequipBtn = page.locator('#robot-slots-visual .btn-unequip').first();
        await expect(unequipBtn).toBeVisible();

        // 7. Click unequip
        await unequipBtn.click();

        // 8. Item should be back in inventory
        await expect(page.locator('#inventory-items .card')).toHaveCount(1);
    });

    test('should allow selling an item from inventory', async ({ page }) => {
        // Buy item on market
        const buyButton = page.locator('#market-items .card button:not([disabled])').first();
        await buyButton.click();
        await page.click('#confirm-buy-btn');

        const creditsAfterBuy = parseInt(await page.locator('#player-credits').innerText(), 10);

        // Go to workshop
        await page.click('#nav-workshop');

        // Accept confirm dialog when selling
        page.on('dialog', async dialog => {
            await dialog.accept();
        });

        // Sell the item
        const sellBtn = page.locator('#inventory-items .card button.btn-sell').first();
        await sellBtn.click();

        // Credits should increase and inventory empty
        const creditsAfterSell = parseInt(await page.locator('#player-credits').innerText(), 10);
        expect(creditsAfterSell).toBeGreaterThan(creditsAfterBuy);
        await expect(page.locator('#inventory-items')).toContainText('Dein Inventar ist leer');
    });

    test('should support quick equip all and unequip all actions', async ({ page }) => {
        // Buy an item on market
        const buyButton = page.locator('#market-items .card button:not([disabled])').first();
        await buyButton.click();
        await page.click('#confirm-buy-btn');

        // Go to workshop
        await page.click('#nav-workshop');

        // Click "Alles ausrüsten"
        await page.click('#equip-all-btn');
        await expect(page.locator('#inventory-items')).toContainText('Dein Inventar ist leer');
        await expect(page.locator('#robot-slots-visual .btn-unequip')).toHaveCount(1);

        // Click "Alles ablegen"
        await page.click('#unequip-all-btn');
        await expect(page.locator('#inventory-items .card')).toHaveCount(1);
        await expect(page.locator('#robot-slots-visual .btn-unequip')).toHaveCount(0);
    });
});
