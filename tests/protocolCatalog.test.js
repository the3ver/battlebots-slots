import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { ALL_PARTS } from '../js/data/parts.js';
import { PROTOCOL_VERSION, validateIncomingPacket } from '../js/net/botPayload.js';

// Katalog-Stand je Protokollversion. Online zeigt jede Seite den Gegner aus dem eigenen Katalog,
// zwei Stände dürfen sich deshalb nicht verbinden.
const CATALOG_BY_PROTOCOL = { 3: 'ae70a35b47ae6930' };

const fingerprint = () => createHash('sha256').update(JSON.stringify(ALL_PARTS.map((p) =>
    [p.id, p.type, p.slot, p.cost, p.rarity, p.category, p.setName, p.special?.effect, p.special?.value,
        Object.entries(p.stats || {}).sort()]))).digest('hex').slice(0, 16);

describe('Protokollversion und Katalog', () => {
    it('Katalogwerte ändern sich nur zusammen mit PROTOCOL_VERSION', () => {
        expect(fingerprint(), 'Werte geändert: PROTOCOL_VERSION in js/net/botPayload.js erhöhen und hier einen NEUEN Eintrag anlegen')
            .toBe(CATALOG_BY_PROTOCOL[PROTOCOL_VERSION]);
    });

    it('lehnt 1.5.0 (Protokoll 2) mit der vorhandenen Meldung ab', () => {
        expect(validateIncomingPacket({ type: 'hello', v: 2 }))
            .toEqual({ ok: false, reason: 'Unterschiedliche Protokollversion', versionMismatch: true });
    });
});
