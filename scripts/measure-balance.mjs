/**
 * Balance measurement script for Battlebots-Slots (Tasks 6 & 17).
 * Runs mirror matchups, 5 Boss balance checks, and 200 full ladder runs in parallel.
 *
 * Usage: npm run balance
 */
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import { SLOT_HP_MULTIPLIER, WEAPON_EFFECTIVENESS, AI_TUNING } from '../js/data/weaponEffectiveness.js';
import { FIGHTS_PER_MAIN_PAIR, FIGHTS_PER_TIER, TIER_TEMPLATES } from './balanceMirror.mjs';
import { runLadderMeasurementsParallel } from './balanceLadder.mjs';

function runMirrorBatchWorker(specs) {
    return new Promise((resolve, reject) => {
        const worker = new Worker(new URL('./balanceWorker.mjs', import.meta.url), {
            workerData: { task: 'mirror_batch', specs },
        });
        worker.on('message', resolve);
        worker.on('error', reject);
        worker.on('exit', (code) => {
            if (code !== 0) reject(new Error(`Mirror worker exited with code ${code}`));
        });
    });
}

const t0 = performance.now();

const mainSpecs = [
    { label: 'Kategorie vs Zufall', strat1: 'category_smart', strat2: 'random', totalFights: FIGHTS_PER_MAIN_PAIR },
    { label: 'Kategorie vs Immer Rumpf', strat1: 'category_smart', strat2: 'always_torso', totalFights: FIGHTS_PER_MAIN_PAIR },
    { label: 'Kategorie vs Immer Waffen', strat1: 'category_smart', strat2: 'always_weapons', totalFights: FIGHTS_PER_MAIN_PAIR },
    { label: 'Kategorie vs Schwächstes Teil', strat1: 'category_smart', strat2: 'weakest_first', totalFights: FIGHTS_PER_MAIN_PAIR },
    { label: 'Immer Waffen vs Zufall', strat1: 'always_weapons', strat2: 'random', totalFights: FIGHTS_PER_MAIN_PAIR },
    { label: 'Immer Waffen vs Gegner-KI', strat1: 'always_weapons', strat2: 'ai', totalFights: FIGHTS_PER_MAIN_PAIR },
    { label: 'Schwächstes Teil vs Zufall', strat1: 'weakest_first', strat2: 'random', totalFights: FIGHTS_PER_MAIN_PAIR },
    { label: 'Schwächstes Teil vs Gegner-KI', strat1: 'weakest_first', strat2: 'ai', totalFights: FIGHTS_PER_MAIN_PAIR },
    { label: 'Kategorie (Mensch ~400ms) vs KI', strat1: 'category_human', strat2: 'ai', totalFights: FIGHTS_PER_MAIN_PAIR },
    { label: 'Gegner-KI vs Zufall', strat1: 'ai', strat2: 'random', totalFights: FIGHTS_PER_MAIN_PAIR },
    { label: 'Spiegel (Kategorie)', strat1: 'category_smart', strat2: 'category_smart', totalFights: FIGHTS_PER_MAIN_PAIR },
    { label: 'Spiegel (Gegner-KI)', strat1: 'ai', strat2: 'ai', totalFights: FIGHTS_PER_MAIN_PAIR },
];

const tierSpecs = Object.keys(TIER_TEMPLATES).flatMap((tier) => [
    { label: `${tier}: Mensch vs KI`, strat1: 'category_human', strat2: 'ai', tier, totalFights: FIGHTS_PER_TIER },
    { label: `${tier}: Kat vs Waffen`, strat1: 'category_smart', strat2: 'always_weapons', tier, totalFights: FIGHTS_PER_TIER },
    { label: `${tier}: Kat vs Rumpf`, strat1: 'category_smart', strat2: 'always_torso', tier, totalFights: FIGHTS_PER_TIER },
    { label: `${tier}: Kat vs Schwach`, strat1: 'category_smart', strat2: 'weakest_first', tier, totalFights: FIGHTS_PER_TIER },
]);

