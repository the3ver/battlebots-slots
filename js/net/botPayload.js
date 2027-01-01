/**
 * Protokoll- und Bot-Datenvalidierung für Online-Verbindungen.
 * Empfangene Daten gelten als unvertrauenswürdig: Es werden ausschließlich
 * Teile-IDs je Slot akzeptiert und alle Werte aus der eigenen ALL_PARTS-Liste bezogen.
 */

import { ALL_PARTS } from '../data/parts.js';

export const PROTOCOL_VERSION = 4;
export const MAX_MESSAGE_BYTES = 4096;
export const ROBOT_SLOTS = Object.freeze(['L-Arm', 'R-Arm', 'Rumpf', 'Beine', 'Energie']);

const SLOT_EXPECTED_PART_SLOT = Object.freeze({
    'L-Arm': 'Arm',
    'R-Arm': 'Arm',
    'Rumpf': 'Rumpf',
    'Beine': 'Beine',
    'Energie': 'Energie',
});

function isPlainObject(value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
}

export function estimatePayloadBytes(payload) {
    try {
        const json = JSON.stringify(payload);
        if (typeof json !== 'string') return Infinity;
        return new TextEncoder().encode(json).length;
    } catch {
        return Infinity;
    }
}

export function validateIncomingPacket(packet) {
    if (!isPlainObject(packet)) {
        return { ok: false, reason: 'Ungültiges Paketformat' };
    }
    if (estimatePayloadBytes(packet) > MAX_MESSAGE_BYTES) {
        return { ok: false, reason: 'Nachricht überschreitet maximale Größe' };
    }
    if (typeof packet.type !== 'string' || packet.type.length === 0 || packet.type.length > 32) {
        return { ok: false, reason: 'Ungültiger Nachrichtentyp' };
    }
    if (!Number.isInteger(packet.v)) {
        return { ok: false, reason: 'Fehlende Protokollversion', versionMismatch: true };
    }
    if (packet.v !== PROTOCOL_VERSION) {
        return { ok: false, reason: 'Unterschiedliche Protokollversion', versionMismatch: true };
    }
    return { ok: true };
}

function buildRepairedPartCopy(partDef, slot, prefix) {
    return {
        id: partDef.id,
        name: partDef.name,
        type: partDef.type,
        slot: partDef.slot,
        cost: partDef.cost,
        rarity: partDef.rarity,
        ...(partDef.category ? { category: partDef.category } : {}),
        ...(partDef.setName ? { setName: partDef.setName } : {}),
        ...(partDef.special ? { special: { ...partDef.special } } : {}),
        stats: partDef.stats ? { ...partDef.stats } : {},
        instanceId: `${prefix}-${slot}-${partDef.id}`,
        currentHP: partDef.stats?.hp || 0,
    };
}

function indexPartsById(allParts) {
    const map = new Map();
    for (const part of allParts) {
        if (part && typeof part.id === 'string') {
            map.set(part.id, part);
        }
    }
    return map;
}

/**
 * Serialisiert den eigenen Bot für den Versand: ausschließlich Teile-IDs je Slot.
 */
export function serializeBotForOnline(robot) {
    const slots = {};
    for (const slot of ROBOT_SLOTS) {
        const part = robot?.[slot];
        slots[slot] = part && typeof part.id === 'string' ? part.id : null;
    }
    return slots;
}

/**
 * Erzeugt eine voll reparierte Kopie des eigenen Bots aus der eigenen Teileliste,
 * ohne den Spielstand zu verändern.
 */
export function createLocalOnlineBotCopy(robot, allParts = ALL_PARTS) {
    const byId = indexPartsById(allParts);
    const copy = {};
    for (const slot of ROBOT_SLOTS) {
        const part = robot?.[slot];
        if (!part || typeof part.id !== 'string') {
            copy[slot] = null;
            continue;
        }
        const def = byId.get(part.id);
        if (!def || def.type === 'Werkzeug' || def.slot !== SLOT_EXPECTED_PART_SLOT[slot]) {
            copy[slot] = null;
            continue;
        }
        copy[slot] = buildRepairedPartCopy(def, slot, 'online-local');
    }
    return copy;
}

/**
 * Prüft empfangene Bot-Daten streng gegen ALL_PARTS und Slot-Typen.
 * Werte werden niemals vom Gegner übernommen, sondern immer aus ALL_PARTS aufgebaut.
 */
export function validateAndBuildRemoteBot(slotsPayload, allParts = ALL_PARTS) {
    if (!isPlainObject(slotsPayload)) {
        return { ok: false, error: 'Bot-Daten müssen ein Objekt sein.' };
    }
    if (estimatePayloadBytes(slotsPayload) > MAX_MESSAGE_BYTES) {
        return { ok: false, error: 'Bot-Daten überschreiten die zulässige Größe.' };
    }

    const keys = Object.keys(slotsPayload);
    for (const key of keys) {
        if (!Object.prototype.hasOwnProperty.call(SLOT_EXPECTED_PART_SLOT, key)) {
            return { ok: false, error: `Unbekannter Slot in Bot-Daten: ${key}` };
        }
    }

    const byId = indexPartsById(allParts);
    const remoteBot = {};

    for (const slot of ROBOT_SLOTS) {
        const partId = slotsPayload[slot] ?? null;
        if (partId === null) {
            remoteBot[slot] = null;
            continue;
        }
        if (typeof partId !== 'string' || partId.length === 0 || partId.length > 32) {
            return { ok: false, error: `Ungültige Teile-ID im Slot ${slot}.` };
        }
        const def = byId.get(partId);
        if (!def) {
            return { ok: false, error: `Unbekanntes Teil im Slot ${slot}.` };
        }
        if (def.type === 'Werkzeug') {
            return { ok: false, error: `Werkzeug ist im Slot ${slot} nicht erlaubt.` };
        }
        if (def.slot !== SLOT_EXPECTED_PART_SLOT[slot]) {
            return { ok: false, error: `Teil passt nicht in Slot ${slot}.` };
        }
        remoteBot[slot] = buildRepairedPartCopy(def, slot, 'online-remote');
    }

    return { ok: true, robot: remoteBot };
}
