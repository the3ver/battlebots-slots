import { describe, it, expect } from 'vitest';
import { omissionChecks } from '../scripts/balanceOmission.mjs';
import { beginnerBossChecks } from '../scripts/balanceBoss1.mjs';
import { summarizeProgressionRuns, summarizeSeedBlocks, ladderChecks, bossChecks } from '../scripts/balanceLadder.mjs';

const run = (fightsToBoss1, fightsToBoss5) => ({
    fightsToBoss1,
    fightsToBoss5,
    completed: fightsToBoss5 !== null,
    deadEnd: false,
    emergencyRecoveries: 0,
});

const failed = (checks) => checks.filter((c) => !c.ok).map((c) => c.name);

describe('Durchlauf-Zusammenfassung', () => {
    it('rechnet Median und P90 über alle Läufe, nicht beendete zählen als über dem Limit', () => {
        const runs = [run(5, 40), run(5, 50), run(5, null), run(5, null), run(5, null)];
        const summary = summarizeProgressionRuns(runs);
        expect(summary.medianBoss5).toBe(Infinity);
        expect(summary.p90Boss5).toBe(Infinity);
        expect(summary.completedPct).toBe(40);
    });

    it('verlangt mindestens 90 % beendete Läufe und P90 bis Boss 1 höchstens 20', () => {
        const good = Array.from({ length: 10 }, () => run(7, 45));
        expect(failed(ladderChecks(summarizeProgressionRuns(good), summarizeSeedBlocks([good])))).toEqual([]);

        const slow = [...good.slice(0, 8), run(36, null), run(36, null)];
        const names = failed(ladderChecks(summarizeProgressionRuns(slow), summarizeSeedBlocks([slow])));
        expect(names.some((n) => n.includes('90 %'))).toBe(true);
        expect(names.some((n) => n.includes('P90 bis Boss 1'))).toBe(true);
    });
});

describe('Seed-Blöcke bis Boss 5', () => {
    const block = (fights) => Array.from({ length: 3 }, () => run(7, fights));

    it('prüft den Median über alle Blöcke, nicht nur den ersten, und nennt jeden Block', () => {
        const blocks = [block(55), block(70), block(72)];
        const boss5 = summarizeSeedBlocks(blocks);
        expect(boss5).toMatchObject({ runs: 9, median: 70, blockMedians: [55, 70, 72] });

        const check = ladderChecks(summarizeProgressionRuns(blocks[0]), boss5)
            .find((c) => c.name.includes('3 Seed-Blöcke'));
        expect(check).toMatchObject({ ok: false, value: '70 (je Block 55 / 70 / 72)' });
    });
});

describe('Boss-Zielprüfungen', () => {
    const boss = (arenaId, matching, unsuitable) => ({
        arenaId,
        bossName: 'X',
        matchingWinPct: matching,
        unsuitableWinPct: unsuitable,
        deltaPct: matching - unsuitable,
    });

    it('verlangt mit unpassender Waffe 15 % (Boss 1) bzw. 10 %', () => {
        expect(failed(bossChecks([boss(1, 50, 16), boss(2, 50, 11)]))).toEqual([]);
        expect(failed(bossChecks([boss(1, 50, 14)]))).toHaveLength(1);
        expect(failed(bossChecks([boss(5, 50, 9)]))).toHaveLength(1);
    });
});

describe('Ziele Weglassen und Boss 1 als Anfänger', () => {
    it('wird über +10 Punkten rot und nennt den schlimmsten Slot', () => {
        const arena = (to) => ({ arenaId: 2, pairs: 2, worst: { Rumpf: { from: 40, to: 30 }, Energie: { from: 40, to } } });
        expect(failed(omissionChecks([arena(50)]))).toEqual([]);
        const [check] = omissionChecks([arena(51)]);
        expect(check).toMatchObject({ ok: false, value: '+11.0pp ohne Energie (40% -> 51%)' });
    });

    it('verlangt 10 bis 30 % gegen Boss 1', () => {
        expect([9, 10, 30, 31].map((winPct) => beginnerBossChecks({ bots: 1, winPct })[0].ok))
            .toEqual([false, true, true, false]);
    });
});
