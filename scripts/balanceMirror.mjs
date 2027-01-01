/**
 * Mirror & strategy matchup runner extracted for parallel worker execution.
 */
import { ALL_PARTS } from '../js/data/parts.js';
import { createBattle, step } from '../js/services/battleSim.js';
import { chooseStrategyInputs, createAiStartDelays } from './balanceStrategies.mjs';

export const FIGHTS_PER_MAIN_PAIR = 1200; // 600 normal + 600 side-swapped (400 per price tier)
export const FIGHTS_PER_SIDE_PAIR = 9600; // mirrors, target "Seite A/B" ±3: one standard error is 0.51
export const FIGHTS_PER_TIER = 400;       // 200 normal + 200 side-swapped per tier
const MAX_TICKS = 4000;                   // 200s safety cap

function clonePart(id, instanceId) {
    const base = ALL_PARTS.find((p) => p.id === id);
    if (!base) throw new Error(`Unknown part: ${id}`);
    return {
        ...JSON.parse(JSON.stringify(base)),
        instanceId,
        currentHP: base.stats?.hp ?? 50,
    };
}

export const TIER_TEMPLATES = {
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

export const ALL_TEMPLATES = [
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

export function measureMatchupBySpec({ label, strat1, strat2, tier = null, totalFights = FIGHTS_PER_MAIN_PAIR }) {
    const templates = tier ? TIER_TEMPLATES[tier] : ALL_TEMPLATES;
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
        tier,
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
