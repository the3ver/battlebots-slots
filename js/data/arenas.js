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
        // Normale Gegner für Neulinge: zielen nicht, weichen nicht aus, drücken erst
        // minDelayMs..maxDelayMs nach Bereitschaft. Bis powerRange.max spiegeln sie den Bot,
        // jedes Teil mit `condition` der HP des eigenen.
        rookie: Object.freeze({ condition: 0.9, minDelayMs: 500, maxDelayMs: 1600 }),
        winsRequired: 5,
        rewardMultiplier: 1.0,
        boss: Object.freeze({
            id: 'boss_1',
            name: 'Eisenschädel',
            title: 'Rumpf-Brecher',
            trait: 'Ein einziger Arm mit Abrissbirne unter dickem Panzer, auf morschen Beinen. Er ist träge: Nach dem Laden holt er noch 2,5 bis 3,5 Sekunden aus.',
            recommendedCategories: Object.freeze(['Schlag', 'Explosiv']),
            unsuitableCategories: Object.freeze(['Stich']),
            weaknessHint: 'Zerschlag seinen Arm, dann ist er wehrlos; mit Schlagwaffen geht das besser als mit Stich. Dash nicht, sobald seine Waffe bereit ist, sondern gut 2 Sekunden später.',
            parts: Object.freeze({
                'L-Arm': 'wpn002',
                'R-Arm': null,
                'Rumpf': 'arm006',
                'Beine': 'leg001',
                'Energie': null,
            }),
            // Eigene Werte dieses Bosses statt der Katalogwerte
            stats: Object.freeze({
                'L-Arm': Object.freeze({ damage: 11, hp: 506 }),
                'Rumpf': Object.freeze({ hp: 735 }),
                'Beine': Object.freeze({ hp: 53 }),
            }),
            // Wartet nach dem Laden so lange, bevor er zuschlägt
            windupMs: Object.freeze([2500, 3500]),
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
        rewardMultiplier: 1.5,
        boss: Object.freeze({
            id: 'boss_2',
            name: 'Klingen-Tänzer',
            title: 'Klingen-Meister',
            trait: 'Nur Klingen und Magnet-Schweber — weicht flink aus, aber seine Waffen sind anfällig für Energie-Treffer.',
            recommendedCategories: Object.freeze(['Energie']),
            unsuitableCategories: Object.freeze(['Stich']),
            weaknessHint: 'Energie (+50 % gg. Arme) entwaffnet seine Klingen per T.K.O.; Stich bringt gegen seine winzige Batterie wenig.',
            parts: Object.freeze({
                'L-Arm': 'wpn003',
                'R-Arm': 'wpn009',
                'Rumpf': 'arm004',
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
        rewardMultiplier: 1.8,
        boss: Object.freeze({
            id: 'boss_3',
            name: 'Volt-Wächter',
            title: 'Reaktor-Kommandant',
            trait: 'Reines Energie-Arsenal (Flammenwerfer & Plasma-Werfer): Ohne Reaktor verstummt der Plasma-Werfer, der Flammenwerfer feuert nur noch selten.',
            recommendedCategories: Object.freeze(['Stich']),
            unsuitableCategories: Object.freeze(['Klinge']),
            weaknessHint: 'Stich (+50 % gg. Energiekern) zerstört den Reaktor: Der Plasma-Werfer verstummt, der Flammenwerfer kommt nur noch selten zum Schuss.',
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
        rewardMultiplier: 2.1,
        boss: Object.freeze({
            id: 'boss_4',
            name: 'Graf Eisenfang',
            title: 'Unsterblicher Fürst',
            trait: 'Volles Vampir-Set (4/4): Heilt bei Treffern und belebt seinen Rumpf einmalig mit 30 % HP wieder. Die Fledermausflügel lassen ihn öfter ausweichen.',
            recommendedCategories: Object.freeze(['Stich']),
            unsuitableCategories: Object.freeze(['Energie']),
            weaknessHint: 'Stich (+50 % gg. Energiekern) kann seinen Blutspender zerstören. Lebensraub und Wiederbelebung bleiben trotzdem; langsame Energie-Waffen verlieren gegen seinen Lebensraub.',
            parts: Object.freeze({
                'L-Arm': 'wpn018',
                'R-Arm': 'wpn003',
                'Rumpf': 'arm014',
                'Beine': 'leg014',
                'Energie': 'pwr013',
            }),
            reward: Object.freeze({
                credits: 500,
                partId: 'wpn014',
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
        rewardMultiplier: 2.5,
        boss: Object.freeze({
            id: 'boss_5',
            name: 'Omega-Titan',
            title: 'Apex-Champion',
            trait: 'Unzerstörbarer Kern (Last Stand), Phasen-Teleporter (hohes Ausweichen) & Vibro-Klinge (durchschlägt Rumpfpanzer).',
            recommendedCategories: Object.freeze(['Klinge']),
            unsuitableCategories: Object.freeze(['Energie']),
            weaknessHint: 'Klinge (+50 % gg. Beine, 0 Energie) stoppt den Phasen-Teleporter und braucht keine Energie.',
            parts: Object.freeze({
                'L-Arm': 'wpn014',
                'R-Arm': 'wpn004',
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
    return Object.entries(boss?.parts || {}).map(([slot, partId]) => {
        const part = partId ? byId.get(partId) : null;
        if (!part) return { slot, part: null };
        return { slot, part: { ...part, stats: { ...part.stats, ...boss.stats?.[slot] } } };
    });
}
