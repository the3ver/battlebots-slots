import { getSlotHpMultiplier } from './weaponEffectiveness.js';

const RAW_PARTS = [
    // --- Waffen ---
    { id: 'wpn001', name: 'Rostiger Bohrer', type: 'Waffe', slot: 'Arm', cost: 20, rarity: 'gewöhnlich', category: 'Stich', stats: { damage: 8, cooldown: 2000, hp: 30 } },
    { id: 'wpn002', name: 'Schwere Stahlkugel', type: 'Waffe', slot: 'Arm', cost: 30, rarity: 'gewöhnlich', category: 'Schlag', stats: { damage: 15, cooldown: 3000, hp: 50 } },
    { id: 'wpn003', name: 'Kreissäge', type: 'Waffe', slot: 'Arm', cost: 32, rarity: 'gewöhnlich', category: 'Klinge', stats: { damage: 10, cooldown: 2200, hp: 45 } },
    { id: 'wpn004', name: 'Skorpionstachel', type: 'Waffe', slot: 'Arm', cost: 35, rarity: 'gewöhnlich', category: 'Stich', stats: { damage: 12, cooldown: 2500, hp: 40 } },
    { id: 'wpn005', name: 'Laser-Pistole', type: 'Waffe', slot: 'Arm', cost: 70, rarity: 'selten', category: 'Energie', stats: { damage: 20, cooldown: 1800, hp: 50, energyCost: 8 } },
    { id: 'wpn006', name: 'Nagelkanone', type: 'Waffe', slot: 'Arm', cost: 80, rarity: 'selten', category: 'Stich', stats: { damage: 15, cooldown: 1500, hp: 60 } },
    { id: 'wpn007', name: 'Hydraulik-Presse', type: 'Waffe', slot: 'Arm', cost: 95, rarity: 'selten', category: 'Schlag', stats: { damage: 35, cooldown: 3200, hp: 90 } },
    { id: 'wpn008', name: 'Flammenwerfer', type: 'Waffe', slot: 'Arm', cost: 110, rarity: 'selten', category: 'Energie', stats: { damage: 25, cooldown: 2000, hp: 70, energyCost: 15 } },
    { id: 'wpn009', name: 'Kettenklinge', type: 'Waffe', slot: 'Arm', cost: 120, rarity: 'super_selten', category: 'Klinge', stats: { damage: 30, cooldown: 2200, hp: 80 } },
    { id: 'wpn010', name: 'Plasma-Werfer', type: 'Waffe', slot: 'Arm', cost: 150, rarity: 'super_selten', category: 'Energie', stats: { damage: 45, cooldown: 3500, hp: 60, energyCost: 25 } },
    { id: 'wpn011', name: 'Splittergranate', type: 'Waffe', slot: 'Arm', cost: 180, rarity: 'super_selten', category: 'Explosiv', stats: { damage: 60, cooldown: 4500, hp: 80 } },
    { id: 'wpn012', name: 'Schock-Hammer', type: 'Waffe', slot: 'Arm', cost: 210, rarity: 'super_selten', category: 'Schlag', stats: { damage: 55, cooldown: 4000, hp: 110 } },
    { id: 'wpn013', name: 'Ionen-Disruptor', type: 'Waffe', slot: 'Arm', cost: 300, rarity: 'episch', category: 'Energie', stats: { damage: 40, cooldown: 3000, hp: 100, energyCost: 20 }, special: { effect: 'energy_drain', value: 25, text: 'Stiehlt dem Gegner 25 Energie bei Treffer' } },
    { id: 'wpn014', name: 'Vibro-Klinge', type: 'Waffe', slot: 'Arm', cost: 350, rarity: 'episch', category: 'Klinge', stats: { damage: 65, cooldown: 2500, hp: 120 }, special: { effect: 'armor_pierce', value: 1.3, text: 'Verursacht 30% Bonusschaden an Rumpfteilen' } },
    { id: 'wpn015', name: 'Railgun', type: 'Waffe', slot: 'Arm', cost: 380, rarity: 'episch', category: 'Stich', stats: { damage: 150, cooldown: 6000, hp: 90 } },
    { id: 'wpn016', name: 'Klinge des Kriegsherrn', type: 'Waffe', slot: 'Arm', cost: 450, rarity: 'legendär', category: 'Klinge', stats: { damage: 70, cooldown: 2800, hp: 150 }, special: { effect: 'lifesteal', value: 0.15, text: 'Heilt 15% des verursachten Schadens' } },
    { id: 'wpn017', name: 'Partikel-Kanone', type: 'Waffe', slot: 'Arm', cost: 580, rarity: 'legendär', category: 'Energie', stats: { damage: 50, cooldown: 3000, hp: 130, energyCost: 25 }, special: { effect: 'rampage', value: 1.5, text: 'Schaden skaliert mit fehlenden HP (bis zu +50%)' } },
    { id: 'wpn018', name: 'Vampirzähne', type: 'Waffe', slot: 'Arm', cost: 200, rarity: 'super_selten', category: 'Stich', stats: { damage: 50, cooldown: 2000, hp: 100 }, setName: "Waffen des Blutsaugers" },

    // --- Panzerung (Rumpf) ---
    { id: 'arm001', name: 'Schrottplatten', type: 'Panzerung', slot: 'Rumpf', cost: 25, rarity: 'gewöhnlich', stats: { hp: 120 } },
    { id: 'arm002', name: 'Verstärkte Verkleidung', type: 'Panzerung', slot: 'Rumpf', cost: 40, rarity: 'gewöhnlich', stats: { hp: 160 } },
    { id: 'arm003', name: 'Bleiplatten', type: 'Panzerung', slot: 'Rumpf', cost: 55, rarity: 'gewöhnlich', stats: { hp: 190 } },
    { id: 'arm004', name: 'Stahlpanzer', type: 'Panzerung', slot: 'Rumpf', cost: 60, rarity: 'selten', stats: { hp: 200 } },
    { id: 'arm005', name: 'Keramik-Panzer', type: 'Panzerung', slot: 'Rumpf', cost: 85, rarity: 'selten', stats: { hp: 260 } },
    { id: 'arm006', name: 'Titan-Gehäuse', type: 'Panzerung', slot: 'Rumpf', cost: 90, rarity: 'selten', stats: { hp: 280 } },
    { id: 'arm007', name: 'Komposit-Panzer', type: 'Panzerung', slot: 'Rumpf', cost: 130, rarity: 'super_selten', stats: { hp: 350 } },
    { id: 'arm008', name: 'Spinnenfaser-Gewebe', type: 'Panzerung', slot: 'Rumpf', cost: 190, rarity: 'super_selten', stats: { hp: 300 }, special: { effect: 'shield_recharge', value: 2, text: 'Regeneriert langsam 2 HP/s im Kampf' } },
    { id: 'arm009', name: 'Reaktive Panzerung', type: 'Panzerung', slot: 'Rumpf', cost: 280, rarity: 'episch', stats: { hp: 500 } },
    { id: 'arm010', name: 'Energieschild-Generator', type: 'Panzerung', slot: 'Rumpf', cost: 380, rarity: 'episch', stats: { hp: 300, energyGen: 5 }, special: { effect: 'shield_recharge', value: 5, text: 'Regeneriert 5 HP/s, solange Energie > 0 ist' } },
    { id: 'arm011', name: 'Dornenpanzer', type: 'Panzerung', slot: 'Rumpf', cost: 420, rarity: 'episch', stats: { hp: 550 }, special: { effect: 'damage_reflect', value: 0.05, text: 'Reflektiert 5% des erlittenen Schadens' } },
    { id: 'arm012', name: 'Aegis-Prototyp', type: 'Panzerung', slot: 'Rumpf', cost: 600, rarity: 'legendär', stats: { hp: 700 }, special: { effect: 'damage_reflect', value: 0.1, text: 'Reflektiert 10% des erlittenen Schadens' } },
    { id: 'arm013', name: 'Unzerstörbarer Kern', type: 'Panzerung', slot: 'Rumpf', cost: 750, rarity: 'legendär', stats: { hp: 800 }, special: { effect: 'last_stand', text: 'Überlebt einmal pro Kampf einen tödlichen Treffer mit 1 HP' } },
    { id: 'arm014', name: 'Vampirumhang', type: 'Panzerung', slot: 'Rumpf', cost: 100, rarity: 'selten', stats: { hp: 500 }, setName: "Waffen des Blutsaugers" },

    // --- Antrieb (Beine) ---
    { id: 'leg001', name: 'Rostige Servos', type: 'Antrieb', slot: 'Beine', cost: 15, rarity: 'gewöhnlich', stats: { hp: 70, dodge: 0.05, speed: 0.05 } },
    { id: 'leg002', name: 'Einfache Räder', type: 'Antrieb', slot: 'Beine', cost: 22, rarity: 'gewöhnlich', stats: { hp: 85, dodge: 0.06, speed: 0.08 } },
    { id: 'leg003', name: 'Gelände-Ketten', type: 'Antrieb', slot: 'Beine', cost: 30, rarity: 'gewöhnlich', stats: { hp: 105, dodge: 0.08, speed: 0.10 } },
    { id: 'leg004', name: 'Hydraulik-Beine', type: 'Antrieb', slot: 'Beine', cost: 50, rarity: 'selten', stats: { hp: 140, dodge: 0.10, speed: 0.12 } },
    { id: 'leg005', name: 'Sprungfedern', type: 'Antrieb', slot: 'Beine', cost: 75, rarity: 'selten', stats: { hp: 120, dodge: 0.15, speed: 0.15 } },
    { id: 'leg006', name: 'Spinnenbeine', type: 'Antrieb', slot: 'Beine', cost: 85, rarity: 'selten', stats: { hp: 160, dodge: 0.12, speed: 0.14 } },
    { id: 'leg007', name: 'Magnet-Schweber', type: 'Antrieb', slot: 'Beine', cost: 110, rarity: 'super_selten', stats: { hp: 190, dodge: 0.18, speed: 0.18 } },
    { id: 'leg008', name: 'Kettenantrieb', type: 'Antrieb', slot: 'Beine', cost: 160, rarity: 'super_selten', stats: { hp: 250, dodge: 0.14, speed: 0.20 } },
    { id: 'leg009', name: 'Ionen-Triebwerke', type: 'Antrieb', slot: 'Beine', cost: 320, rarity: 'episch', stats: { hp: 280, dodge: 0.22, speed: 0.22, energyGen: 3 } },
    { id: 'leg010', name: 'Kybernetische Klauen', type: 'Antrieb', slot: 'Beine', cost: 400, rarity: 'episch', stats: { hp: 350, dodge: 0.20, speed: 0.25 } },
    { id: 'leg011', name: 'Reparatur-Drohnen', type: 'Antrieb', slot: 'Beine', cost: 450, rarity: 'episch', stats: { hp: 230, dodge: 0.15, speed: 0.15 }, special: { effect: 'self_repair', value: 1.5, text: 'Repariert alle Teile langsam um 1.5 HP/s' } },
    { id: 'leg012', name: 'Phasen-Teleporter', type: 'Antrieb', slot: 'Beine', cost: 550, rarity: 'legendär', stats: { hp: 300, dodge: 0.28, speed: 0.25 }, special: { effect: 'dodge_chance', value: 0.15, text: '+15% zusätzliche Ausweichchance' } },
    { id: 'leg013', name: 'Chrono-Antrieb', type: 'Antrieb', slot: 'Beine', cost: 620, rarity: 'legendär', stats: { hp: 350, dodge: 0.25, speed: 0.30 }, special: { effect: 'cooldown_haste', value: 250, text: 'Reduziert bei Treffer alle Cooldowns um 0.25s' } },
    { id: 'leg014', name: 'Fledermausflügel', type: 'Antrieb', slot: 'Beine', cost: 180, rarity: 'super_selten', stats: { hp: 300, dodge: 0.15, speed: 0.15 }, setName: "Waffen des Blutsaugers" },

    // --- Energie (Energiekerne) ---
    { id: 'pwr001', name: 'Kleine Batterie', type: 'Energie', slot: 'Energie', cost: 10, rarity: 'gewöhnlich', stats: { hp: 50, energyGen: 4, maxEnergy: 30 } },
    { id: 'pwr002', name: 'Solar-Kollektor', type: 'Energie', slot: 'Energie', cost: 25, rarity: 'gewöhnlich', stats: { hp: 40, energyGen: 6, maxEnergy: 25 } },
    { id: 'pwr003', name: 'Chemischer Generator', type: 'Energie', slot: 'Energie', cost: 35, rarity: 'gewöhnlich', stats: { hp: 60, energyGen: 5, maxEnergy: 35 } },
    { id: 'pwr004', name: 'Fusionskern', type: 'Energie', slot: 'Energie', cost: 80, rarity: 'selten', stats: { hp: 120, energyGen: 10, maxEnergy: 50 } },
    { id: 'pwr005', name: 'Geothermie-Konverter', type: 'Energie', slot: 'Energie', cost: 110, rarity: 'selten', stats: { hp: 150, energyGen: 8, maxEnergy: 60 } },
    { id: 'pwr006', name: 'Instabiler Reaktor', type: 'Energie', slot: 'Energie', cost: 140, rarity: 'super_selten', stats: { hp: 80, energyGen: 18, maxEnergy: 70 } },
    { id: 'pwr007', name: 'Thorium-Reaktor', type: 'Energie', slot: 'Energie', cost: 190, rarity: 'super_selten', stats: { hp: 100, energyGen: 22, maxEnergy: 60 } },
    { id: 'pwr008', name: 'Kaltfusions-Reaktor', type: 'Energie', slot: 'Energie', cost: 290, rarity: 'episch', stats: { hp: 200, energyGen: 15, maxEnergy: 100 } },
    { id: 'pwr009', name: 'Overdrive-Kondensator', type: 'Energie', slot: 'Energie', cost: 340, rarity: 'episch', stats: { hp: 150, energyGen: 10, maxEnergy: 60 }, special: { effect: 'initial_boost', value: 1.5, text: 'Startet den Kampf mit 50% mehr Energie' } },
    { id: 'pwr010', name: 'Nullpunkt-Modul', type: 'Energie', slot: 'Energie', cost: 400, rarity: 'episch', stats: { hp: 180, energyGen: 25, maxEnergy: 90 } },
    { id: 'pwr011', name: 'Singularitäts-Reaktor', type: 'Energie', slot: 'Energie', cost: 500, rarity: 'legendär', stats: { hp: 250, energyGen: 20, maxEnergy: 80 }, special: { effect: 'cooldown_reduction', value: 500, text: 'Senkt die Abklingzeit aller Waffen um 0.5s' } },
    { id: 'pwr012', name: 'Dyson-Fragment', type: 'Energie', slot: 'Energie', cost: 800, rarity: 'legendär', stats: { hp: 300, energyGen: 35, maxEnergy: 120 } },
    { id: 'pwr013', name: 'Stählerner Blutspender', type: 'Energie', slot: 'Energie', cost: 115, rarity: 'selten', stats: { hp: 200, energyGen: 15, maxEnergy: 80 }, setName: "Waffen des Blutsaugers" },

    // --- Werkzeuge ---
    { id: 'tool001', name: 'Plasmaschneider', type: 'Werkzeug', cost: 250, rarity: 'selten', special: { effect: 'repair_discount', value: 0.10, text: 'Reparaturen sind 10% billiger' } },
    { id: 'tool002', name: 'Nano-Reparaturset', type: 'Werkzeug', cost: 500, rarity: 'episch', special: { effect: 'repair_discount', value: 0.25, text: 'Reparaturen sind 25% billiger' } },
];

export const ALL_PARTS = RAW_PARTS.map((part) => {
    if (!part.stats || typeof part.stats.hp !== 'number') return part;
    const mult = getSlotHpMultiplier(part.slot);
    if (mult === 1) return part;
    return {
        ...part,
        stats: {
            ...part.stats,
            hp: Math.round(part.stats.hp * mult),
        },
    };
});
