import { test, expect } from '@playwright/test';
import { CURRENT_VERSION } from '../js/config/version.js';
import { ALL_PARTS } from '../js/data/parts.js';

function makePart(id, overrides = {}) {
    const base = ALL_PARTS.find((p) => p.id === id);
    return {
        ...JSON.parse(JSON.stringify(base)),
        instanceId: `e2e-${id}-${Math.random().toString(36).slice(2, 7)}`,
        currentHP: base.stats?.hp ?? 50,
        ...overrides,
        // Verstärkte Teile brauchen eine eigene ID: Katalog-Teile kämpfen mit den Katalogwerten
        ...(overrides.stats && { id: `e2e-${id}` }),
    };
}

function makeSave({ credits = 200, robot = {}, inventory = [], progression = undefined } = {}) {
    const save = {
        credits,
        inventory,
        tools: [],
        robot: {
            'L-Arm': null,
            'R-Arm': null,
            'Rumpf': null,
            'Beine': null,
            'Energie': null,
            ...robot,
        },
    };
    if (progression !== undefined) {
        save.progression = progression;
    }
    return save;
}

async function seedAndReload(page, save) {
    await page.goto('/');
    await page.evaluate(({ version, saveData }) => {
        localStorage.clear();
        localStorage.setItem('roboArena_lastSeenVersion', version);
        if (saveData) {
            localStorage.setItem('roboArenaSave_v1', JSON.stringify(saveData));
        }
    }, { version: CURRENT_VERSION, saveData: save });
    await page.reload();
}

async function winCurrentFight(page, maxSeconds = 60) {
    // Time only moves through runFor, so the fight cannot end between a check and a click
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
    // Advance countdown (4s)
    await page.clock.runFor(4500);
    const resultModal = page.locator('#battle-result-modal');

    // Target opponent torso for fast deterministic finish
    const torsoRow = page.locator('#opponent-robot-parts .arena-part-row[data-slot="Rumpf"]');
    if (await torsoRow.isVisible().catch(() => false)) {
        await torsoRow.click({ force: true }).catch(() => {});
    }

    for (let step = 0; step < maxSeconds * 2; step++) {
        if (await resultModal.isVisible()) break;
        const btns = page.locator('button[data-action="player-attack"]:not([disabled])');
        const count = await btns.count();
        for (let i = 0; i < count; i++) {
            const btn = btns.nth(i);
            if (await btn.isEnabled().catch(() => false)) {
                await btn.click({ force: true }).catch(() => {});
            }
        }
        await page.clock.runFor(500);
    }

    await expect(resultModal).toBeVisible();
}

