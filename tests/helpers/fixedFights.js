/**
 * Feste Kämpfe mit festen Eingaben, in Node und im Browser ladbar. Ihr Verlauf ist der
 * Fingerabdruck der Kampfregeln: Weicht er ab, rechnen zwei Stände verschieden.
 */
import { ALL_PARTS } from '../../js/data/parts.js';
import { createBattle, step, ROBOT_SLOTS } from '../../js/services/battleSim.js';
import {
    createLockstep, checksumState, encodeFrame, decodeFrame, FRAME_LIMIT, INPUT_DELAY_TICKS, CHECKSUM_INTERVAL_TICKS,
} from '../../js/net/lockstep.js';
import { createLocalOnlineBotCopy } from '../../js/net/botPayload.js';
import { battleRobot } from '../../js/net/onlineMatch.js';

const bySlot = (slot) => ALL_PARTS.filter((p) => p.slot === slot && p.type !== 'Werkzeug');
const arms = bySlot('Arm');
const pools = [arms, arms, bySlot('Rumpf'), bySlot('Beine'), bySlot('Energie')];
const full = (part, slot, side) => part && {
    ...JSON.parse(JSON.stringify(part)), instanceId: `${side}-${slot}`, currentHP: part.stats.hp,
};
const robot = (parts, side) => Object.fromEntries(ROBOT_SLOTS.map((slot, i) => [slot, full(parts[i], slot, side) ?? null]));
/** Bot-Aufbau wie im Online-Kampf. */
const onlineRobot = (parts, side) => battleRobot(
    createLocalOnlineBotCopy(Object.fromEntries(ROBOT_SLOTS.map((slot, i) => [slot, parts[i]]))), side,
);
const mixed = (n) => pools.map((pool, i) => pool[(n + i * 3) % pool.length]);
const setParts = ALL_PARTS.filter((p) => p.setName);
const withSet = (count, n) => {
    const parts = mixed(n);
    setParts.slice(0, count).forEach((part) => {
        const i = part.slot === 'Arm' ? (parts[0].setName ? 1 : 0) : ['', '', 'Rumpf', 'Beine', 'Energie'].indexOf(part.slot);
        parts[i] = part;
    });
    return parts;
};

export function fixedBuilds() {
    const longest = Math.max(...pools.map((pool) => pool.length));
    const builds = Array.from({ length: longest }, (_, n) => mixed(n));
    for (const count of [2, 3, 4]) builds.push(withSet(count, count * 7));
    return builds;
}

function scripted(tick, side, focus) {
    const offset = side === 'a' ? 0 : 2;
    const actions = ['L-Arm', 'R-Arm'].map((slot, i) => ({
        type: 'attack',
        slot,
        targetSlot: focus ?? ROBOT_SLOTS[(Math.floor(tick / 60) + i + offset) % (ROBOT_SLOTS.length + 1)],
    }));
    // Häufiger als die Abklingzeit, damit sie den Takt bestimmt.
    if (side === 'a' || tick % 130 === 5) actions.push({ type: 'dash' });
    return decodeFrame(encodeFrame(actions)).actions;
}

const snapshot = (s) => [s.tick, s.rng, s.ended, s.result, ...['a', 'b'].map((key) => {
    const side = s.sides[key];
    return [side.currentEnergy, side.maxEnergy, side.energyRegen, side.lastAttackMs, side.lastDashMs,
        side.lastStandUsed, side.setReviveUsed, ROBOT_SLOTS.map((slot) => side.parts[slot]?.currentHP ?? null)];
})];

/** Paarungen: alle Aufbauten reihum, dazu Rumpf-Beschuss auf die volle Set-Rüstung. */
function fights() {
    const builds = fixedBuilds();
    const rounds = builds.map((build, n) => ({ a: build, b: builds[(n + 5) % builds.length] }));
    const fullSet = builds.at(-1);
    for (let n = 0; n < 6; n++) rounds.push({ a: fullSet, b: builds[n * 3], focusB: 'Rumpf' });
    // Ohne Rumpf tritt der Basis-Rumpf an: einseitig, beidseitig und über den Online-Weg
    const bare = (build) => build.map((part, i) => (i === 2 ? null : part));
    rounds.push({ a: bare(builds[1]), b: builds[2], focusB: 'Rumpf' });
    rounds.push({ a: bare(builds[3]), b: bare(builds[4]), focusB: 'Rumpf' });
    rounds.push({ a: bare(builds[5]), b: bare(builds[6]), focusB: 'Rumpf', online: true });
    return rounds;
}

/**
 * Was außerhalb der Simulation auf beiden Seiten gleich sein muss: Nummern der Eingaben,
 * Prüfsumme über den Kampfzustand (Bot-Aufbau wie online) und der Ausgang beim Aufgeben.
 */
function protocolRules() {
    const frames = Array.from({ length: FRAME_LIMIT }, (_, frame) => decodeFrame(frame));
    const builds = fixedBuilds();
    const surrenders = [['a'], ['b'], ['a', 'b']].map((who) => {
        const sim = createBattle({ robotA: onlineRobot(builds[0], 'a'), robotB: onlineRobot(builds[1], 'b'), seed: 1 });
        const sumAtStart = checksumState(sim);
        const sides = ['a', 'b'].map((side) => createLockstep({ sim: structuredClone(sim), ownSide: side }));
        sides.forEach((lockstep, i) => {
            if (who.includes(['a', 'b'][i])) lockstep.press({ type: 'surrender' });
        });
        // Nur Seite a rechnet, b liefert ihre Eingaben.
        for (let tick = 0; tick <= 2 * INPUT_DELAY_TICKS; tick++) {
            sides[1].advance();
            sides[0].receive(sides[1].outgoing());
            sides[1].receive(sides[0].outgoing());
            sides[0].advance();
        }
        return [sumAtStart, sides[0].final()];
    });
    return [frames, frames.map(({ actions }) => encodeFrame(actions)), surrenders];
}

/** Alle festen Kämpfe: Zwischenstände jede Sekunde und Endstand, dazu alle Ereignisarten. */
export function runFixedFights() {
    const states = [[INPUT_DELAY_TICKS, CHECKSUM_INTERVAL_TICKS], protocolRules()];
    const eventTypes = new Set();
    let baseTorsoSides = 0;
    fights().forEach(({ a, b, focusB, online }, n) => {
        const build = online ? onlineRobot : robot;
        const state = createBattle({ robotA: build(a, 'a'), robotB: build(b, 'b'), seed: 1000 + n });
        baseTorsoSides += Object.values(state.sides).filter((side) => side.parts.Rumpf?.baseTorso).length;
        while (!state.ended && state.tick < 2400) {
            const events = step(state, { a: scripted(state.tick, 'a'), b: scripted(state.tick, 'b', focusB) });
            events.forEach((event) => eventTypes.add(event.type));
            if (state.tick % CHECKSUM_INTERVAL_TICKS === 0 || state.ended) states.push(snapshot(state));
        }
    });
    return { states, eventTypes: [...eventTypes].sort(), baseTorsoSides };
}

/** FNV-1a, ohne node:crypto, damit der Browser denselben Wert rechnen kann. */
export function hashText(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return (h >>> 0).toString(16);
}

export const rulesFingerprint = () => hashText(JSON.stringify(runFixedFights().states));