const allMirrorSpecs = [...mainSpecs, ...tierSpecs];
const mirrorWorkers = Math.max(2, Math.min(6, os.cpus().length || 4));
const mirrorBuckets = Array.from({ length: mirrorWorkers }, () => []);
allMirrorSpecs.forEach((spec, idx) => {
    mirrorBuckets[idx % mirrorWorkers].push(spec);
});

const [mirrorChunks, { bossResults, progressionSummary }] = await Promise.all([
    Promise.all(mirrorBuckets.filter((b) => b.length > 0).map(runMirrorBatchWorker)),
    runLadderMeasurementsParallel(),
]);

const allMirrorResults = mirrorChunks.flat();
const mirrorByLabel = Object.fromEntries(allMirrorResults.map((r) => [r.label, r]));
const mainResults = mainSpecs.map((s) => mirrorByLabel[s.label]);
const tierResults = Object.keys(TIER_TEMPLATES).map((tier) => ({
    tier,
    humanVsAi: mirrorByLabel[`${tier}: Mensch vs KI`],
    catVsWpn: mirrorByLabel[`${tier}: Kat vs Waffen`],
    catVsTorso: mirrorByLabel[`${tier}: Kat vs Rumpf`],
    catVsWeak: mirrorByLabel[`${tier}: Kat vs Schwach`],
}));

const elapsedSec = ((performance.now() - t0) / 1000).toFixed(2);

console.log('=== Zentrale Balance-Tabelle (js/data/weaponEffectiveness.js) ===');
console.log(`- HP-Multiplikatoren: Arm x${SLOT_HP_MULTIPLIER.Arm}, Rumpf x${SLOT_HP_MULTIPLIER.Rumpf}, Beine x${SLOT_HP_MULTIPLIER.Beine}, Energie x${SLOT_HP_MULTIPLIER.Energie}`);
console.log(`- Gegner-KI: dashChancePerTick=${AI_TUNING.dashChancePerTick}, maxDelayTicks=${AI_TUNING.maxDelayTicks} (0..${AI_TUNING.maxDelayTicks * 50}ms), mistakeRate=${AI_TUNING.mistakeRate}`);
for (const [cat, cfg] of Object.entries(WEAPON_EFFECTIVENESS)) {
    console.log(`- ${cat}: x${cfg.multiplier.toFixed(2)} gg. ${cfg.label} (${cfg.slots.join(', ')})`);
}

console.log('\n=== Gesamt-Matchups (alle Preisklassen, Seiten getauscht) ===');
console.log('| Matchup | Kämpfe | S1 Sieg% | S2 Sieg% | Remis | Seite A% | Seite B% | Ø Dauer | Rumpf% / TKO% |');
console.log('|---|---:|---:|---:|---:|---:|---:|---:|---:|');
for (const r of mainResults) {
    console.log(
        `| ${r.label} | ${r.totalFights} | ${r.strat1Pct.toFixed(1)}% | ${r.strat2Pct.toFixed(1)}% | ${r.draws} | ${r.sideAPct.toFixed(1)}% | ${r.sideBPct.toFixed(1)}% | ${r.avgDurationSec.toFixed(1)}s | ${r.torsoPct.toFixed(0)}% / ${r.tkoPct.toFixed(0)}% |`
    );
}

console.log('\n=== Aufteilung nach Preisklasse (je 400 Kämpfe) ===');
console.log('| Preisklasse | Mensch vs KI Sieg% | Ø Dauer | Rumpf% / TKO% | Kat vs Waffen | Kat vs Rumpf | Kat vs Schwach |');
console.log('|---|---:|---:|---:|---:|---:|---:|');
for (const t of tierResults) {
    console.log(
        `| ${t.tier} | ${t.humanVsAi.strat1Pct.toFixed(1)}% | ${t.humanVsAi.avgDurationSec.toFixed(1)}s | ${t.humanVsAi.torsoPct.toFixed(0)}% / ${t.humanVsAi.tkoPct.toFixed(0)}% | ${t.catVsWpn.strat1Pct.toFixed(1)}% | ${t.catVsTorso.strat1Pct.toFixed(1)}% | ${t.catVsWeak.strat1Pct.toFixed(1)}% |`
    );
}