test.describe('Arenen-Leiter & Bosse (Aufgabe 17)', () => {
    for (const vp of [
        { name: '390x844', width: 390, height: 844 },
        { name: '360x640', width: 360, height: 640 },
    ]) {
        test(`Leiter & Boss-Vorschau auf ${vp.name} ohne horizontalen Überlauf und mit >= 44px Tippflächen bedienbar`, async ({ page }) => {
            await page.setViewportSize({ width: vp.width, height: vp.height });
            const save = makeSave({
                credits: 120,
                robot: {
                    'L-Arm': makePart('wpn002'),
                    'Rumpf': makePart('arm002'),
                    'Beine': makePart('leg001'),
                    'Energie': makePart('pwr001'),
                },
            });
            await seedAndReload(page, save);
            await page.click('#nav-arena');

            await expect(page.locator('#arena-ladder-panel')).toBeVisible();
            await expect(page.locator('#ladder-arena-list .ladder-arena-btn')).toHaveCount(5);
            await expect(page.locator('#ladder-boss-preview')).toContainText('Eisenschädel');
            await expect(page.locator('#ladder-boss-preview')).toContainText('Schlag');
            await expect(page.locator('#ladder-player-power')).toContainText('95 C');
            await expect(page.locator('#ladder-recommended-power')).toContainText('120 C');

            const metrics = await page.evaluate(() => {
                const overflowX = document.documentElement.scrollWidth - window.innerWidth;
                const buttons = Array.from(document.querySelectorAll('#arena-ladder-panel button'));
                const minHeight = Math.min(...buttons.map((b) => Math.round(b.getBoundingClientRect().height)));
                return { overflowX, minHeight };
            });

            expect(metrics.overflowX).toBeLessThanOrEqual(2);
            expect(metrics.minHeight).toBeGreaterThanOrEqual(44);
        });
    }

    test('Kampf gewinnen, Fortschritt im Ergebnis sehen und nach Neuladen erhalten', async ({ page }) => {
        await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
        // Strong player bot in Arena 1 guarantees a fast normal win
        const save = makeSave({
            credits: 150,
            robot: {
                'L-Arm': makePart('wpn007', { stats: { damage: 600, cooldown: 500, hp: 1000 }, currentHP: 1000 }),
                'R-Arm': makePart('wpn007', { stats: { damage: 600, cooldown: 500, hp: 1000 }, currentHP: 1000 }),
                'Rumpf': makePart('arm005', { stats: { hp: 1500 }, currentHP: 1500 }),
                'Beine': makePart('leg004'),
                'Energie': makePart('pwr004'),
            },
            progression: {
                highestUnlockedArena: 1,
                selectedArenaId: 1,
                arenaWins: {},
                defeatedBosses: [],
                completedLadder: false,
            },
        });
        await seedAndReload(page, save);

        await page.click('#nav-arena');
        await expect(page.locator('#ladder-arena-progress')).toContainText('0 / 5 Siege');
        await expect(page.locator('#ladder-start-boss-btn')).toBeDisabled();

        await page.click('#ladder-start-battle-btn');
        await winCurrentFight(page);

        await expect(page.locator('#battle-result-title')).toContainText('Sieg');
        await expect(page.locator('#battle-result-progress')).toContainText('1/5 Siege bis zum Boss');
        await page.click('#battle-result-close-btn');

        // Reload and verify persisted progress
        await page.reload();
        await page.click('#nav-arena');
        await expect(page.locator('#ladder-arena-progress')).toContainText('1 / 5 Siege');
    });

    test('Boss freigeschaltet, besiegt, Belohnung erhalten und nächste Arena offen', async ({ page }) => {
        await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
        const save = makeSave({
            credits: 150,
            robot: {
                'L-Arm': makePart('wpn007', { stats: { damage: 600, cooldown: 500, hp: 1000 }, currentHP: 1000 }),
                'R-Arm': makePart('wpn007', { stats: { damage: 600, cooldown: 500, hp: 1000 }, currentHP: 1000 }),
                'Rumpf': makePart('arm005', { stats: { hp: 1500 }, currentHP: 1500 }),
                'Beine': makePart('leg004'),
                'Energie': makePart('pwr004'),
            },
            progression: {
                highestUnlockedArena: 1,
                selectedArenaId: 1,
                arenaWins: { '1': 5 },
                defeatedBosses: [],
                completedLadder: false,
            },
        });
        await seedAndReload(page, save);

        await page.click('#nav-arena');
        await expect(page.locator('#ladder-arena-progress')).toContainText('Boss freigeschaltet');
        const bossBtn = page.locator('#ladder-start-boss-btn');
        await expect(bossBtn).toBeEnabled();
        await expect(bossBtn).toContainText('Eisenschädel');

        await bossBtn.click();
        await expect(page.locator('#arena-opponent-title')).toContainText('Eisenschädel');
        await winCurrentFight(page);

        await expect(page.locator('#battle-result-progress')).toContainText('Boss von Arena 1 besiegt');
        await expect(page.locator('#battle-result-progress')).toContainText('Arena 2');
        await expect(page.locator('#battle-result-progress')).toContainText('Laser-Pistole');
        await page.click('#battle-result-close-btn');

        // Navigate back to ladder: Arena 2 should now be unlocked & selected
        await page.click('#nav-arena');
        const arena2Btn = page.locator('button[data-action="select-arena"][data-arena-id="2"]');
        await expect(arena2Btn).toBeEnabled();
        await expect(page.locator('#ladder-boss-preview')).toContainText('Klingen-Tänzer');
    });

    test('Keine Sackgasse: 0 Credits und kaputte Teile bieten kostenlose Notfall-Hilfe', async ({ page }) => {
        const save = makeSave({
            credits: 0,
            robot: {
                'L-Arm': makePart('wpn001', { currentHP: 0 }),
                'Rumpf': makePart('arm001', { currentHP: 0 }),
            },
        });
        await seedAndReload(page, save);
        await page.click('#nav-arena');

        await expect(page.locator('#ladder-emergency-banner')).toBeVisible();
        await page.click('#emergency-recovery-btn');

        await expect(page.locator('#ladder-emergency-banner')).toBeHidden();
        await expect(page.locator('#toast')).toContainText('Leihwaffe');
    });

    test('Nach Sieg gegen letzten Boss (Arena 5) erscheint Abschlussbild und freies Weiterspielen', async ({ page }) => {
        await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
        const save = makeSave({
            credits: 500,
            robot: {
                'L-Arm': makePart('wpn016', { stats: { damage: 400, cooldown: 800, hp: 2000 }, currentHP: 2000 }),
                'R-Arm': makePart('wpn014', { stats: { damage: 400, cooldown: 800, hp: 2000 }, currentHP: 2000 }),
                'Rumpf': makePart('arm013', { stats: { hp: 3000 }, currentHP: 3000 }),
                'Beine': makePart('leg013'),
                'Energie': makePart('pwr012'),
            },
            progression: {
                highestUnlockedArena: 5,
                selectedArenaId: 5,
                arenaWins: { '1': 3, '2': 3, '3': 3, '4': 3, '5': 3 },
                defeatedBosses: [1, 2, 3, 4],
                completedLadder: false,
            },
        });
        await seedAndReload(page, save);

        await page.click('#nav-arena');
        await expect(page.locator('#ladder-boss-preview')).toContainText('Omega-Titan');
        await page.click('#ladder-start-boss-btn');
        await winCurrentFight(page);

        await expect(page.locator('#battle-result-progress')).toContainText('Alle 5 Arenen gemeistert');
        await page.click('#battle-result-close-btn');

        await expect(page.locator('#championship-modal')).toBeVisible();
        await expect(page.locator('#championship-title')).toContainText('Champion');
        await page.click('#championship-continue-btn');

        await expect(page.locator('#championship-modal')).toBeHidden();
        await expect(page.locator('#arena-ladder-panel')).toBeVisible();
        await expect(page.locator('#arena-ladder-panel')).toContainText('Champion (5/5 Bosse)');
    });
});

