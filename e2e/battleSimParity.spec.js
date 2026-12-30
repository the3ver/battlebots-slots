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

test.describe('Battle Simulation Node vs Browser Parity', () => {
    test('produces identical final state and events in Node and Chromium for the same seed and inputs', async ({ page }) => {
        const robotA = {
            'L-Arm': clonePart('wpn013', 'a-larm'), // Ionen-Disruptor (energy_drain)
            'R-Arm': clonePart('wpn006', 'a-rarm'), // Nagelkanone
            'Rumpf': clonePart('arm010', 'a-rumpf'), // Energieschild-Generator (shield_recharge + energyGen)
            'Beine': clonePart('leg009', 'a-beine'), // Ionen-Triebwerke (dodge + speed + energyGen)
            'Energie': clonePart('pwr009', 'a-energie'), // Overdrive-Kondensator (initial_boost)
        };
        const robotB = {
            'L-Arm': clonePart('wpn014', 'b-larm'), // Vibro-Klinge (armor_pierce)
            'R-Arm': clonePart('wpn016', 'b-rarm'), // Klinge des Kriegsherrn (lifesteal)
            'Rumpf': clonePart('arm011', 'b-rumpf'), // Dornenpanzer (damage_reflect)
            'Beine': clonePart('leg013', 'b-beine'), // Chrono-Antrieb (cooldown_haste)
            'Energie': clonePart('pwr004', 'b-energie'), // Fusionskern
        };
        const seed = 20261230;

        // Run in Node and record the exact per-tick input list
        const nodeState = createBattle({ robotA, robotB, seed });
        const inputList = [];
        const nodeEvents = [];

        while (!nodeState.ended && nodeState.tick < 2000) {
            const aInputs = chooseInputs(nodeState, 'a');
            const bInputs = chooseInputs(nodeState, 'b');
            if (nodeState.tick === 10 || nodeState.tick === 120) {
                aInputs.push({ type: 'dash' });
            }
            if (nodeState.tick === 25 || nodeState.tick === 130) {
                bInputs.push({ type: 'dash' });
            }
            const tickInputs = { a: aInputs, b: bInputs };
            inputList.push(tickInputs);
            nodeEvents.push(...step(nodeState, tickInputs));
        }

        expect(nodeState.ended).toBe(true);
        expect(inputList.length).toBeGreaterThan(10);

        // Run the exact same battle in Browser via ES module import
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
});
