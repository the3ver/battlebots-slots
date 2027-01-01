import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { ALL_PARTS } from '../js/data/parts.js';
import { PROTOCOL_VERSION, validateIncomingPacket } from '../js/net/botPayload.js';
import { rulesFingerprint, runFixedFights } from './helpers/fixedFights.js';

// Katalog- und Regel-Stand je Protokollversion. Online zeigt jede Seite den Gegner aus dem eigenen Katalog,
// zwei Stände dürfen sich deshalb nicht verbinden.
// `catalog`: Werte in ALL_PARTS. `rules`: Verlauf fester Kämpfe (Kategorien, Set-Boni,
// Konstanten und Ablauf in battleSim.js, Eingabeformat und -verzögerung im Lockstep).
const BY_PROTOCOL = {
    3: { catalog: 'ae70a35b47ae6930' },
    4: { catalog: 'ae70a35b47ae6930', rules: '7940c30b' },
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

    it('Kampfregeln ändern sich nur zusammen mit PROTOCOL_VERSION', () => {
        expect(rulesFingerprint(), 'Regeln geändert: PROTOCOL_VERSION in js/net/botPayload.js erhöhen und hier einen NEUEN Eintrag anlegen')
            .toBe(BY_PROTOCOL[PROTOCOL_VERSION]?.rules);
    });

    it('lehnt 1.6.0 (Protokoll 3) mit der vorhandenen Meldung ab', () => {
        expect(validateIncomingPacket({ type: 'hello', v: 3 }))
            .toEqual({ ok: false, reason: 'Unterschiedliche Protokollversion', versionMismatch: true });
    });
});
