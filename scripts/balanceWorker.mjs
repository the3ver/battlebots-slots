/**
 * Worker thread entry for parallel balance measurements (mirror, bosses, progression).
 */
import { parentPort, workerData } from 'node:worker_threads';
import { measureBossArena, runProgressionBatch } from './balanceLadder.mjs';
import { measureMatchupBySpec } from './balanceMirror.mjs';

if (workerData.task === 'boss') {
    const result = measureBossArena(workerData.arenaId, workerData.totalFights);
    parentPort.postMessage(result);
} else if (workerData.task === 'progression') {
    const runs = runProgressionBatch(workerData.startSeed, workerData.count);
    parentPort.postMessage(runs);
} else if (workerData.task === 'mirror_batch') {
    const results = workerData.specs.map((spec) => measureMatchupBySpec(spec));
    parentPort.postMessage(results);
}
