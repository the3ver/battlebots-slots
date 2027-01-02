/**
 * Balance measurement script for Battlebots-Slots (Tasks 6 & 17).
 * Runs mirror matchups, 5 Boss balance checks, and 500 full ladder runs (5 seed blocks) in parallel.
 *
 * Usage: npm run balance
 */
import { SLOT_HP_MULTIPLIER, WEAPON_EFFECTIVENESS, AI_TUNING } from '../js/data/weaponEffectiveness.js';
import { formatFights } from './balanceLadder.mjs';
import { createPool } from './balancePool.mjs';
import { runBalanceSuite } from './balanceSuite.mjs';

const t0 = performance.now();
const pool = createPool();
const { mainResults, tierResults, bossResults, progressionSummary, boss5, startSummary, beginnerByFight, omission, beginnerBoss, checks } = await runBalanceSuite(pool);
await pool.close();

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

console.log('\n=== Arenen-Leiter: Durchlauf-Simulation (Läufe ab 100 C) ===');
console.log(
    `- Läufe: ${progressionSummary.totalRuns} | Abgeschlossen: ${progressionSummary.completed}/${progressionSummary.totalRuns} | Sackgassen: ${progressionSummary.deadEnds} | Notfall-Hilfen: ${progressionSummary.totalEmergencies}`
);
console.log(
    `- Kämpfe bis Boss 1: Median ${formatFights(progressionSummary.medianBoss1)} (P10=${formatFights(progressionSummary.p10Boss1)}, P90=${formatFights(progressionSummary.p90Boss1)})`
);
console.log(
    `- Kämpfe bis Boss 5: Median ${formatFights(progressionSummary.medianBoss5)} (P10=${formatFights(progressionSummary.p10Boss5)}, P90=${formatFights(progressionSummary.p90Boss5)})`
);

console.log(
    `- Über ${boss5.runs} Läufe in ${boss5.blockMedians.length} Seed-Blöcken: Median ${formatFights(boss5.median)}, P90 ${formatFights(boss5.p90)} | Median je Block ${boss5.blockMedians.map(formatFights).join(' / ')}`
);

console.log('\n=== Einstieg (Anfänger: 0,5 bis 1,5 s Reaktion, kein Dash, kein Ziel) ===');
console.log(`- Erster Kampf über ${startSummary.builds} Startaufbauten: kleinster Wert ${startSummary.minPct.toFixed(1)}%, Mittel ${startSummary.meanPct.toFixed(1)}%`);
console.log(`- Siegquote Kampf 1..5 im Durchlauf: ${beginnerByFight.map((p) => `${p.toFixed(0)}%`).join(' / ')}`);

console.log('\n=== Ein Teil weglassen (normale Kämpfe, geübt): größter Gewinn je Slot in Punkten ===');
console.log('| Arena | Paare | volle Zufallsaufbauten Ø Sieg% | R-Arm | Rumpf | Beine | Energie |');
console.log('|---|---:|---:|---:|---:|---:|---:|');
for (const o of omission) {
    const cells = Object.values(o.worst).map((p) => `${(p.to - p.from).toFixed(1)} (${p.from.toFixed(0)} -> ${p.to.toFixed(0)}%)`);
    console.log(`| ${o.arenaId} | ${o.pairs} | ${o.fullPct.toFixed(1)}% | ${cells.join(' | ')} |`);
}

console.log('\n=== Boss 1 als Anfänger ===');
console.log(`- Siege mit den ${beginnerBoss.bots} Bots nach 5 Siegen: ${beginnerBoss.winPct.toFixed(1)}% (${beginnerBoss.fights} Kämpfe)`);
console.log(`- Kämpfe bis zum ersten Sieg gegen Boss 1: Median ${formatFights(beginnerBoss.medianFights)}, P90 ${formatFights(beginnerBoss.p90Fights)} (${beginnerBoss.runs} Läufe)`);

console.log(`\nLaufzeit: ${elapsedSec}s`);

console.log('\n=== Zielprüfung ===');
let allOk = true;
for (const c of checks) {
    console.log(`${c.ok ? 'PASS' : 'FAIL'} | ${c.name}: ${c.value}`);
    if (!c.ok) allOk = false;
}

if (!allOk) {
    process.exitCode = 1;
}
