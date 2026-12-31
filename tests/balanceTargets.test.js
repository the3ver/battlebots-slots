import { describe, it, expect } from 'vitest';
import { summarizeProgressionRuns, ladderChecks, bossChecks } from '../scripts/balanceLadder.mjs';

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
        expect(failed(ladderChecks(summarizeProgressionRuns(good)))).toEqual([]);

        const slow = [...good.slice(0, 8), run(36, null), run(36, null)];
        const names = failed(ladderChecks(summarizeProgressionRuns(slow)));
        expect(names.some((n) => n.includes('90 %'))).toBe(true);
        expect(names.some((n) => n.includes('P90 bis Boss 1'))).toBe(true);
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