test.describe('Schwarzmarkt-Angebot nach einem Kampf', () => {
    // Konstante Math.random-Werte machen beide Angebote reproduzierbar verschieden
    const fixRandom = (page, value) => page.evaluate((v) => { Math.random = () => v; }, value);
    const readOffer = async (page) => {
        await page.click('#nav-market');
        await expect(page.locator('#market-items h4')).toHaveCount(6);
        return page.locator('#market-items h4').allTextContents();
    };

    const strongBot = () => ({
        'L-Arm': makePart('wpn007', { stats: { damage: 600, cooldown: 500, hp: 1000 }, currentHP: 1000 }),
        'R-Arm': makePart('wpn007', { stats: { damage: 600, cooldown: 500, hp: 1000 }, currentHP: 1000 }),
        'Rumpf': makePart('arm005', { stats: { hp: 1500 }, currentHP: 1500 }),
        'Beine': makePart('leg004'),
        'Energie': makePart('pwr004'),
    });
    const progression = (wins) => ({
        highestUnlockedArena: 1,
        selectedArenaId: 1,
        arenaWins: { 1: wins },
        defeatedBosses: [],
        completedLadder: false,
    });

    async function openOffer(page, robot, wins = 0) {
        await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
        await seedAndReload(page, makeSave({ credits: 150, robot, progression: progression(wins) }));
        await fixRandom(page, 0.1);
        return readOffer(page);
    }

    const endings = [
        {
            name: 'Sieg',
            robot: strongBot,
            start: '#ladder-start-battle-btn',
            title: 'Sieg',
            finish: (page) => winCurrentFight(page),
        },
        {
            name: 'Bosskampf',
            robot: strongBot,
            wins: 3,
            start: '#ladder-start-boss-btn',
            title: 'Sieg',
            finish: (page) => winCurrentFight(page),
        },
        {
            name: 'Niederlage',
            robot: () => ({ 'L-Arm': makePart('wpn001', { currentHP: 1 }), 'Rumpf': makePart('arm001', { currentHP: 1 }) }),
            start: '#ladder-start-battle-btn',
            title: /Niederlage|Entwaffnet/,
            finish: async (page) => {
                await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
                const result = page.locator('#battle-result-modal');
                for (let second = 0; second < 60 && !(await result.isVisible()); second++) {
                    await page.clock.runFor(1000);
                }
            },
        },
        {
            name: 'Notausstieg',
            robot: strongBot,
            start: '#ladder-start-battle-btn',
            title: 'Notausstieg',
            finish: async (page) => {
                await page.clock.runFor(4500);
                await page.click('#arena-surrender-btn');
                await page.clock.runFor(1000);
                await page.click('#arena-surrender-btn');
            },
        },
    ];

    for (const ending of endings) {
        test(`${ending.name}: neues Angebot`, async ({ page }) => {
            const before = await openOffer(page, ending.robot(), ending.wins);
            await page.click('#nav-arena');
            await page.click(ending.start);
            await fixRandom(page, 0.9);
            await ending.finish(page);
            await expect(page.locator('#battle-result-title')).toContainText(ending.title);
            await page.click('#battle-result-close-btn');

            expect(await readOffer(page)).not.toEqual(before);
        });
    }

    test('Ansicht wechseln ohne Kampf lässt das Angebot stehen', async ({ page }) => {
        const before = await openOffer(page, strongBot());
        await fixRandom(page, 0.9);
        await page.click('#nav-workshop');
        await page.click('#nav-arena');

        expect(await readOffer(page)).toEqual(before);
    });
});

