import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { ALL_PARTS } from '../js/data/parts.js';
import { BASE_TORSO } from '../js/data/baseTorso.js';
import { PROTOCOL_VERSION, validateIncomingPacket } from '../js/net/botPayload.js';
import { rulesFingerprint, runFixedFights } from './helpers/fixedFights.js';

// Katalog- und Regel-Stand je Protokollversion. Online zeigt jede Seite den Gegner aus dem eigenen Katalog,
// zwei Stände dürfen sich deshalb nicht verbinden.
// `catalog`: Werte in ALL_PARTS. `rules`: Verlauf fester Kämpfe (Kategorien, Set-Boni,
// Konstanten und Ablauf in battleSim.js, Eingabeformat und -verzögerung im Lockstep).
const BY_PROTOCOL = {
    3: { catalog: 'ae70a35b47ae6930' },
    4: { catalog: 'ae70a35b47ae6930', rules: 'e7d39257' },
    // 5: Basis-Rumpf (js/data/baseTorso.js) in jedem Kampf ohne heilen Rumpf
    5: { catalog: 'ae70a35b47ae6930', rules: 'c40131db', baseTorsoHp: 60 },
};

const fingerprint = () => createHash('sha256').update(JSON.stringify(ALL_PARTS.map((p) =>
    [p.id, p.type, p.slot, p.cost, p.rarity, p.category, p.setName, p.special?.effect, p.special?.value,
        Object.entries(p.stats || {}).sort()]))).digest('hex').slice(0, 16);

describe('Protokollversion und Katalog', () => {
    it('Katalogwerte ändern sich nur zusammen mit PROTOCOL_VERSION', () => {
        expect(fingerprint(), 'Werte geändert: PROTOCOL_VERSION in js/net/botPayload.js erhöhen und hier einen NEUEN Eintrag anlegen')
            .toBe(BY_PROTOCOL[PROTOCOL_VERSION]?.catalog);
    });

    it('die festen Kämpfe berühren jede Wirkung', () => {
        expect(runFixedFights().eventTypes)
            .toEqual(['damage', 'dash', 'dodge', 'end', 'energy_drain', 'heal', 'last_stand', 'reflect', 'revive']);
    });

    it('die festen Kämpfe treten auch mit Basis-Rumpf an', () => {
        expect(runFixedFights().baseTorsoSides).toBe(5);
    });

    it('Kampfregeln ändern sich nur zusammen mit PROTOCOL_VERSION', () => {
        expect(rulesFingerprint(), 'Regeln geändert: PROTOCOL_VERSION in js/net/botPayload.js erhöhen und hier einen NEUEN Eintrag anlegen')
            .toBe(BY_PROTOCOL[PROTOCOL_VERSION]?.rules);
    });

    it('der Basis-Rumpf ändert sich nur zusammen mit PROTOCOL_VERSION', () => {
        expect(BASE_TORSO.stats.hp).toBe(BY_PROTOCOL[PROTOCOL_VERSION]?.baseTorsoHp);
    });

    it.each([3, 4])('lehnt Protokoll %i mit der vorhandenen Meldung ab', (v) => {
        expect(validateIncomingPacket({ type: 'hello', v }))
            .toEqual({ ok: false, reason: 'Unterschiedliche Protokollversion', versionMismatch: true });
    });
});
