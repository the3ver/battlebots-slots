/**
 * Balance measurement script for Battlebots-Slots (Task 6: Kampfentscheidungen).
 * Runs >= 2000 battles per strategy matchup with equally strong bots and swapped sides.
 *
 * Usage: npm run balance
 */
import { ALL_PARTS } from '../js/data/parts.js';
import { WEAPON_EFFECTIVENESS } from '../js/data/weaponEffectiveness.js';
import { createBattle, step, chooseInputs } from '../js/services/battleSim.js';

const FIGHTS_PER_PAIR = 2000; // 1000 normal + 1000 side-swapped
const MAX_TICKS = 4000; // 200 seconds safety cap

function clonePart(id, instanceId) {
    const base = ALL_PARTS.find((p) => p.id === id);
    if (!base) throw new Error(`Unknown part: ${id}`);
    return {
        ...JSON.parse(JSON.stringify(base)),
        instanceId,
        currentHP: base.stats?.hp ?? 50,
    };
}

// Diverse equally-strong mirror templates spanning early, mid, and late tiers and all 5 weapon categories.
const BOT_TEMPLATES = [
    // Tier 1: Energie + Klinge (mid)
    { name: 'Mid Energie/Klinge', lArm: 'wpn005', rArm: 'wpn003', rumpf: 'arm005', beine: 'leg004', energie: 'pwr004' },
    // Tier 2: Stich + Schlag (mid)
    { name: 'Mid Stich/Schlag', lArm: 'wpn006', rArm: 'wpn007', rumpf: 'arm006', beine: 'leg005', energie: 'pwr005' },
    // Tier 3: Energie + Stich (mid-high)
    { name: 'Mid-High Energie/Stich', lArm: 'wpn008', rArm: 'wpn006', rumpf: 'arm007', beine: 'leg006', energie: 'pwr006' },
    // Tier 4: Klinge + Explosiv (high)
    { name: 'High Klinge/Explosiv', lArm: 'wpn009', rArm: 'wpn011', rumpf: 'arm007', beine: 'leg007', energie: 'pwr007' },
    // Tier 5: Energie + Klinge (high)
    { name: 'High Energie/Klinge', lArm: 'wpn010', rArm: 'wpn009', rumpf: 'arm009', beine: 'leg008', energie: 'pwr007' },
    // Tier 6: Energie + Schlag (late)
    { name: 'Late Energie/Schlag', lArm: 'wpn013', rArm: 'wpn012', rumpf: 'arm009', beine: 'leg009', energie: 'pwr008' },
    // Tier 7: Klinge + Stich (late)
    { name: 'Late Klinge/Stich', lArm: 'wpn014', rArm: 'wpn015', rumpf: 'arm011', beine: 'leg010', energie: 'pwr010' },
    // Tier 8: Beginner Stich + Klinge
    { name: 'Early Stich/Klinge', lArm: 'wpn004', rArm: 'wpn003', rumpf: 'arm003', beine: 'leg003', energie: 'pwr003' },
];

function buildBot(template, prefix) {
    return {
        'L-Arm': clonePart(template.lArm, `${prefix}-larm`),
        'R-Arm': clonePart(template.rArm, `${prefix}-rarm`),
        'Rumpf': clonePart(template.rumpf, `${prefix}-rumpf`),
        'Beine': clonePart(template.beine, `${prefix}-beine`),
        'Energie': clonePart(template.energie, `${prefix}-energie`),
    };
}

function runSingleFight(template, stratA, stratB, seed) {
    const botA = buildBot(template, 'a');
    const botB = buildBot(template, 'b');
    const sim = createBattle({ robotA: botA, robotB: botB, seed });

    while (!sim.ended && sim.tick < MAX_TICKS) {
        const inputs = {
            a: chooseInputs(sim, 'a', { strategy: stratA }),
            b: chooseInputs(sim, 'b', { strategy: stratB }),
        };
        step(sim, inputs);
    }

    return {
        winner: sim.result?.winner ?? null,
        reason: sim.result?.reason ?? 'timeout',
        durationSec: sim.timeMs / 1000,
    };
}