console.log('\n=== Arenen-Leiter: Boss-Balance (je 300 Kämpfe, Mensch ~400ms vs Boss-KI) ===');
console.log('| Arena | Boss | Empf. Stärke | Passende Waffe | Sieg% Passend | Unpassende Waffe | Sieg% Unpassend | Delta | Ø Dauer |');
console.log('|---|---|---:|---|---:|---|---:|---:|---:|');
for (const b of bossResults) {
    console.log(
        `| ${b.arenaId}: ${b.arenaName} | ${b.bossName} | ${b.recommendedPower} C | ${b.matchingLabel} (${b.matchingPower} C) | ${b.matchingWinPct.toFixed(1)}% | ${b.unsuitableLabel} (${b.unsuitablePower} C) | ${b.unsuitableWinPct.toFixed(1)}% | ${b.deltaPct >= 0 ? '+' : ''}${b.deltaPct.toFixed(1)}pp | ${b.avgDurationSec.toFixed(1)}s |`
    );
}

console.log('\n=== Arenen-Leiter: Durchlauf-Simulation (200 Läufe ab 100 C) ===');
console.log(
    `- Läufe: ${progressionSummary.totalRuns} | Abgeschlossen: ${progressionSummary.completed}/${progressionSummary.totalRuns} | Sackgassen: ${progressionSummary.deadEnds} | Notfall-Hilfen: ${progressionSummary.totalEmergencies}`
);
console.log(
    `- Kämpfe bis Boss 1: Median ${progressionSummary.medianBoss1} (P10=${progressionSummary.p10Boss1}, P90=${progressionSummary.p90Boss1})`
);
console.log(
    `- Kämpfe bis Boss 5: Median ${progressionSummary.medianBoss5} (P10=${progressionSummary.p10Boss5}, P90=${progressionSummary.p90Boss5})`
);

console.log(`\nLaufzeit: ${elapsedSec}s`);

const byLabel = Object.fromEntries(mainResults.map((r) => [r.label, r]));
const overallAvgDuration = mainResults.reduce((s, r) => s + r.avgDurationSec, 0) / mainResults.length;
const humanVsAi = byLabel['Kategorie (Mensch ~400ms) vs KI'];
const mirrorCat = byLabel['Spiegel (Kategorie)'];
const mirrorAi = byLabel['Spiegel (Gegner-KI)'];

