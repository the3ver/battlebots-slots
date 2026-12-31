/**
 * Arena Ladder & Boss definitions for Battlebots-Slots.
 * Pure data module — no DOM or runtime state.
 */
import { ALL_PARTS } from './parts.js';

export const ARENAS = Object.freeze([
    Object.freeze({
        id: 1,
        name: 'Schrottplatz-Grube',
        theme: 'Rost & Altmetall',
        icon: '🔩',
        accent: 'amber',
        recommendedPower: 120,
        powerRange: Object.freeze({ min: 55, max: 165 }),
        winsRequired: 3,
        rewardMultiplier: 1.0,
        boss: Object.freeze({
            id: 'boss_1',
            name: 'Eisenschädel',
            title: 'Rumpf-Brecher',
            trait: 'Schwerer Stahlpanzer, keine Energie-Systeme — hält frontal viel aus, hat aber keinen Energiekern.',
            recommendedCategories: Object.freeze(['Schlag', 'Explosiv']),
            unsuitableCategories: Object.freeze(['Stich']),
            weaknessHint: 'Schlag (+50 % gg. Rumpf) bricht seinen schweren Panzer; Stich hat kein Ziel ohne Energiekern.',
            parts: Object.freeze({
                'L-Arm': 'wpn003',
                'R-Arm': 'wpn004',
                'Rumpf': 'arm004',
                'Beine': 'leg003',
                'Energie': null,
            }),
            reward: Object.freeze({
                credits: 100,
                partId: 'wpn005',
            }),
        }),
    }),
    Object.freeze({
        id: 2,
        name: 'Funken-Schmiede',
        theme: 'Klingen & Tempo',
        icon: '⚙️',
        accent: 'orange',
        recommendedPower: 320,
        powerRange: Object.freeze({ min: 180, max: 440 }),
        winsRequired: 3,
        rewardMultiplier: 1.25,
        boss: Object.freeze({
            id: 'boss_2',
            name: 'Klingen-Tänzer',
            title: 'Klingen-Meister',
            trait: 'Nur Klingen und Magnet-Schweber — weicht flink aus, aber seine Waffen sind anfällig für Energie-Treffer.',
            recommendedCategories: Object.freeze(['Energie']),
            unsuitableCategories: Object.freeze(['Stich']),
            weaknessHint: 'Energie (+50 % gg. Arme) entwaffnet seine Klingen per T.K.O.; Stich bringt gegen seine winzige Batterie wenig.',
            parts: Object.freeze({
                'L-Arm': 'wpn009',
                'R-Arm': 'wpn003',
                'Rumpf': 'arm006',
                'Beine': 'leg007',
                'Energie': 'pwr001',
            }),
            reward: Object.freeze({
                credits: 200,
                partId: 'arm007',
            }),
        }),
    }),
    Object.freeze({
        id: 3,
        name: 'Hochspannungs-Kuppel',
        theme: 'Plasma & Hochspannung',
        icon: '⚡',
        accent: 'cyan',
        recommendedPower: 650,
        powerRange: Object.freeze({ min: 400, max: 880 }),
        winsRequired: 3,
        rewardMultiplier: 1.5,
        boss: Object.freeze({
            id: 'boss_3',
            name: 'Volt-Wächter',
            title: 'Reaktor-Kommandant',
            trait: 'Reines Energie-Arsenal (Flammenwerfer & Plasma-Werfer) — ohne seinen Reaktor verstummen beide Waffen.',
            recommendedCategories: Object.freeze(['Stich']),
            unsuitableCategories: Object.freeze(['Klinge']),
            weaknessHint: 'Stich (+50 % gg. Energiekern) zerstört den Reaktor und legt beide Energiewaffen lahm.',
            parts: Object.freeze({
                'L-Arm': 'wpn008',
                'R-Arm': 'wpn010',
                'Rumpf': 'arm007',
                'Beine': 'leg008',
                'Energie': 'pwr010',
            }),
            reward: Object.freeze({
                credits: 350,
                partId: 'wpn013',
            }),
        }),
    }),
    Object.freeze({
        id: 4,
        name: 'Blutmond-Zitadelle',
        theme: 'Vampir-Set & Wiederbelebung',
        icon: '🩸',
        accent: 'purple',
        recommendedPower: 1150,
        powerRange: Object.freeze({ min: 750, max: 1500 }),
        winsRequired: 3,
        rewardMultiplier: 1.75,
        boss: Object.freeze({
            id: 'boss_4',
            name: 'Graf Eisenfang',
            title: 'Unsterblicher Fürst',
            trait: 'Volles Vampir-Set (4/4): Heilt bei Treffern, belebt den Rumpf einmalig (+30 % HP) und nutzt den Blutspender für häufiges Ausweichen.',
            recommendedCategories: Object.freeze(['Stich']),
            unsuitableCategories: Object.freeze(['Energie']),
            weaknessHint: 'Stich (+50 % gg. Energiekern) zerschlägt seinen Blutspender und stoppt sein Ausweichen; langsame Energie-Waffen verlieren gegen seinen Lebensraub.',
            parts: Object.freeze({
                'L-Arm': 'wpn018',
                'R-Arm': 'wpn003',
                'Rumpf': 'arm014',
                'Beine': 'leg014',
                'Energie': 'pwr013',
            }),
            reward: Object.freeze({
                credits: 500,
                partId: 'arm011',
            }),
        }),
    }),
    Object.freeze({
        id: 5,
        name: 'Apex-Kolosseum',
        theme: 'Legendäre Vollendung',
        icon: '👑',
        accent: 'emerald',
        recommendedPower: 2050,
        powerRange: Object.freeze({ min: 1350, max: 2800 }),
        winsRequired: 3,
        rewardMultiplier: 2.1,
        boss: Object.freeze({
            id: 'boss_5',
            name: 'Omega-Titan',
            title: 'Apex-Champion',
            trait: 'Unzerstörbarer Kern (Last Stand), Phasen-Teleporter (hohes Ausweichen) & Ionen-Disruptor (Energie-Entzug).',
            recommendedCategories: Object.freeze(['Klinge']),
            unsuitableCategories: Object.freeze(['Energie']),
            weaknessHint: 'Klinge (+50 % gg. Beine, 0 Energie) stoppt den Phasen-Teleporter und ignoriert den Energie-Entzug.',
            parts: Object.freeze({
                'L-Arm': 'wpn016',
                'R-Arm': 'wpn013',
                'Rumpf': 'arm013',
                'Beine': 'leg012',
                'Energie': 'pwr011',
            }),
            reward: Object.freeze({
                credits: 800,
                partId: 'wpn016',
            }),
        }),
    }),
]);

export const TOTAL_ARENAS = ARENAS.length;

export function getArenaById(arenaId) {
    return ARENAS.find((a) => a.id === arenaId) || null;
}

export function getBossPartsSummary(boss, allParts = ALL_PARTS) {
    const byId = new Map(allParts.map((p) => [p.id, p]));
    return Object.entries(boss?.parts || {}).map(([slot, partId]) => ({
        slot,
        part: partId ? (byId.get(partId) || null) : null,
    }));
}
