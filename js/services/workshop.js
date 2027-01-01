/**
 * Workshop Service for Battlebots-Slots
 */
import { listPrice, resaleBasis } from './pricing.js';

export function calculateRepairDiscount(tools = []) {
    return (tools || []).reduce((acc, tool) => {
        if (tool.special?.effect === 'repair_discount') {
            return acc + (tool.special.value || 0);
        }
        return acc;
    }, 0);
}

export function calculateRepairCost(item, tools = []) {
    if (!item || !item.stats || typeof item.stats.hp !== 'number') return 0;
    const maxHP = item.stats.hp;
    const currentHP = typeof item.currentHP === 'number' ? item.currentHP : maxHP;
    if (currentHP >= maxHP) return 0;

    const totalDiscount = calculateRepairDiscount(tools);
    const missingRatio = (maxHP - currentHP) / maxHP;
    const baseRepairCost = Math.ceil((resaleBasis(item) / 2) * missingRatio);
    const finalCost = Math.ceil(baseRepairCost * (1 - totalDiscount));
    return Math.max(1, finalCost);
}

export function calculateSellPrice(item, tools = []) {
    if (!item || item.loaner) return 0;
    const repairCost = calculateRepairCost(item, tools);
    return Math.max(0, Math.ceil(resaleBasis(item) * 0.75 - repairCost));
}

export function equipItem(player, instanceId, preferredSlot = null) {
    if (!player || !player.inventory) return { success: false, error: 'Ungültiger Spieler' };

    const itemIndex = player.inventory.findIndex(i => i.instanceId === instanceId);
    if (itemIndex === -1) return { success: false, error: 'Gegenstand nicht im Inventar' };

    const item = player.inventory[itemIndex];
    let targetSlot = preferredSlot;

    if (!targetSlot) {
        if (item.slot === 'Arm') {
            if (!player.robot['L-Arm']) targetSlot = 'L-Arm';
            else if (!player.robot['R-Arm']) targetSlot = 'R-Arm';
            else targetSlot = 'L-Arm'; // Fallback: replace L-Arm if explicitly requested or both full
        } else {
            targetSlot = item.slot;
        }
    }

    if (!targetSlot || !(targetSlot in player.robot)) {
        return { success: false, error: `Ungültiger Slot für "${item.name}"` };
    }

    // Wenn Slot bereits belegt ist, alten Gegenstand ins Inventar zurücklegen
    const previousItem = player.robot[targetSlot];
    if (previousItem) {
        player.inventory.push(previousItem);
    }

    // Gegenstand im Roboter ausrüsten und aus Inventar entfernen
    player.robot[targetSlot] = item;
    player.inventory.splice(itemIndex, 1);

    return { success: true, item, targetSlot, previousItem };
}

export function unequipItem(player, slotName) {
    if (!player || !player.robot || !player.robot[slotName]) {
        return { success: false, error: 'Kein Gegenstand im Slot' };
    }

    const item = player.robot[slotName];
    if (!player.inventory) player.inventory = [];
    player.inventory.push(item);
    player.robot[slotName] = null;

    return { success: true, item, slotName };
}

export function repairItem(player, instanceId) {
    if (!player) return { success: false, error: 'Ungültiger Spieler' };

    let item = Object.values(player.robot || {}).find(i => i && i.instanceId === instanceId);
    if (!item) {
        item = (player.inventory || []).find(i => i && i.instanceId === instanceId);
    }

    if (!item) return { success: false, error: 'Gegenstand nicht gefunden' };

    const cost = calculateRepairCost(item, player.tools || []);
    if (cost <= 0) {
        return { success: false, error: 'Gegenstand ist bereits voll funktionsfähig' };
    }

    if (player.credits < cost) {
        return { success: false, error: 'Nicht genug Credits für die Reparatur' };
    }

    player.credits -= cost;
    item.currentHP = item.stats.hp;

    return { success: true, item, cost };
}

export function sellItem(player, instanceId) {
    if (!player || !player.inventory) return { success: false, error: 'Ungültiger Spieler' };

    const itemIndex = player.inventory.findIndex(i => i.instanceId === instanceId);
    if (itemIndex === -1) return { success: false, error: 'Gegenstand nicht im Inventar' };

    const item = player.inventory[itemIndex];
    const price = calculateSellPrice(item, player.tools || []);

    player.inventory.splice(itemIndex, 1);
    player.credits += price;

    return { success: true, item, price };
}

export function getActiveSetBonuses(robot) {
    const equippedSets = {};
    if (!robot) return equippedSets;

    Object.values(robot).forEach(item => {
        if (item && item.setName) {
            equippedSets[item.setName] = (equippedSets[item.setName] || 0) + 1;
        }
    });

    return equippedSets;
}

export function equipAll(player) {
    if (!player || !player.robot || !player.inventory) return { success: false, equippedCount: 0 };

    const slots = ['Rumpf', 'L-Arm', 'R-Arm', 'Beine', 'Energie'];
    let equippedCount = 0;

    for (const slot of slots) {
        if (!player.robot[slot]) {
            const targetType = (slot === 'L-Arm' || slot === 'R-Arm') ? 'Arm' : slot;
            const candidates = player.inventory.filter(i => i.slot === targetType);
            if (candidates.length > 0) {
                candidates.sort((a, b) => listPrice(b) - listPrice(a));
                const bestPart = candidates[0];
                const res = equipItem(player, bestPart.instanceId, slot);
                if (res.success) equippedCount++;
            }
        }
    }

    return { success: true, equippedCount };
}

export function unequipAll(player) {
    if (!player || !player.robot) return { success: false, unequippedCount: 0 };

    let unequippedCount = 0;
    const slots = Object.keys(player.robot);

    for (const slot of slots) {
        if (player.robot[slot]) {
            const res = unequipItem(player, slot);
            if (res.success) unequippedCount++;
        }
    }

    return { success: true, unequippedCount };
}
