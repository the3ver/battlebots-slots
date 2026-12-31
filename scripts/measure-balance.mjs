/**
 * Balance measurement script for Battlebots-Slots (Task 6: Kampfentscheidungen).
 * Runs equally-strong mirror battles with swapped sides across cheap, mid, and expensive tiers.
 *
 * Usage: npm run balance
 */
import { ALL_PARTS } from '../js/data/parts.js';
import { SLOT_HP_MULTIPLIER, WEAPON_EFFECTIVENESS, AI_TUNING } from '../js/data/weaponEffectiveness.js';
import { createBattle, step } from '../js/services/battleSim.js';
import { chooseStrategyInputs, createAiStartDelays } from './balanceStrategies.mjs';

const FIGHTS_PER_MAIN_PAIR = 1200; // 600 normal + 600 side-swapped (400 per price tier)
const FIGHTS_PER_TIER = 400;       // 200 normal + 200 side-swapped per tier
const MAX_TICKS = 4000;            // 200s safety cap

function clonePart(id, instanceId) {
    const base = ALL_PARTS.find((p) => p.id === id);
    if (!base) throw new Error(`Unknown part: ${id}`);
    return {
        ...JSON.parse(JSON.stringify(base)),
        instanceId,
        currentHP: base.stats?.hp ?? 50,
    };
}

// Equally-strong mirror templates grouped by price tier (billig, mittel, teuer), spanning all 5 weapon categories.
const TIER_TEMPLATES = {
    billig: [
        { name: 'Billig Stich/Schlag', lArm: 'wpn001', rArm: 'wpn002', rumpf: 'arm001', beine: 'leg001', energie: 'pwr001' },
        { name: 'Billig Klinge/Stich', lArm: 'wpn003', rArm: 'wpn004', rumpf: 'arm002', beine: 'leg002', energie: 'pwr002' },
        { name: 'Billig Schlag/Klinge', lArm: 'wpn002', rArm: 'wpn003', rumpf: 'arm003', beine: 'leg003', energie: 'pwr003' },
        { name: 'Billig Energie/Stich', lArm: 'wpn005', rArm: 'wpn004', rumpf: 'arm003', beine: 'leg003', energie: 'pwr003' },
    ],
    mittel: [
        { name: 'Mittel Energie/Klinge', lArm: 'wpn005', rArm: 'wpn009', rumpf: 'arm005', beine: 'leg004', energie: 'pwr004' },
        { name: 'Mittel Stich/Schlag', lArm: 'wpn006', rArm: 'wpn007', rumpf: 'arm006', beine: 'leg005', energie: 'pwr005' },
        { name: 'Mittel Energie/Stich', lArm: 'wpn008', rArm: 'wpn006', rumpf: 'arm007', beine: 'leg006', energie: 'pwr006' },
        { name: 'Mittel Klinge/Explosiv', lArm: 'wpn009', rArm: 'wpn011', rumpf: 'arm007', beine: 'leg007', energie: 'pwr007' },
    ],
    teuer: [
        { name: 'Teuer Energie/Schlag', lArm: 'wpn013', rArm: 'wpn012', rumpf: 'arm009', beine: 'leg009', energie: 'pwr008' },
        { name: 'Teuer Klinge/Stich', lArm: 'wpn014', rArm: 'wpn015', rumpf: 'arm011', beine: 'leg010', energie: 'pwr010' },
        { name: 'Teuer Klinge/Energie', lArm: 'wpn016', rArm: 'wpn017', rumpf: 'arm012', beine: 'leg012', energie: 'pwr011' },
        { name: 'Teuer Schlag/Explosiv', lArm: 'wpn012', rArm: 'wpn011', rumpf: 'arm009', beine: 'leg008', energie: 'pwr009' },
    ],
};

const ALL_TEMPLATES = [
    ...TIER_TEMPLATES.billig,
    ...TIER_TEMPLATES.mittel,
    ...TIER_TEMPLATES.teuer,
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
    const startDelaysA = stratA === 'ai' ? createAiStartDelays(sim, 'a', seed) : null;
    const startDelaysB = stratB === 'ai' ? createAiStartDelays(sim, 'b', seed) : null;

    while (!sim.ended && sim.tick < MAX_TICKS) {
        const inputs = {
            a: chooseStrategyInputs(sim, 'a', stratA, { startDelays: startDelaysA }),
            b: chooseStrategyInputs(sim, 'b', stratB, { startDelays: startDelaysB }),
        };
        step(sim, inputs);
    }

    return {
        winner: sim.result?.winner ?? null,
        reason: sim.result?.reason ?? 'timeout',
        durationSec: sim.timeMs / 1000,
    };
}

function measureMatchup(label, strat1, strat2, templates = ALL_TEMPLATES, totalFights = FIGHTS_PER_MAIN_PAIR) {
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
        const tpl = templates[i % templates.length];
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
    const torsoPct = (reasons.torso / totalFights) * 100;
    const tkoPct = (reasons.tko / totalFights) * 100;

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
        torsoPct,
        tkoPct,
        reasons,
    };
}

const t0 = performance.now();

const mainResults = [
    measureMatchup('Kategorie vs Zufall', 'category_smart', 'random'),
    measureMatchup('Kategorie vs Immer Rumpf', 'category_smart', 'always_torso'),
    measureMatchup('Kategorie vs Immer Waffen', 'category_smart', 'always_weapons'),
    measureMatchup('Kategorie vs Schwächstes Teil', 'category_smart', 'weakest_first'),
    measureMatchup('Immer Waffen vs Zufall', 'always_weapons', 'random'),
    measureMatchup('Immer Waffen vs Gegner-KI', 'always_weapons', 'ai'),
    measureMatchup('Schwächstes Teil vs Zufall', 'weakest_first', 'random'),
    measureMatchup('Schwächstes Teil vs Gegner-KI', 'weakest_first', 'ai'),
    measureMatchup('Kategorie (Mensch ~400ms) vs KI', 'category_human', 'ai'),
    measureMatchup('Gegner-KI vs Zufall', 'ai', 'random'),
    measureMatchup('Spiegel (Kategorie)', 'category_smart', 'category_smart'),
    measureMatchup('Spiegel (Gegner-KI)', 'ai', 'ai'),
];

const tierResults = [];
for (const [tier, templates] of Object.entries(TIER_TEMPLATES)) {
    const humanVsAi = measureMatchup(`${tier}: Mensch vs KI`, 'category_human', 'ai', templates, FIGHTS_PER_TIER);
    const catVsWpn = measureMatchup(`${tier}: Kat vs Waffen`, 'category_smart', 'always_weapons', templates, FIGHTS_PER_TIER);
    const catVsTorso = measureMatchup(`${tier}: Kat vs Rumpf`, 'category_smart', 'always_torso', templates, FIGHTS_PER_TIER);
    const catVsWeak = measureMatchup(`${tier}: Kat vs Schwach`, 'category_smart', 'weakest_first', templates, FIGHTS_PER_TIER);
    tierResults.push({ tier, humanVsAi, catVsWpn, catVsTorso, catVsWeak });
}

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
