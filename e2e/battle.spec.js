import { test, expect } from '@playwright/test';
import { CURRENT_VERSION } from '../js/config/version.js';

test.describe('Arena & Combat Flow', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/');
        await page.evaluate(version => {
            localStorage.clear();
            localStorage.setItem('roboArena_lastSeenVersion', version);
        }, CURRENT_VERSION);

        await page.reload();
    });


    test('should prevent starting battle when robot has no parts', async ({ page }) => {
        await page.click('#nav-arena');
        await expect(page.locator('[data-app-dialog="confirm"]')).toBeVisible();
        await page.click('[data-dialog-action="confirm"]');

        // Should show toast warning and redirect to workshop
        await expect(page.locator('#toast')).toBeVisible();
        await expect(page.locator('#toast')).toContainText('Du kannst nicht ohne Teile kämpfen');
        const workshopView = page.locator('#workshop-view');
        await expect(workshopView).toHaveClass(/active-view/);
    });

    test('should start battle, render arena, and allow player attack', async ({ page }) => {
        // Fester Zufall und angehaltene Uhr: Der Markt bietet eine bezahlbare Waffe, und der Kampf
        // läuft nur, wenn der Test die Zeit weiterstellt.
        await page.addInitScript(() => {
            let seed = 42;
            Math.random = () => {
                seed = (seed * 48271) % 2147483647;
                return seed / 2147483647;
            };
        });
        await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
        await page.reload();
        await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));

        // 1. Select Waffen filter and buy an affordable weapon
        await page.click('#market-filter-chips button:has-text("Waffen")');
        const buyButton = page.locator('#market-items .card button:not([disabled])').first();
        await buyButton.click();
        await page.click('#confirm-buy-btn');

        // 2. Equip in workshop
        await page.click('#nav-workshop');
        await page.click('#inventory-items .card button.btn-equip');

        // 3. Enter arena via custom confirmation dialog
        await page.click('#nav-arena');
        await expect(page.locator('[data-app-dialog="confirm"]')).toBeVisible();
        await page.click('[data-dialog-action="confirm"]');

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

        // 7. Run the countdown (4 s) and the first 100 ms of the battle
        await page.clock.runFor(4100);
        await expect(countdownOverlay).toBeHidden();

        // 8. Verify arena container, energy bars, and strictly 5 slot cards per bot
        await expect(page.locator('#player-energy-bar')).toBeVisible();
        await expect(page.locator('#opponent-energy-bar')).toBeVisible();
        await expect(page.locator('#player-robot-parts .card')).toHaveCount(5);
        await expect(page.locator('#opponent-robot-parts .card')).toHaveCount(5);

        // 9. Attack, then the weapon is on cooldown
        const attackButton = page.locator('button[data-action="player-attack"]');
        await attackButton.click();
        await page.clock.runFor(100);
        await expect(attackButton).toBeDisabled();

        // 10. Surrender (2-tap confirmation without browser dialog, >= 400ms delay)
        const battleResultModal = page.locator('#battle-result-modal');
        await expect(battleResultModal).toBeHidden();
        await page.click('#arena-surrender-btn');
        await expect(battleResultModal).toBeHidden();
        await page.clock.runFor(450);
        await page.click('#arena-surrender-btn');
        await expect(battleResultModal).toBeVisible();
        await expect(page.locator('#battle-result-title')).toContainText('Notausstieg');
        await page.click('#battle-result-close-btn');
        await expect(page.locator('#workshop-view')).toHaveClass(/active-view/);
    });
});
