import { describe, it, expect, afterEach } from 'vitest';
import { meanInterval, shareInterval, quantileInterval, judgeWinShare, familyZ } from '../scripts/balanceStats.mjs';
import { applyOverrides, buildMeasuredBoss, getRewardFactor, getWinsHeadStart } from '../scripts/balanceOverrides.mjs';
import { buildsForBudget, budgetsForPart, measurePartInBudget, summarizeParts } from '../scripts/balanceParts.mjs';
import { budgetsWith, comparisonBudgets } from '../scripts/balanceReportData.mjs';
import { describeEffect, partShares } from '../scripts/balanceReportRender.mjs';
import { PROPOSALS } from '../scripts/balanceProposals.mjs';
import { createPool, defaultPoolSize } from '../scripts/balancePool.mjs';
import { chooseStrategyInputs } from '../scripts/balanceStrategies.mjs';
import { buildRobotFromIds } from '../scripts/balanceLadder.mjs';
import { createBattle, step } from '../js/services/battleSim.js';
import { ALL_PARTS } from '../js/data/parts.js';
import { RARITY_CONFIG } from '../js/config/rarity.js';

const part = (id) => ALL_PARTS.find((p) => p.id === id);
let restore = () => {};
afterEach(() => { restore(); restore = () => {}; });

describe('Statistik', () => {
    it('gibt Mittel und 95-%-Intervall an', () => {
        const { n, mean, half } = meanInterval([0, 1, 0, 1]);
        expect([n, mean]).toEqual([4, 0.5]);
        expect(half).toBeCloseTo(1.96 * Math.sqrt(1 / 3 / 4), 6);
    });

    it('lässt auch bei 0 Siegen Unsicherheit stehen', () => {
        const { share, low, high } = shareInterval(0, 300);
        expect([share, low]).toEqual([0, 0]);
        expect(high).toBeGreaterThan(0.01);
        expect(high).toBeLessThan(0.02);
    });

    it('liefert Quantile mit Intervall aus den Rangwerten', () => {
        const values = Array.from({ length: 100 }, (_, i) => 100 - i);
        expect(quantileInterval(values, 0.5)).toEqual({ n: 100, value: 51, low: 41, high: 61 });
        expect(quantileInterval(values, 0.9).value).toBe(91);
    });

    it('lässt Unsicherheit stehen, wenn alle Paare gleich ausgehen', () => {
        for (const value of [0, 0.5, 1]) {
            expect(meanInterval(Array(100).fill(value)).half).toBeGreaterThan(0.01);
        }
    });

    it('verlangt bei vielen verglichenen Teilen ein breiteres Intervall (Bonferroni)', () => {
        expect(familyZ(1)).toBeCloseTo(1.96, 2);
        expect(familyZ(59)).toBeCloseTo(3.34, 2);
        const row = { mean: 0.65, half: 0.05 };
        expect(judgeWinShare(row)).toBe('stark');
        expect(judgeWinShare(row, { comparisons: 59 })).toBe('');
    });

    it('urteilt nur, wenn das ganze Intervall außerhalb des Bands liegt', () => {
        expect(judgeWinShare({ mean: 0.65, half: 0.05 })).toBe('stark');
        expect(judgeWinShare({ mean: 0.6, half: 0.05 })).toBe('');
        expect(judgeWinShare({ mean: 0.3, half: 0.05 })).toBe('schwach');
    });
});

