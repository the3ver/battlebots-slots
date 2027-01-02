/**
 * All measurement tasks a pool worker can execute. A task is plain data:
 * { type, overrides?, ...arguments }
 */
import { measureBeginnerBoss } from './balanceBoss1.mjs';
import { measureBossArena, runProgressionBatch } from './balanceLadder.mjs';
import { measureMatchupBySpec } from './balanceMirror.mjs';
import { measureBuilds } from './balanceOmission.mjs';
import { applyOverrides } from './balanceOverrides.mjs';
import { measurePartInBudget } from './balanceParts.mjs';
import { measureStartBuilds } from './balanceStart.mjs';

const TASKS = {
    mirror: (t) => measureMatchupBySpec(t.spec),
    boss: (t) => measureBossArena(t.arenaId, t.totalFights, t.options),
    progression: (t) => runProgressionBatch(t.startSeed, t.count, t.options),
    start: (t) => measureStartBuilds(t.builds, t.fights),
    builds: (t) => measureBuilds(t.jobs),
    beginnerBoss: (t) => measureBeginnerBoss(t.bots, t.firstSeed),
    part: (t) => measurePartInBudget(t.partId, t.budget, t.pairs, t.salt),
};

export function runTask(task) {
    const restore = applyOverrides(task.overrides);
    try {
        return TASKS[task.type](task);
    } finally {
        restore();
    }
}
