import { test, expect } from '@playwright/test';

test.describe('Arena & Combat Flow', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/');
        await page.evaluate(() => {
            localStorage.clear();
            localStorage.setItem('roboArena_lastSeenVersion', '1.3.4');
        });

        await page.reload();
    });


    test('should prevent starting battle when robot has no parts', async ({ page }) => {
        let alertMessage = '';
        page.on('dialog', async dialog => {
            alertMessage = dialog.message();
            await dialog.accept();
        });

        await page.click('#nav-arena');

        // Should alert and redirect to workshop
        expect(alertMessage).toContain('Du kannst nicht ohne Teile kämpfen');
        const workshopView = page.locator('#workshop-view');
        await expect(workshopView).toHaveClass(/active-view/);
    });

    test('should start battle, render arena, and allow player attack', async ({ page }) => {
        // 1. Select Waffen filter and buy an affordable weapon
        await page.click('#market-filter-chips button:has-text("Waffen")');
        const buyButton = page.locator('#market-items .card button:not([disabled])').first();
        await buyButton.click();
        await page.click('#confirm-buy-btn');

        // 2. Equip in workshop
        await page.click('#nav-workshop');
        await page.click('#inventory-items .card button.btn-equip');

        // 3. Accept confirmation dialog when entering arena
        page.on('dialog', async dialog => {
            await dialog.accept();
        });

        // 4. Enter arena
        await page.click('#nav-arena');

        const arenaView = page.locator('#arena-view');
        await expect(arenaView).toHaveClass(/active-view/);

        // 5. Verify countdown overlay is initially visible
        const countdownOverlay = page.locator('#arena-countdown-overlay');
        await expect(countdownOverlay).toBeVisible();
        await expect(page.locator('#countdown-number')).toBeVisible();

        // 6. Verify navigation to market/workshop is disabled during countdown and active battle
        const marketNav = page.locator('#nav-market');
        const workshopNav = page.locator('#nav-workshop');
        await expect(marketNav).toBeDisabled();
        await expect(workshopNav).toBeDisabled();

        // 7. Wait for countdown to finish and overlay to hide
        await expect(countdownOverlay).toBeHidden({ timeout: 6000 });

        // 8. Verify arena container, energy bars, and strictly 5 slot cards per bot
        await expect(page.locator('#player-energy-bar')).toBeVisible();
        await expect(page.locator('#opponent-energy-bar')).toBeVisible();
        await expect(page.locator('#player-robot-parts .card')).toHaveCount(5);
        await expect(page.locator('#opponent-robot-parts .card')).toHaveCount(5);

        // 7. If player equipped a weapon, attack button should be available
        const attackButton = page.locator('button[data-action="player-attack"]').first();
        if (await attackButton.count() > 0) {
            await expect(attackButton).toBeVisible();
            await attackButton.click();
            await expect(page.locator('#arena-container')).toBeVisible();
        }

        // 8. If battle is still running, click surrender; otherwise modal is already visible
        const battleResultModal = page.locator('#battle-result-modal');
        const surrenderBtn = page.locator('#arena-surrender-btn');
        if (await battleResultModal.isHidden()) {
            await expect(surrenderBtn).toBeVisible();
            await surrenderBtn.click();
        }

        await expect(battleResultModal).toBeVisible();
        await page.click('#battle-result-close-btn');
        await expect(page.locator('#workshop-view')).toHaveClass(/active-view/);
    });
});
