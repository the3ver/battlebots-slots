/**
 * Balance report as Markdown, measured with the real battle rules. Changes no game values.
 *
 *   npm run balance:report                        about a minute with 6 workers
 *   npm run balance:report -- --workers=12        threads to use, default 6 and never all cores
 *   npm run balance:report -- --vorschlaege       also plays every proposal against all targets
 *   npm run balance:report -- --scale=4           four times as many fights and ladder runs
 *   npm run balance:report -- --out=bericht.md    default: proof/balance-report.md
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { createPool } from './balancePool.mjs';
import { collectReport } from './balanceReportData.mjs';
import { renderReport } from './balanceReportRender.mjs';

const { values } = parseArgs({
    options: {
        out: { type: 'string', default: 'proof/balance-report.md' },
        scale: { type: 'string', default: '1' },
        vorschlaege: { type: 'boolean', default: false },
        workers: { type: 'string' },
    },
});
const scale = Number(values.scale);
if (!(scale > 0)) throw new Error('--scale must be a positive number');

const t0 = performance.now();
// Leaves room for whatever else runs on the machine
const workers = Number(values.workers ?? process.env.BALANCE_WORKERS
    ?? Math.max(1, Math.min(6, os.availableParallelism() - 2)));
if (!Number.isInteger(workers) || workers < 1) throw new Error('--workers must be a positive integer');
const pool = createPool(workers);
const data = await collectReport(pool, { scale, proposals: values.vorschlaege });
await pool.close();
data.elapsedSec = (performance.now() - t0) / 1000;
data.workers = workers;

mkdirSync(dirname(values.out), { recursive: true });
writeFileSync(values.out, renderReport(data));
console.log(`Bericht: ${values.out} (${data.elapsedSec.toFixed(0)} s)`);
