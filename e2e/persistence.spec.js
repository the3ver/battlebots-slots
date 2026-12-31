import { test, expect } from '@playwright/test';
import { CURRENT_VERSION } from '../js/config/version.js';

const VIEWPORTS = [
    { name: '390x844', width: 390, height: 844 },
    { name: '1280x800', width: 1280, height: 800 },
];

async function initCleanPage(page, viewport) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto('/');
    await page.evaluate((version) => {
        localStorage.clear();
        localStorage.setItem('roboArena_lastSeenVersion', version);
    }, CURRENT_VERSION);
    await page.reload();
}

for (const viewport of VIEWPORTS) {
    test.describe(`Auto-Save & Eigene Dialoge (${viewport.name})`, () => {
        test('Kauf wird automatisch gespeichert, neu laden stellt Stand ohne Rückfrage her, Neues Spiel fragt nach', async ({ page }) => {
            const browserDialogs = [];
            page.on('dialog', async (d) => {
                browserDialogs.push(d.message());
                await d.dismiss();
            });

            await initCleanPage(page, viewport);

            // Speichern-Knopf ist entfernt, Neues-Spiel-Knopf ist mit Beschriftung und >=44px Tippfläche sichtbar
            await expect(page.locator('#save-game-btn')).toHaveCount(0);
            const newGameBtn = page.locator('#new-game-btn');
            await expect(newGameBtn).toBeVisible();
            const visibleNewGameLabel = (await newGameBtn.innerText()).trim();
            expect(visibleNewGameLabel).toMatch(viewport.width < 768 ? /^Neu$/i : /^Neues Spiel$/i);
            const newGameBox = await newGameBtn.boundingBox();
            expect(newGameBox.width).toBeGreaterThanOrEqual(44);
            expect(newGameBox.height).toBeGreaterThanOrEqual(44);
            const headerBox = await page.locator('header.hud-header').boundingBox();
            expect(headerBox.height).toBeLessThanOrEqual(viewport.width < 768 ? 205 : 84);

            // 1. Gegenstand kaufen -> automatisch gespeichert
            const buyButton = page.locator('#market-items .card button:not([disabled])').first();
            await buyButton.click();
            await expect(page.locator('#confirm-buy-modal')).toBeVisible();
            await page.click('#confirm-buy-btn');

            const creditsAfterBuy = parseInt(await page.locator('#player-credits').innerText(), 10);
            expect(creditsAfterBuy).toBeLessThan(100);

            // 2. Neu laden -> Stand ist ohne Rückfrage direkt da
            await page.reload();
            await expect(page.locator('[data-app-dialog]')).toHaveCount(0);
            await expect(page.locator('#workshop-view')).toHaveClass(/active-view/);
            await expect(page.locator('#player-credits')).toHaveText(String(creditsAfterBuy));
            await expect(page.locator('#inventory-items .card')).toHaveCount(1);

            // 3. "Neues Spiel" fragt vorher nach -> Abbrechen behält Stand
            await page.click('#new-game-btn');
            const newGameDialog = page.locator('[data-app-dialog="confirm"]');
            await expect(newGameDialog).toBeVisible();
            await page.click('[data-dialog-action="cancel"]');
            await expect(newGameDialog).toHaveCount(0);
            await expect(page.locator('#player-credits')).toHaveText(String(creditsAfterBuy));

            // 4. "Neues Spiel" bestätigen -> löscht Stand und startet neu
            await page.click('#new-game-btn');
            await expect(newGameDialog).toBeVisible();
            await page.click('[data-dialog-action="confirm"]');
            await expect(page.locator('#player-credits')).toHaveText('100');
            await expect(page.locator('#market-view')).toHaveClass(/active-view/);
            const savedAfterReset = await page.evaluate(() => localStorage.getItem('roboArenaSave_v1'));
            expect(savedAfterReset).toBeNull();
            expect(browserDialogs).toEqual([]);
        });

        test('Defekter Spielstand: Abbrechen schützt localStorage auch bei Kauf, Neues Spiel schaltet Speichern wieder ein', async ({ page }) => {
            await initCleanPage(page, viewport);
            await page.evaluate(() => {
                localStorage.setItem('roboArenaSave_v1', '{kaputt!!!');
            });

            await page.reload();

            // Dialog erklärt den defekten Stand inkl. Hinweis, dass nicht gespeichert wird; localStorage unverändert
            const dialog = page.locator('[data-app-dialog="confirm"]');
            await expect(dialog).toBeVisible();
            await expect(dialog).toContainText('beschädigt');
            await expect(dialog).toContainText('Es wird nicht gespeichert');

            const stillThereBeforeCancel = await page.evaluate(() => localStorage.getItem('roboArenaSave_v1'));
            expect(stillThereBeforeCancel).toBe('{kaputt!!!');

            // Touch-Größe >= 44px prüfen
            const btnBoxes = await dialog.locator('button').evaluateAll((btns) =>
                btns.map((b) => {
                    const r = b.getBoundingClientRect();
                    return { width: r.width, height: r.height };
                })
            );
            for (const box of btnBoxes) {
                expect(box.height).toBeGreaterThanOrEqual(44);
                expect(box.width).toBeGreaterThanOrEqual(44);
            }

            // Abbrechen ("Behalten") -> Einblendung "Es wird nicht gespeichert", defekter Stand bleibt erhalten
            await page.click('[data-dialog-action="cancel"]');
            await expect(dialog).toHaveCount(0);
            const toast = page.locator('#toast');
            await expect(toast).toBeVisible();
            await expect(toast).toContainText('Es wird nicht gespeichert');

            const stillThereAfterCancel = await page.evaluate(() => localStorage.getItem('roboArenaSave_v1'));
            expect(stillThereAfterCancel).toBe('{kaputt!!!');

            // Kaufen im Markt -> defekter Stand im localStorage darf NICHT überschrieben werden!
            await page.locator('#market-items .card button:not([disabled])').first().click();
            await expect(page.locator('#confirm-buy-modal')).toBeVisible();
            await page.click('#confirm-buy-btn');
            const creditsDuringPaused = parseInt(await page.locator('#player-credits').innerText(), 10);
            expect(creditsDuringPaused).toBeLessThan(100);

            const stillThereAfterBuy = await page.evaluate(() => localStorage.getItem('roboArenaSave_v1'));
            expect(stillThereAfterBuy).toBe('{kaputt!!!');

            // "Neues Spiel" bestätigen -> löscht defekten Stand und schaltet Auto-Save wieder ein
            await page.click('#new-game-btn');
            await expect(dialog).toBeVisible();
            await page.click('[data-dialog-action="confirm"]');
            await expect(dialog).toHaveCount(0);
            const afterConfirm = await page.evaluate(() => localStorage.getItem('roboArenaSave_v1'));
            expect(afterConfirm).toBeNull();
            await expect(page.locator('#player-credits')).toHaveText('100');

            // Jetzt kaufen -> wird gespeichert -> neu laden -> Stand ist da
            await page.locator('#market-items .card button:not([disabled])').first().click();
            await expect(page.locator('#confirm-buy-modal')).toBeVisible();
            await page.click('#confirm-buy-btn');
            const creditsAfterResumeBuy = parseInt(await page.locator('#player-credits').innerText(), 10);
            expect(creditsAfterResumeBuy).toBeLessThan(100);

            await page.reload();
            await expect(page.locator('[data-app-dialog]')).toHaveCount(0);
            await expect(page.locator('#workshop-view')).toHaveClass(/active-view/);
            await expect(page.locator('#player-credits')).toHaveText(String(creditsAfterResumeBuy));
            await expect(page.locator('#inventory-items .card')).toHaveCount(1);
        });

        test('Voller Speicher: einmal verständlich melden und weiterspielen', async ({ page }) => {
            await initCleanPage(page, viewport);

            // Speicher voll simulieren
            await page.evaluate(() => {
                Storage.prototype.setItem = function () {
                    throw new DOMException('QuotaExceededError', 'QuotaExceededError');
                };
            });

            // 1. Kauf löst Auto-Save aus -> schlägt fehl, einmal verständlich melden
            await page.locator('#market-items .card button:not([disabled])').first().click();
            await page.click('#confirm-buy-btn');

            const toast = page.locator('#toast');
            await expect(toast).toBeVisible();
            await expect(toast).toHaveAttribute('data-toast-tone', 'error');
            await expect(toast).toContainText('Speichern fehlgeschlagen');

            // 2. Weiterspielen funktioniert (Werkstatt, Ausrüsten) ohne erneute Fehlermeldung
            await page.click('#nav-workshop');
            await page.click('#inventory-items .card button.btn-equip');
            await expect(page.locator('#robot-slots-visual .btn-unequip')).toHaveCount(1);

            // Toast nicht erneut auf Fehler gesetzt (nachdem wir den ersten ausgeblendet haben)
            await page.evaluate(() => {
                document.getElementById('toast')?.classList.add('hidden');
            });
            await page.click('#robot-slots-visual .btn-unequip');
            await expect(page.locator('#inventory-items .card')).toHaveCount(1);
            await expect(toast).toBeHidden();
        });

        test('Doppeltipp während Dialog offen löst Kaufen, Verkaufen und Kämpfen nicht doppelt aus', async ({ page }) => {
            await initCleanPage(page, viewport);

            // 1. Kaufen: schneller Doppeltipp auf Bestätigen darf nur 1x kaufen
            const firstCard = page.locator('#market-items .card').filter({ has: page.locator('button:not([disabled])') }).first();
            await firstCard.locator('button').click();
            await expect(page.locator('#confirm-buy-modal')).toBeVisible();

            await page.evaluate(() => {
                const btn = document.getElementById('confirm-buy-btn');
                btn.click();
                btn.click();
            });

            await page.click('#nav-workshop');
            await expect(page.locator('#inventory-items .card')).toHaveCount(1);

            // 2. Verkaufen: Doppeltipp auf Verkaufen-Button öffnet nur 1 Dialog, Doppeltipp auf Bestätigen verkauft nur 1x
            const creditsBeforeSell = parseInt(await page.locator('#player-credits').innerText(), 10);
            await page.evaluate(() => {
                const sellBtn = document.querySelector('#inventory-items .card button.btn-sell');
                sellBtn.click();
                sellBtn.click();
            });
            await expect(page.locator('[data-app-dialog="confirm"]')).toHaveCount(1);

            await page.evaluate(() => {
                const confirmBtn = document.querySelector('[data-dialog-action="confirm"]');
                confirmBtn.click();
                confirmBtn.click();
            });
            await expect(page.locator('#inventory-items .card')).toHaveCount(0);
            const creditsAfterSell = parseInt(await page.locator('#player-credits').innerText(), 10);
            expect(creditsAfterSell).toBeGreaterThan(creditsBeforeSell);
            expect(creditsAfterSell).toBeLessThanOrEqual(100);

            // 3. Kämpfen: Doppeltipp auf Arena-Knopf öffnet nur 1 Dialog
            await page.evaluate(() => {
                const arenaBtn = document.getElementById('nav-arena');
                arenaBtn.click();
                arenaBtn.click();
            });
            await expect(page.locator('[data-app-dialog="confirm"]')).toHaveCount(1);
            await page.click('[data-dialog-action="cancel"]');
            await expect(page.locator('[data-app-dialog="confirm"]')).toHaveCount(0);
        });

        test('Tastaturbedienung: Fokus bleibt im Dialog (Tab), Escape bricht ab, Enter bestätigt, Fokus kehrt zurück', async ({ page }) => {
            await initCleanPage(page, viewport);

            // Trigger fokussieren und Neues-Spiel-Dialog öffnen
            await page.locator('#new-game-btn').focus();
            await page.keyboard.press('Enter');

            const dialog = page.locator('[data-app-dialog="confirm"] [role="dialog"]');
            await expect(dialog).toBeVisible();
            await expect(dialog).toHaveAttribute('aria-modal', 'true');

            // Tab / Shift+Tab bleibt innerhalb der Dialog-Buttons
            const initialFocusedAction = await page.evaluate(() => document.activeElement?.dataset?.dialogAction);
            expect(['confirm', 'cancel']).toContain(initialFocusedAction);

            await page.keyboard.press('Tab');
            const secondFocusedAction = await page.evaluate(() => document.activeElement?.dataset?.dialogAction);
            expect(['confirm', 'cancel']).toContain(secondFocusedAction);
            expect(secondFocusedAction).not.toBe(initialFocusedAction);

            await page.keyboard.press('Tab');
            const wrappedAction = await page.evaluate(() => document.activeElement?.dataset?.dialogAction);
            expect(wrappedAction).toBe(initialFocusedAction);

            // Escape schließt Dialog und gibt Fokus zurück an #new-game-btn
            await page.keyboard.press('Escape');
            await expect(dialog).toHaveCount(0);
            const focusedAfterEscape = await page.evaluate(() => document.activeElement?.id);
            expect(focusedAfterEscape).toBe('new-game-btn');

            // Kauf-Dialog mit Enter bestätigen
            const buyBtn = page.locator('#market-items .card button:not([disabled])').first();
            await buyBtn.click();
            await expect(page.locator('#confirm-buy-modal')).toBeVisible();
            await page.keyboard.press('Enter');
            await expect(page.locator('#confirm-buy-modal')).toHaveClass(/hidden/);
            const creditsAfterEnter = parseInt(await page.locator('#player-credits').innerText(), 10);
            expect(creditsAfterEnter).toBeLessThan(100);
        });

        test('Neu laden mitten im Kampf: Stand wie vor dem Kampf, keine Belohnung', async ({ page }) => {
            await page.setViewportSize({ width: viewport.width, height: viewport.height });
            await page.goto('/');
            const preBattleSave = {
                credits: 250,
                inventory: [],
                tools: [],
                robot: {
                    'L-Arm': {
                        id: 'wpn001',
                        instanceId: 'mid-battle-wpn',
                        name: 'Schrott-Klopfer',
                        type: 'Waffe',
                        slot: 'Arm',
                        category: 'Schlag',
                        cost: 20,
                        rarity: 'gewöhnlich',
                        stats: { damage: 10, cooldown: 2000, hp: 500 },
                        currentHP: 500,
                    },
                    'R-Arm': null,
                    'Rumpf': {
                        id: 'arm001',
                        instanceId: 'mid-battle-torso',
                        name: 'Rostige Stahlplatte',
                        type: 'Panzerung',
                        slot: 'Rumpf',
                        cost: 20,
                        rarity: 'gewöhnlich',
                        stats: { hp: 800 },
                        currentHP: 800,
                    },
                    'Beine': null,
                    'Energie': null,
                },
            };

            await page.evaluate(({ version, save }) => {
                localStorage.clear();
                localStorage.setItem('roboArena_lastSeenVersion', version);
                localStorage.setItem('roboArenaSave_v1', JSON.stringify(save));
            }, { version: CURRENT_VERSION, save: preBattleSave });

            await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
            await page.reload();
            await expect(page.locator('#workshop-view')).toHaveClass(/active-view/);

            // Kampf starten und Countdown durchlaufen + ein paar Sekunden kämpfen
            await page.click('#nav-arena');
            await page.click('[data-dialog-action="confirm"]');
            await expect(page.locator('#arena-view')).toHaveClass(/active-view/);
            await page.clock.runFor(4500);
            await page.clock.runFor(2500);

            // Mitten im Kampf neu laden
            await page.reload();
            await expect(page.locator('#workshop-view')).toHaveClass(/active-view/);
            await expect(page.locator('#player-credits')).toHaveText('250');

            // HP und Credits exakt wie vor dem Kampf, keine Belohnung
            const storedAfterReload = await page.evaluate(() => JSON.parse(localStorage.getItem('roboArenaSave_v1')));
            expect(storedAfterReload.credits).toBe(250);
            expect(storedAfterReload.robot['L-Arm'].currentHP).toBe(500);
            expect(storedAfterReload.robot['Rumpf'].currentHP).toBe(800);
        });
    });
}