const checks = [
    { name: 'Kategorie vs Zufall >= 60%', ok: byLabel['Kategorie vs Zufall'].strat1Pct >= 60, value: `${byLabel['Kategorie vs Zufall'].strat1Pct.toFixed(1)}%` },
    { name: 'Kategorie vs Immer Rumpf >= 50%', ok: byLabel['Kategorie vs Immer Rumpf'].strat1Pct >= 50, value: `${byLabel['Kategorie vs Immer Rumpf'].strat1Pct.toFixed(1)}%` },
    { name: 'Kategorie vs Immer Waffen >= 50%', ok: byLabel['Kategorie vs Immer Waffen'].strat1Pct >= 50, value: `${byLabel['Kategorie vs Immer Waffen'].strat1Pct.toFixed(1)}%` },
    { name: 'Kategorie vs Schwächstes Teil >= 50%', ok: byLabel['Kategorie vs Schwächstes Teil'].strat1Pct >= 50, value: `${byLabel['Kategorie vs Schwächstes Teil'].strat1Pct.toFixed(1)}%` },
    { name: 'Mensch-Kategorie vs KI 55..70%', ok: humanVsAi.strat1Pct >= 55 && humanVsAi.strat1Pct <= 70, value: `${humanVsAi.strat1Pct.toFixed(1)}%` },
    { name: 'Ø Kampfdauer gesamt 20..60s', ok: overallAvgDuration >= 20 && overallAvgDuration <= 60, value: `${overallAvgDuration.toFixed(1)}s` },
    { name: 'Ø Kampfdauer typischer Spieler (Mensch vs KI) 25..45s', ok: humanVsAi.avgDurationSec >= 25 && humanVsAi.avgDurationSec <= 45, value: `${humanVsAi.avgDurationSec.toFixed(1)}s` },
    { name: 'Enden Rumpf & TKO je >= 30% (Mensch vs KI)', ok: humanVsAi.torsoPct >= 30 && humanVsAi.tkoPct >= 30, value: `Rumpf ${humanVsAi.torsoPct.toFixed(0)}% / TKO ${humanVsAi.tkoPct.toFixed(0)}%` },
    { name: 'Seite A/B 50% ±3% (Spiegel Kategorie)', ok: Math.abs(mirrorCat.sideAPct - 50) <= 3, value: `A ${mirrorCat.sideAPct.toFixed(1)}% / B ${mirrorCat.sideBPct.toFixed(1)}%` },
    { name: 'Seite A/B 50% ±3% (Spiegel KI)', ok: Math.abs(mirrorAi.sideAPct - 50) <= 3, value: `A ${mirrorAi.sideAPct.toFixed(1)}% / B ${mirrorAi.sideBPct.toFixed(1)}%` },
    ...tierResults.flatMap((t) => [
        { name: `${t.tier}: Kat vs Waffen >= 50%`, ok: t.catVsWpn.strat1Pct >= 50, value: `${t.catVsWpn.strat1Pct.toFixed(1)}%` },
        { name: `${t.tier}: Kat vs Rumpf >= 50%`, ok: t.catVsTorso.strat1Pct >= 50, value: `${t.catVsTorso.strat1Pct.toFixed(1)}%` },
        { name: `${t.tier}: Kat vs Schwach >= 50%`, ok: t.catVsWeak.strat1Pct >= 50, value: `${t.catVsWeak.strat1Pct.toFixed(1)}%` },
        { name: `${t.tier}: Mensch vs KI 55..70%`, ok: t.humanVsAi.strat1Pct >= 55 && t.humanVsAi.strat1Pct <= 70, value: `${t.humanVsAi.strat1Pct.toFixed(1)}%` },
    ]),
    ...bossResults.flatMap((b) => [
        {
            name: `Boss ${b.arenaId} (${b.bossName}): Mensch passend 40..60%`,
            ok: b.matchingWinPct >= 40 && b.matchingWinPct <= 60,
            value: `${b.matchingWinPct.toFixed(1)}%`,
        },
        {
            name: `Boss ${b.arenaId} (${b.bossName}): Passend >= Unpassend +10pp`,
            ok: b.deltaPct >= 10,
            value: `${b.deltaPct >= 0 ? '+' : ''}${b.deltaPct.toFixed(1)}pp (${b.matchingWinPct.toFixed(1)}% vs ${b.unsuitableWinPct.toFixed(1)}%)`,
        },
    ]),
    {
        name: 'Durchlauf: Median bis Boss 1 (5..10 Kämpfe)',
        ok: progressionSummary.medianBoss1 !== null && progressionSummary.medianBoss1 >= 5 && progressionSummary.medianBoss1 <= 10,
        value: `${progressionSummary.medianBoss1}`,
    },
    {
        name: 'Durchlauf: Median bis Boss 5 (30..60 Kämpfe)',
        ok: progressionSummary.medianBoss5 !== null && progressionSummary.medianBoss5 >= 30 && progressionSummary.medianBoss5 <= 60,
        value: `${progressionSummary.medianBoss5}`,
    },
    {
        name: 'Durchlauf: Nie eine Sackgasse (200 Läufe)',
        ok: progressionSummary.deadEnds === 0,
        value: `${progressionSummary.deadEnds} Sackgassen`,
    },
];

console.log('\n=== Zielprüfung ===');
let allOk = true;
for (const c of checks) {
    console.log(`${c.ok ? 'PASS' : 'FAIL'} | ${c.name}: ${c.value}`);
    if (!c.ok) allOk = false;
}

if (!allOk) {
    process.exitCode = 1;
}
