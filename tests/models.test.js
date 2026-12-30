import { describe, it, expect } from 'vitest';
import { ALL_PARTS } from '../js/data/parts.js';
import {
    PART_SPECS,
    SLOT_CONVENTIONS,
    SLOT_ANCHORS,
    getSlotKey,
    hasPartModel,
    getMissingPartModels,
    getPaletteForPart,
    SET_PALETTES,
    RARITY_PALETTES,
} from '../js/models/index.js';

describe('3D-Bauteilmodelle (Daten-Vollständigkeit & Konventionen)', () => {
    it('jede Teile-ID aus ALL_PARTS besitzt ein 3D-Modell', () => {
        const missing = getMissingPartModels(ALL_PARTS);
        expect(missing).toEqual([]);
        for (const part of ALL_PARTS) {
            expect(hasPartModel(part.id), `Modell fehlt für ${part.id} (${part.name})`).toBe(true);
        }
    });

    it('ein neues Teil ohne Modell macht den Vollständigkeits-Check rot', () => {
        const extended = [...ALL_PARTS, { id: 'wpn999', name: 'Unbekannte Waffe', type: 'Waffe', slot: 'Arm', rarity: 'selten' }];
        expect(hasPartModel('wpn999')).toBe(false);
        expect(getMissingPartModels(extended)).toEqual(['wpn999']);
    });

    it('jedes Modell-Rezept ist eine nicht-leere Liste aus gültigen Deskriptoren', () => {
        const partIds = new Set(ALL_PARTS.map((p) => p.id));
        for (const [id, recipe] of Object.entries(PART_SPECS)) {
            expect(partIds.has(id), `Verwaistes Modell-Rezept ${id}`).toBe(true);
            expect(Array.isArray(recipe) && recipe.length > 0, `Leeres Rezept für ${id}`).toBe(true);
            for (const item of recipe) {
                expect(typeof item.t).toBe('string');
            }
        }
    });

    it('Slot-Konventionen und Roboter-Anker decken alle Slots ab', () => {
        for (const part of ALL_PARTS) {
            const slotKey = getSlotKey(part);
            expect(SLOT_CONVENTIONS[slotKey], `Fehlende Konvention für ${slotKey}`).toBeDefined();
        }
        expect(Object.keys(SLOT_ANCHORS).sort()).toEqual(['Beine', 'Energie', 'L-Arm', 'R-Arm', 'Rumpf']);
    });

    it('Seltenheiten und Sets liefern definierte Farbpaletten', () => {
        for (const rarity of Object.keys(RARITY_PALETTES)) {
            expect(getPaletteForPart({ rarity })).toBe(RARITY_PALETTES[rarity]);
        }
        const vampPart = ALL_PARTS.find((p) => p.setName === 'Waffen des Blutsaugers');
        expect(vampPart).toBeDefined();
        expect(getPaletteForPart(vampPart)).toBe(SET_PALETTES['Waffen des Blutsaugers']);
    });
});