test('Kaputter Bot wird nicht als überlegen angezeigt', async ({ page }) => {
    await seedAndReload(page, makeSave({
        credits: 500,
        robot: { 'L-Arm': makePart('wpn016', { currentHP: 0 }), 'Rumpf': makePart('arm013', { currentHP: 0 }) },
    }));
    await page.click('#nav-arena');

    await expect(page.locator('#arena-ladder-panel')).toContainText('Nicht kampfbereit');
    await expect(page.locator('#arena-ladder-panel')).not.toContainText('Stark überlegen');
});

test.describe('Notfall-Banner und Markt nach dem Laden', () => {
    // Fester Zufallsgenerator ab Seitenstart, damit das Angebot reproduzierbar ist
    const seedRandom = (page, seed) => page.addInitScript((start) => {
        let r = start;
        Math.random = () => (r = (r * 16807) % 2147483647) / 2147483647;
    }, seed);
    const bannerText = async (page) => {
        await page.click('#nav-arena');
        await expect(page.locator('#arena-ladder-panel')).toBeVisible();
        const banner = page.locator('#ladder-emergency-banner');
        return (await banner.count()) ? banner.innerText() : '';
    };

    // Wenig Geld, aber ein verkäufliches Teil: je nach Angebot Sackgasse oder nicht
    for (const seed of [3, 4]) {
        test(`Banner vor und nach dem Marktbesuch gleich (Seed ${seed})`, async ({ page }) => {
            await seedRandom(page, seed);
            await seedAndReload(page, makeSave({
                credits: 10,
                robot: { 'L-Arm': makePart('wpn016', { currentHP: 0 }) },
                inventory: [makePart('arm002')],
            }));
            const before = await bannerText(page);
            await page.click('#nav-market');
            await expect(page.locator('#market-items h4')).toHaveCount(6);

            expect(await bannerText(page)).toBe(before);
        });
    }

    test('100 C und leerer Bot nach dem Laden: bezahlbare Waffe im Angebot, keine Hilfe', async ({ page }) => {
        await seedRandom(page, 3);
        await seedAndReload(page, makeSave({ credits: 100 }));
        expect(await bannerText(page)).toBe('');
        await page.click('#nav-workshop');
        await expect(page.locator('#workshop-deadend-card')).toHaveCount(0);
    });
});