describe('Überschreibungen zur Laufzeit', () => {
    it('nimmt alles zurück, wenn ein späterer Wert ungültig ist', () => {
        const before = JSON.stringify([ALL_PARTS, RARITY_CONFIG]);
        const invalid = [
            { parts: { wpn017: { damage: 65 } }, winsRequired: { 5: 9 } },
            { parts: { wpn017: { damage: 65, damge: 1 } } },
            { marketWeight: { episch: 8 }, bossParts: { 3: { 'R-Arm': 'wpn999' } } },
        ];
        for (const overrides of invalid) {
            expect(() => applyOverrides(overrides)).toThrow();
            expect(JSON.stringify([ALL_PARTS, RARITY_CONFIG])).toBe(before);
        }
    });

    it('entfernt eine Sonderwirkung wieder, die das Teil vorher nicht hatte', () => {
        restore = applyOverrides({ parts: { wpn002: { special: 0.5 } } });
        restore();
        expect('special' in part('wpn002')).toBe(false);
    });

    it('ändert Teile, Boss, Markt, Belohnung und Siege und stellt alles wieder her', () => {
        const before = JSON.stringify([ALL_PARTS, RARITY_CONFIG]);
        restore = applyOverrides({
            parts: { wpn010: { hp: 38, damage: 50 } },
            bossParts: { 3: { 'R-Arm': 'wpn005' } },
            marketWeight: { episch: 8 },
            rewardMultiplier: { 2: 3 },
            winsRequired: { 5: 2 },
        });
        expect(part('wpn010').stats).toMatchObject({ damage: 50, hp: 171 }); // 38 x Arm-Multiplikator
        expect(buildMeasuredBoss(3)['R-Arm'].id).toBe('wpn005');
        expect(RARITY_CONFIG.episch.marketWeight).toBe(8);
        expect(getRewardFactor(2)).toBe(2);
        expect(getWinsHeadStart(5)).toBe(1);

        restore();
        expect(JSON.stringify([ALL_PARTS, RARITY_CONFIG])).toBe(before);
        expect(buildMeasuredBoss(3)['R-Arm'].id).toBe('wpn010');
        expect([getRewardFactor(2), getWinsHeadStart(5)]).toEqual([1, 0]);
    });

    it('lehnt unbekannte Namen ab', () => {
        expect(() => applyOverrides({ parts: { wpn999: { damage: 1 } } })).toThrow('wpn999');
        expect(() => applyOverrides({ parts: { wpn001: { damge: 1 } } })).toThrow('damge');
    });

    it('kennt jedes Teil und jeden Wert der Vorschläge', () => {
        for (const proposal of PROPOSALS) applyOverrides(proposal.overrides)();
    });
});

describe('Gegnerwissen', () => {
    // Enemy weapons just fired: nothing is about to hit
    const dashes = (overrides) => {
        restore = applyOverrides(overrides);
        const robot = () => buildRobotFromIds({ 'L-Arm': 'wpn001', Rumpf: 'arm002', Beine: 'leg001' }, 'x');
        let count = 0;
        for (let seed = 1; seed <= 100; seed++) {
            const sim = createBattle({ robotA: robot(), robotB: robot(), seed });
            step(sim, {});
            sim.sides.a.lastAttackMs['L-Arm'] = sim.timeMs;
            count += chooseStrategyInputs(sim, 'b', 'ai').filter((i) => i.type === 'dash').length;
        }
        restore();
        return count;
    };

    it('dasht ohne Blick auf die Abklingzeiten auch, wenn nichts kommt', () => {
        expect(dashes({})).toBe(0);
        expect(dashes({ ai: 'blind' })).toBeGreaterThan(5);
        expect(dashes({ ai: 'nodash' })).toBe(0);
    });
});

