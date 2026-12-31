import { test, expect } from '@playwright/test';
import { CURRENT_VERSION } from '../js/config/version.js';

test.describe('Workshop & Inventory Flow', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/');
        await page.evaluate(() => {
            localStorage.clear();
        });
        await page.evaluate(version => localStorage.setItem('roboArena_lastSeenVersion', version), CURRENT_VERSION);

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

        // Sell the item via custom confirmation dialog
        const sellBtn = page.locator('#inventory-items .card button.btn-sell').first();
        await sellBtn.click();
        await expect(page.locator('[data-app-dialog="confirm"]')).toBeVisible();
        await page.click('[data-dialog-action="confirm"]');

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

// Fünf Teile mit Set-Namen, alle beschädigt: die höchsten Karten, die die Werkstatt zeigen kann
const damagedSetRobot = () => {
    const part = (robotSlot, id) => ({
        id, instanceId: `test-${robotSlot}`, name: {
            wpn018: 'Vampirzähne', arm014: 'Vampirumhang', leg014: 'Fledermausflügel', pwr013: 'Stählerner Blutspender'
        }[id],
        type: { wpn018: 'Waffe', arm014: 'Panzerung', leg014: 'Antrieb', pwr013: 'Energie' }[id],
        slot: (robotSlot === 'L-Arm' || robotSlot === 'R-Arm') ? 'Arm' : robotSlot,
        cost: 100, rarity: 'selten', stats: { hp: 500 }, currentHP: 1,
        setName: 'Waffen des Blutsaugers',
    });
    return {
        'L-Arm': part('L-Arm', 'wpn018'),
        'R-Arm': part('R-Arm', 'wpn018'),
        'Rumpf': part('Rumpf', 'arm014'),
        'Beine': part('Beine', 'leg014'),
        'Energie': part('Energie', 'pwr013'),
    };
};

for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    test(`robot slots do not overlap at ${viewport.width}x${viewport.height}`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.goto('/');
        await page.evaluate(({ robot, version }) => {
            localStorage.setItem('roboArena_lastSeenVersion', version);
            localStorage.setItem('roboArenaSave_v1', JSON.stringify({ credits: 9999, inventory: [], tools: [], robot }));
        }, { robot: damagedSetRobot(), version: CURRENT_VERSION });
        await page.reload();
        await page.click('#nav-workshop');
        await expect(page.locator('#robot-slots-visual .btn-repair')).toHaveCount(5);

        const problems = await page.evaluate(() => {
            const container = document.getElementById('robot-slots-visual').getBoundingClientRect();
            const boxes = [...document.querySelectorAll('.slot-wrapper')].flatMap(slot =>
                ['.slot-circle', '.slot-name-label', '.card'].map(part => ({
                    slot: slot.id, part, r: slot.querySelector(part).getBoundingClientRect(),
                })));
            const found = [];
            for (const [i, a] of boxes.entries()) {
                if (a.r.left < container.left || a.r.right > container.right || a.r.top < container.top || a.r.bottom > container.bottom) {
                    found.push(`${a.slot} ${a.part} ragt aus dem Container`);
                }
                for (const b of boxes.slice(i + 1)) {
                    if (a.slot !== b.slot && a.r.left < b.r.right && b.r.left < a.r.right && a.r.top < b.r.bottom && b.r.top < a.r.bottom) {
                        found.push(`${a.slot} ${a.part} überschneidet ${b.slot} ${b.part}`);
                    }
                }
            }
            return found;
        });
        expect(problems).toEqual([]);
    });
}