function measureMatchup(label, strat1, strat2, totalFights = FIGHTS_PER_PAIR) {
    const half = Math.floor(totalFights / 2);
    let strat1Wins = 0;
    let strat2Wins = 0;
    let draws = 0;
    let sideAWins = 0;
    let sideBWins = 0;
    let totalDurationSec = 0;
    const reasons = { torso: 0, tko: 0, destroyed: 0, draw: 0, timeout: 0 };

    for (let i = 0; i < totalFights; i++) {
        const swapped = i >= half;
        const tpl = BOT_TEMPLATES[i % BOT_TEMPLATES.length];
        const seed = 10000 + i;
        const stratA = swapped ? strat2 : strat1;
        const stratB = swapped ? strat1 : strat2;

        const res = runSingleFight(tpl, stratA, stratB, seed);
        totalDurationSec += res.durationSec;
        reasons[res.reason] = (reasons[res.reason] || 0) + 1;

        if (res.winner === 'a') {
            sideAWins++;
            if (swapped) strat2Wins++;
            else strat1Wins++;
        } else if (res.winner === 'b') {
            sideBWins++;
            if (swapped) strat1Wins++;
            else strat2Wins++;
        } else {
            draws++;
        }
    }

    const decided = strat1Wins + strat2Wins;
    const strat1Pct = decided > 0 ? (strat1Wins / decided) * 100 : 0;
    const strat2Pct = decided > 0 ? (strat2Wins / decided) * 100 : 0;
    const sideAPct = decided > 0 ? (sideAWins / decided) * 100 : 0;
    const sideBPct = decided > 0 ? (sideBWins / decided) * 100 : 0;
    const avgDurationSec = totalDurationSec / totalFights;

    return {
        label,
        totalFights,
        strat1,
        strat2,
        strat1Wins,
        strat2Wins,
        draws,
        strat1Pct,
        strat2Pct,
        sideAPct,
        sideBPct,
        avgDurationSec,
        reasons,
    };
}

const t0 = performance.now();

const results = [
    measureMatchup('Kategorie vs Zufall', 'category_smart', 'random', FIGHTS_PER_PAIR),
    measureMatchup('Kategorie vs Immer Rumpf', 'category_smart', 'always_torso', FIGHTS_PER_PAIR),
    measureMatchup('Gegner-KI vs Zufall', 'ai', 'random', FIGHTS_PER_PAIR),
    measureMatchup('Spiegel (Kategorie)', 'category_smart', 'category_smart', FIGHTS_PER_PAIR),
    measureMatchup('Spiegel (Gegner-KI)', 'ai', 'ai', FIGHTS_PER_PAIR),
];

const elapsedSec = ((performance.now() - t0) / 1000).toFixed(2);

console.log('=== Waffenkategorie-Multiplikatoren ===');
for (const [cat, cfg] of Object.entries(WEAPON_EFFECTIVENESS)) {
    console.log(`- ${cat}: x${cfg.multiplier.toFixed(2)} gg. ${cfg.label} (${cfg.slots.join(', ')})`);
}
console.log('');
console.log('| Matchup | Kämpfe | S1 Sieg% | S2 Sieg% | Remis | Seite A% | Seite B% | Ø Dauer | Ende (Rumpf/TKO) |');
console.log('|---|---:|---:|---:|---:|---:|---:|---:|---|');
for (const r of results) {
    console.log(
        `| ${r.label} | ${r.totalFights} | ${r.strat1Pct.toFixed(1)}% | ${r.strat2Pct.toFixed(1)}% | ${r.draws} | ${r.sideAPct.toFixed(1)}% | ${r.sideBPct.toFixed(1)}% | ${r.avgDurationSec.toFixed(1)}s | ${r.reasons.torso}/${r.reasons.tko} |`
    );
}
console.log(`\nLaufzeit: ${elapsedSec}s`);

const catVsRand = results[0];
const catVsTorso = results[1];
const mirrorCat = results[3];
const mirrorAi = results[4];
const overallAvgDuration = results.reduce((s, r) => s + r.avgDurationSec, 0) / results.length;

const checks = [
    { name: 'Kategorie vs Zufall >= 60%', ok: catVsRand.strat1Pct >= 60, value: `${catVsRand.strat1Pct.toFixed(1)}%` },
    { name: 'Immer Rumpf nicht besser als Kategorie (Kategorie >= 50%)', ok: catVsTorso.strat1Pct >= 50, value: `${catVsTorso.strat1Pct.toFixed(1)}% vs ${catVsTorso.strat2Pct.toFixed(1)}%` },
    { name: 'Ø Kampfdauer 20..60s', ok: overallAvgDuration >= 20 && overallAvgDuration <= 60, value: `${overallAvgDuration.toFixed(1)}s` },
    { name: 'Seite A/B 50% ±3% (Spiegel Kategorie)', ok: Math.abs(mirrorCat.sideAPct - 50) <= 3, value: `A ${mirrorCat.sideAPct.toFixed(1)}% / B ${mirrorCat.sideBPct.toFixed(1)}%` },
    { name: 'Seite A/B 50% ±3% (Spiegel KI)', ok: Math.abs(mirrorAi.sideAPct - 50) <= 3, value: `A ${mirrorAi.sideAPct.toFixed(1)}% / B ${mirrorAi.sideBPct.toFixed(1)}%` },
    { name: 'Laufzeit < 60s', ok: Number(elapsedSec) < 60, value: `${elapsedSec}s` },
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