describe('Siegquote je Teil', () => {
    it('baut nur volle Bots im Wertfenster, deren Energiewaffen gespeist sind', () => {
        const builds = buildsForBudget(150);
        expect(builds.length).toBeGreaterThan(100);
        for (const build of builds) {
            const cost = build.reduce((s, id) => s + part(id).cost, 0);
            expect(Math.abs(cost - 150)).toBeLessThanOrEqual(7.5);
        }
        expect(builds.some((b) => b.includes('wpn005') && b.includes('pwr001'))).toBe(false);
    });

    it('bildet den Satz der Bots neu, wenn Energiewerte überschrieben sind', () => {
        // The laser needs more than the small battery delivers; without energy cost it does not
        const usesLaserOnBattery = () => {
            const scores = measurePartInBudget('wpn005', 320, 40).scores;
            return JSON.stringify(scores);
        };
        const before = usesLaserOnBattery();
        restore = applyOverrides({ parts: { wpn005: { energyCost: 0 } } });
        const overridden = usesLaserOnBattery();
        restore();
        restore = applyOverrides({ parts: { wpn005: { energyCost: 0 } } });
        expect(overridden).not.toBe(before);
        expect(usesLaserOnBattery()).toBe(overridden);
    });

    it('misst mit anderem Seed andere Kämpfe', () => {
        const first = measurePartInBudget('wpn002', 320, 30);
        expect(measurePartInBudget('wpn002', 320, 30, 'nachmessung').scores).not.toEqual(first.scores);
    });

    it('misst ein Teil nur in Preisstufen, in die es passt', () => {
        expect(budgetsForPart(part('wpn017'))).toEqual([2050]);
        expect(budgetsForPart(part('wpn001'))).toEqual([150, 320]);
    });

    it('wählt die Preisstufen nach dem überschriebenen Preis', () => {
        expect(budgetsWith('pwr012', { parts: { pwr012: { cost: 200 } } })).toEqual([650, 1150, 2050]);
        expect(part('pwr012').cost).toBe(250);
    });

    it('vergleicht Ist und Vorschlag nur in Preisstufen, in die beide Preise passen', () => {
        expect(comparisonBudgets('pwr012', { parts: { pwr012: { cost: 800 } } })).toEqual([2050]);
        expect(comparisonBudgets('pwr012', {})).toEqual([650, 1150, 2050]);
    });

    it('ist bei gleichem Seed gleich und fasst die Stufen zusammen', () => {
        const cells = [150, 320].map((budget) => measurePartInBudget('wpn001', budget, 5));
        expect(measurePartInBudget('wpn001', 150, 5)).toEqual(cells[0]);
        const [row] = summarizeParts(cells);
        expect(row).toMatchObject({ n: cells[0].scores.length + cells[1].scores.length, fights: 20 });
        expect(Object.keys(row.byBudget)).toEqual(['150', '320']);
    });
});

describe('Wirkung eines Vorschlags', () => {
    it('nennt verletzte und geänderte Ziele', () => {
        const check = (name, value, ok = true) => ({ name, value, ok });
        const base = { checks: [check('a', '1'), check('b', '2')] };
        const effect = describeEffect({ checks: [check('a', '1'), check('b', '9', false)] }, base);
        expect(effect).toMatchObject({ passed: 1, total: 2 });
        expect(effect.changed.map((c) => c.name)).toEqual(['b']);
    });
});

describe('Siegquote geänderter Teile', () => {
    it('zeigt "–", wenn die Ist-Messung fehlt', () => {
        const row = { part: { id: 'wpn001', name: 'Bohrer' }, mean: 0.5, half: 0.02, fights: 100 };
        expect(partShares({ parts: [row], partsBefore: [] })).toEqual(['Bohrer: 50,0 ±2,0 % (Ist –)']);
        expect(partShares({ parts: [row], partsBefore: [row] })).toEqual(['Bohrer: 50,0 ±2,0 % (Ist 50,0 ±2,0 %)']);
    });
});

describe('Worker-Pool', () => {
    const fake = (code) => new URL(`data:text/javascript,${encodeURIComponent(code)}`);

    it('bricht ab, wenn ein Worker endet, statt zu hängen', async () => {
        const workerUrl = fake("import { parentPort } from 'node:worker_threads'; parentPort.on('message', () => process.exit(0));");
        const pool = createPool(1, { workerUrl });
        await expect(pool.run({})).rejects.toThrow('worker exited');
        await expect(pool.run({})).rejects.toThrow('worker exited');
        await pool.close();
    }, 5000);

    it('wirft nicht, wenn nach einem Fehler noch eine Antwort kommt', async () => {
        const workerUrl = fake(`import { parentPort } from 'node:worker_threads';
            parentPort.on('message', ({ id }) => {
                if (id === 0) throw new Error('kaputt');
                setTimeout(() => parentPort.postMessage({ id, result: 1 }), 100);
            });`);
        const pool = createPool(2, { workerUrl });
        const results = await Promise.allSettled([pool.run({}), pool.run({})]);
        expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
        await new Promise((resolve) => setTimeout(resolve, 300));
        await pool.close();
    }, 5000);
});

describe('Pool-Größe', () => {
    it('lässt sich per BALANCE_WORKERS begrenzen', () => {
        expect(defaultPoolSize({ BALANCE_WORKERS: '6' }, 16)).toBe(6);
        expect(defaultPoolSize({}, 16)).toBe(16);
        expect(defaultPoolSize({ BALANCE_WORKERS: 'viele' }, 16)).toBe(16);
    });
});
