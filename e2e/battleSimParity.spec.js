import { test, expect } from '@playwright/test';
import { ALL_PARTS } from '../js/data/parts.js';
import { createBattle, step, chooseInputs } from '../js/services/battleSim.js';

function clonePart(id, instanceId) {
    const part = ALL_PARTS.find(p => p.id === id);
    if (!part) throw new Error(`Unknown part id: ${id}`);
    return {
        ...JSON.parse(JSON.stringify(part)),
        instanceId,
        currentHP: part.stats?.hp ?? 50,
    };
}

function buildMixedEffectsBots() {
    return {
        robotA: {
            'L-Arm': clonePart('wpn013', 'a-larm'), // Ionen-Disruptor (energy_drain)
            'R-Arm': clonePart('wpn006', 'a-rarm'), // Nagelkanone
            'Rumpf': clonePart('arm010', 'a-rumpf'), // Energieschild-Generator (shield_recharge + energyGen)
            'Beine': clonePart('leg009', 'a-beine'), // Ionen-Triebwerke (dodge + speed + energyGen)
            'Energie': clonePart('pwr009', 'a-energie'), // Overdrive-Kondensator (initial_boost)
        },
        robotB: {
            'L-Arm': clonePart('wpn014', 'b-larm'), // Vibro-Klinge (armor_pierce)
            'R-Arm': clonePart('wpn016', 'b-rarm'), // Klinge des Kriegsherrn (lifesteal)
            'Rumpf': clonePart('arm011', 'b-rumpf'), // Dornenpanzer (damage_reflect)
            'Beine': clonePart('leg013', 'b-beine'), // Chrono-Antrieb (cooldown_haste)
            'Energie': clonePart('pwr004', 'b-energie'), // Fusionskern
        },
    };
}

function buildBloodsuckerSetBots() {
    return {
        robotA: {
            'L-Arm': clonePart('wpn018', 'v-larm'), // Vampirzähne (Set)
            'R-Arm': clonePart('wpn017', 'v-rarm'), // Partikel-Kanone (rampage)
            'Rumpf': clonePart('arm014', 'v-rumpf'), // Vampirumhang (Set)
            'Beine': clonePart('leg014', 'v-beine'), // Fledermausflügel (Set)
            'Energie': clonePart('pwr013', 'v-energie'), // Stählerner Blutspender (Set)
        },
        robotB: {
            'L-Arm': clonePart('wpn015', 'b-larm'), // Railgun
            'R-Arm': clonePart('wpn012', 'b-rarm'), // Schock-Hammer
            'Rumpf': clonePart('arm013', 'b-rumpf'), // Unzerstörbarer Kern (last_stand)
            'Beine': clonePart('leg012', 'b-beine'), // Phasen-Teleporter (dodge_chance)
            'Energie': clonePart('pwr011', 'b-energie'), // Singularitäts-Reaktor (cooldown_reduction)
        },
    };
}

const SCENARIOS = [
    {
        name: 'mixed special effects (integer seed 20261230)',
        ...buildMixedEffectsBots(),
        seed: 20261230,
        startDelaysB: { 'L-Arm': 350, 'R-Arm': 800 },
        injectInvalid: false,
    },
    {
        name: 'Bloodsucker 4-piece set vs last_stand/dodge (seed 0 + invalid inputs)',
        ...buildBloodsuckerSetBots(),
        seed: 0,
        startDelaysB: { 'L-Arm': 500, 'R-Arm': 1200 },
        injectInvalid: true,
    },
    {
        name: 'Bloodsucker set reversed keys (string seed "seed-ä-€" + invalid inputs)',
        robotA: Object.fromEntries(Object.entries(buildBloodsuckerSetBots().robotA).reverse()),
        robotB: Object.fromEntries(Object.entries(buildBloodsuckerSetBots().robotB).reverse()),
        seed: 'seed-ä-€',
        startDelaysB: null,
        injectInvalid: true,
    },
    {
        name: 'mixed special effects (max uint32 seed 4294967295 + invalid inputs)',
        ...buildMixedEffectsBots(),
        seed: 4294967295,
        startDelaysB: { 'L-Arm': 150 },
        injectInvalid: true,
    },
];

test.describe('Battle Simulation Node vs Browser Parity', () => {
    for (const scenario of SCENARIOS) {
        test(`produces identical final state and events in Node and Chromium: ${scenario.name}`, async ({ page }) => {
            const { robotA, robotB, seed, startDelaysB, injectInvalid } = scenario;

            const nodeState = createBattle({ robotA, robotB, seed });
            const inputList = [];
            const nodeEvents = [];

            while (!nodeState.ended && nodeState.tick < 2000) {
                const aInputs = chooseInputs(nodeState, 'a');
                const bInputs = chooseInputs(nodeState, 'b', startDelaysB ? { startDelays: startDelaysB } : {});

                if (nodeState.tick === 10 || nodeState.tick === 120) {
                    aInputs.push({ type: 'dash' });
                }
                if (nodeState.tick === 25 || nodeState.tick === 130) {
                    bInputs.push({ type: 'dash' });
                }
                if (injectInvalid && nodeState.tick % 7 === 0) {
                    aInputs.push(
                        null,
                        { type: 'unknown' },
                        { type: 'attack', slot: 'nope' },
                        { type: 'attack', slot: '__proto__', targetSlot: '__proto__' },
                        { type: 'attack', slot: 'Rumpf', targetSlot: 'Rumpf' },
                        { type: 'attack', slot: 42 },
                        { type: 'dash' },
                        { type: 'dash' },
                    );
                    bInputs.push(
                        { type: 'attack', slot: 'constructor', targetSlot: 'constructor' },
                        { type: 'attack', slot: 'L-Arm', targetSlot: 'NichtVorhanden' },
                        { type: 'attack', slot: 'L-Arm', targetSlot: 'Rumpf' },
                    );
                }

                const tickInputs = { a: aInputs, b: bInputs };
                inputList.push(tickInputs);
                nodeEvents.push(...step(nodeState, tickInputs));
            }

            expect(nodeState.ended).toBe(true);
            expect(inputList.length).toBeGreaterThan(10);

            await page.goto('/');
            const browserResult = await page.evaluate(async ({ robotA, robotB, seed, inputList }) => {
                const { createBattle, step } = await import('/js/services/battleSim.js');
                const state = createBattle({ robotA, robotB, seed });
                const events = [];
                for (const tickInputs of inputList) {
                    events.push(...step(state, tickInputs));
                }
                return { state, events };
            }, { robotA, robotB, seed, inputList });

            expect(browserResult.state).toEqual(nodeState);
            expect(browserResult.events).toEqual(nodeEvents);
        });
    }
});
