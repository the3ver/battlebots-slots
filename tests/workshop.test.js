import { describe, it, expect, beforeEach } from 'vitest';
import {
    calculateRepairDiscount,
    calculateRepairCost,
    calculateSellPrice,
    equipItem,
    unequipItem,
    equipAll,
    unequipAll,
    repairItem,
    sellItem,
    getActiveSetBonuses
} from '../js/services/workshop.js';
import { createInitialPlayer } from '../js/state/gameState.js';

describe('Workshop Service', () => {
    let player;

    beforeEach(() => {
        player = createInitialPlayer();
    });

    describe('calculateRepairDiscount', () => {
        it('returns 0 when no tools are owned', () => {
            expect(calculateRepairDiscount([])).toBe(0);
            expect(calculateRepairDiscount(null)).toBe(0);
        });

        it('sums up repair discounts from tools', () => {
            const tools = [
                { special: { effect: 'repair_discount', value: 0.10 } },
                { special: { effect: 'repair_discount', value: 0.25 } }
            ];
            expect(calculateRepairDiscount(tools)).toBeCloseTo(0.35);
        });
    });

    describe('calculateRepairCost', () => {
        const item = {
            id: 'test-part',
            cost: 100,
            stats: { hp: 100 },
            currentHP: 50
        };

        it('calculates 50% damage repair cost correctly without tools', () => {
            // (100 / 2) * (50 / 100) = 25
            const cost = calculateRepairCost(item, []);
            expect(cost).toBe(25);
        });

        it('applies tool discounts properly', () => {
            const tools = [{ special: { effect: 'repair_discount', value: 0.20 } }];
            // base = 25, discounted = Math.ceil(25 * 0.8) = 20
            const cost = calculateRepairCost(item, tools);
            expect(cost).toBe(20);
        });

        it('returns 0 if item is at max HP', () => {
            const fullItem = { ...item, currentHP: 100 };
            expect(calculateRepairCost(fullItem, [])).toBe(0);
        });

        it('returns at least 1 credit for damaged items', () => {
            const cheapItem = { id: 'wpn000', cost: 1, stats: { hp: 100 }, currentHP: 99 };
            expect(calculateRepairCost(cheapItem, [])).toBe(1);
        });
    });

    describe('calculateSellPrice', () => {
        it('calculates 75% of cost minus repair cost', () => {
            const item = {
                id: 'test-part',
                cost: 100,
                stats: { hp: 100 },
                currentHP: 100
            };
            // Full HP: 75% of 100 = 75
            expect(calculateSellPrice(item, [])).toBe(75);

            // Damaged (repair cost = 25): 75 - 25 = 50
            const damaged = { ...item, currentHP: 50 };
            expect(calculateSellPrice(damaged, [])).toBe(50);
        });
    });

    describe('equipItem & unequipItem', () => {
        it('equips weapons into L-Arm first, then R-Arm', () => {
            const weapon1 = { instanceId: 'w1', name: 'Bohrer', type: 'Waffe', slot: 'Arm', stats: { hp: 30 }, currentHP: 30 };
            const weapon2 = { instanceId: 'w2', name: 'Säge', type: 'Waffe', slot: 'Arm', stats: { hp: 40 }, currentHP: 40 };

            player.inventory.push(weapon1, weapon2);

            const res1 = equipItem(player, 'w1');
            expect(res1.success).toBe(true);
            expect(res1.targetSlot).toBe('L-Arm');
            expect(player.robot['L-Arm']).toEqual(weapon1);
            expect(player.inventory).toHaveLength(1);

            const res2 = equipItem(player, 'w2');
            expect(res2.success).toBe(true);
            expect(res2.targetSlot).toBe('R-Arm');
            expect(player.robot['R-Arm']).toEqual(weapon2);
            expect(player.inventory).toHaveLength(0);
        });

        it('unequips item back to inventory', () => {
            const torso = { instanceId: 't1', name: 'Panzer', type: 'Panzerung', slot: 'Rumpf', stats: { hp: 100 }, currentHP: 100 };
            player.robot['Rumpf'] = torso;

            const res = unequipItem(player, 'Rumpf');
            expect(res.success).toBe(true);
            expect(player.robot['Rumpf']).toBeNull();
            expect(player.inventory).toHaveLength(1);
            expect(player.inventory[0].instanceId).toBe('t1');
        });

        it('replaces occupied slot and puts old item in inventory', () => {
            const oldLegs = { instanceId: 'l1', name: 'Alte Beine', type: 'Antrieb', slot: 'Beine', stats: { hp: 50 } };
            const newLegs = { instanceId: 'l2', name: 'Neue Beine', type: 'Antrieb', slot: 'Beine', stats: { hp: 100 } };

            player.robot['Beine'] = oldLegs;
            player.inventory.push(newLegs);

            const res = equipItem(player, 'l2');
            expect(res.success).toBe(true);
            expect(player.robot['Beine']).toEqual(newLegs);
            expect(player.inventory).toHaveLength(1);
            expect(player.inventory[0]).toEqual(oldLegs);
        });
    });

    describe('repairItem & sellItem', () => {
        it('repairs damaged item and deducts credits', () => {
            player.credits = 100;
            const item = { instanceId: 'wp1', cost: 60, stats: { hp: 100 }, currentHP: 50 };
            player.inventory.push(item);

            // repair cost: Math.ceil(30 * 0.5) = 15
            const res = repairItem(player, 'wp1');
            expect(res.success).toBe(true);
            expect(item.currentHP).toBe(100);
            expect(player.credits).toBe(85);
        });

        it('prevents repair if not enough credits', () => {
            player.credits = 5;
            const item = { instanceId: 'wp1', cost: 100, stats: { hp: 100 }, currentHP: 20 };
            player.inventory.push(item);

            const res = repairItem(player, 'wp1');
            expect(res.success).toBe(false);
            expect(item.currentHP).toBe(20);
            expect(player.credits).toBe(5);
        });

        it('sells item and adds credits to player', () => {
            player.credits = 50;
            const item = { instanceId: 'arm1', cost: 100, stats: { hp: 100 }, currentHP: 100 };
            player.inventory.push(item);

            const res = sellItem(player, 'arm1');
            expect(res.success).toBe(true);
            expect(res.price).toBe(75);
            expect(player.credits).toBe(125);
            expect(player.inventory).toHaveLength(0);
        });
    });

    describe('getActiveSetBonuses', () => {
        it('counts equipped set items correctly', () => {
            const robot = {
                'L-Arm': { setName: 'Waffen des Blutsaugers' },
                'R-Arm': { setName: 'Waffen des Blutsaugers' },
                'Rumpf': { setName: 'Waffen des Blutsaugers' },
                'Beine': null,
                'Energie': { name: 'Batterie' }
            };

            const bonuses = getActiveSetBonuses(robot);
            expect(bonuses['Waffen des Blutsaugers']).toBe(3);
        });
    });

    describe('equipAll & unequipAll', () => {
        it('equips best matching items from inventory into empty slots', () => {
            player.inventory = [
                { instanceId: 'wp1', slot: 'Arm', name: 'Bohrer', cost: 20 },
                { instanceId: 'wp2', slot: 'Arm', name: 'Laser', cost: 80 },
                { instanceId: 'wp3', slot: 'Arm', name: 'Super-Laser', cost: 120 },
                { instanceId: 'torso1', slot: 'Rumpf', name: 'Platte', cost: 30 },
                { instanceId: 'legs1', slot: 'Beine', name: 'Räder', cost: 25 },
                { instanceId: 'pwr1', slot: 'Energie', name: 'Batterie', cost: 15 }
            ];

            const res = equipAll(player);
            expect(res.success).toBe(true);
            expect(res.equippedCount).toBe(5);

            // Rumpf, Beine, Energie equipped
            expect(player.robot['Rumpf'].instanceId).toBe('torso1');
            expect(player.robot['Beine'].instanceId).toBe('legs1');
            expect(player.robot['Energie'].instanceId).toBe('pwr1');

            // Arms equipped with highest cost weapons (120 and 80)
            expect(player.robot['L-Arm'].cost).toBe(120);
            expect(player.robot['R-Arm'].cost).toBe(80);

            // Cheapest weapon remains in inventory
            expect(player.inventory).toHaveLength(1);
            expect(player.inventory[0].instanceId).toBe('wp1');
        });

        it('unequips all equipped items into inventory', () => {
            player.robot = {
                'L-Arm': { instanceId: 'wp1', slot: 'Arm' },
                'R-Arm': { instanceId: 'wp2', slot: 'Arm' },
                'Rumpf': { instanceId: 't1', slot: 'Rumpf' },
                'Beine': null,
                'Energie': { instanceId: 'e1', slot: 'Energie' }
            };
            player.inventory = [];

            const res = unequipAll(player);
            expect(res.success).toBe(true);
            expect(res.unequippedCount).toBe(4);
            expect(player.inventory).toHaveLength(4);
            expect(Object.values(player.robot).every(p => p === null)).toBe(true);
        });
    });
});
