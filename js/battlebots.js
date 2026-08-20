/**
 * Battlebots mit Slots (battlebots-slots)
 * Hauptskript für Spiel-Logik, Markt, Werkstatt, Inventar und Arena-Kampf
 */

// --- KONSTANTEN ---
const SAVE_GAME_KEY = 'roboArenaSave_v1';
const BASE_ENERGY_MAX = 20;
const BASE_ENERGY_REGEN = 2;

// --- SELTENHEITS-KONFIGURATION ---
const RARITY_CONFIG = {
    gewöhnlich:   { name: 'Gewöhnlich',   color: 'text-gray-300',   marketWeight: 100, hex: '#D1D5DB' },
    selten:       { name: 'Selten',       color: 'text-blue-400',   marketWeight: 45,  hex: '#60A5FA' },
    super_selten: { name: 'Super Selten', color: 'text-purple-500', marketWeight: 20,  hex: '#A855F7' },
    episch:       { name: 'Episch',       color: 'text-amber-400',  marketWeight: 5,   hex: '#F59E0B' },
    legendär:     { name: 'Legendär',     color: 'text-red-500',    marketWeight: 1,   hex: '#EF4444' },
};

// --- SET-BONI ---
const SET_BONUSES = {
    "Waffen des Blutsaugers": {
        2: { text: "Durst (2): Wird später implementiert" },
        3: { text: "Jagd (3): Wird später implementiert" },
        4: { text: "Unsterblichkeit (4): Wird später implementiert" }
    }
};

// --- TYP-ICONS (SVG) ---
const TYPE_ICONS = {
    'Waffe': `<svg class="w-8 h-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M10 14V3L12 5L14 3V14" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M6.92209 18.0779C5.51868 19.4813 3 21.3619 3 21.3619C3 21.3619 4.8806 18.8432 6.28401 17.4398C7.68742 16.0364 8.78912 15.1193 10 14C11.2109 15.1193 12.3126 16.0364 13.716 17.4398C15.1194 18.8432 17 21.3619 17 21.3619C17 21.3619 14.4813 19.4813 13.0779 18.0779C11.6745 16.6745 10.8807 15.4813 10 14C9.11929 15.4813 8.32551 16.6745 6.92209 18.0779Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    'Panzerung': `<svg class="w-8 h-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"></path></svg>`,
    'Antrieb': `<svg class="w-8 h-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"></path><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>`,
    'Energie': `<svg class="w-8 h-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"></path></svg>`,
    'Werkzeug': `<svg class="w-8 h-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11.42 15.17l5.83 5.83m-5.83-5.83L4.34 10m11.41-4.24L10 4.34m4.24 11.41L15.66 10M4.34 10l5.83 5.83m5.83-5.83L11.42 15.17M17.25 21a2.652 2.652 0 002.652-2.652M4.34 10A2.652 2.652 0 017.348 4.34m11.41 11.41a2.652 2.652 0 00-2.652 2.652M7.348 4.34A2.652 2.652 0 004.34 7.348"></path></svg>`
};

// --- Slot-Positionen ---
const SLOT_POSITIONS = {
    'L-Arm': 'slot-pos-l-arm',
    'R-Arm': 'slot-pos-r-arm',
    'Rumpf': 'slot-pos-rumpf',
    'Beine': 'slot-pos-beine',
    'Energie': 'slot-pos-energie'
};

// --- MASTER TEILELISTE ---
const ALL_PARTS = [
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
    { id: 'wpn011', name: 'Splittergranate', type: 'Waffe', slot: 'Arm', cost: 180, rarity: 'super_selten', category: 'Explosiv', stats: { damage: 60, cooldown: 4500, hp: 30 } },
    { id: 'wpn012', name: 'Schock-Hammer', type: 'Waffe', slot: 'Arm', cost: 210, rarity: 'super_selten', category: 'Schlag', stats: { damage: 55, cooldown: 4000, hp: 110 } },
    { id: 'wpn013', name: 'Ionen-Disruptor', type: 'Waffe', slot: 'Arm', cost: 300, rarity: 'episch', category: 'Energie', stats: { damage: 40, cooldown: 3000, hp: 100, energyCost: 20 }, special: { effect: 'energy_drain', value: 25, text: 'Stiehlt dem Gegner 25 Energie bei Treffer' } },
    { id: 'wpn014', name: 'Vibro-Klinge', type: 'Waffe', slot: 'Arm', cost: 350, rarity: 'episch', category: 'Klinge', stats: { damage: 65, cooldown: 2500, hp: 120 }, special: { effect: 'armor_pierce', value: 1.3, text: 'Verursacht 30% Bonusschaden an Rumpfteilen' } },
    { id: 'wpn015', name: 'Railgun', type: 'Waffe', slot: 'Arm', cost: 380, rarity: 'episch', category: 'Stich', stats: { damage: 150, cooldown: 6000, hp: 50 } },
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
    { id: 'leg001', name: 'Rostige Servos', type: 'Antrieb', slot: 'Beine', cost: 15, rarity: 'gewöhnlich', stats: { hp: 80 } },
    { id: 'leg002', name: 'Einfache Räder', type: 'Antrieb', slot: 'Beine', cost: 22, rarity: 'gewöhnlich', stats: { hp: 95 } },
    { id: 'leg003', name: 'Gelände-Ketten', type: 'Antrieb', slot: 'Beine', cost: 30, rarity: 'gewöhnlich', stats: { hp: 110 } },
    { id: 'leg004', name: 'Hydraulik-Beine', type: 'Antrieb', slot: 'Beine', cost: 50, rarity: 'selten', stats: { hp: 150 } },
    { id: 'leg005', name: 'Sprungfedern', type: 'Antrieb', slot: 'Beine', cost: 75, rarity: 'selten', stats: { hp: 130 } },
    { id: 'leg006', name: 'Spinnenbeine', type: 'Antrieb', slot: 'Beine', cost: 85, rarity: 'selten', stats: { hp: 180 } },
    { id: 'leg007', name: 'Magnet-Schweber', type: 'Antrieb', slot: 'Beine', cost: 110, rarity: 'super_selten', stats: { hp: 220 } },
    { id: 'leg008', name: 'Kettenantrieb', type: 'Antrieb', slot: 'Beine', cost: 160, rarity: 'super_selten', stats: { hp: 280 } },
    { id: 'leg009', name: 'Ionen-Triebwerke', type: 'Antrieb', slot: 'Beine', cost: 320, rarity: 'episch', stats: { hp: 300, energyGen: 3 } },
    { id: 'leg010', name: 'Kybernetische Klauen', type: 'Antrieb', slot: 'Beine', cost: 400, rarity: 'episch', stats: { hp: 400 } },
    { id: 'leg011', name: 'Reparatur-Drohnen', type: 'Antrieb', slot: 'Beine', cost: 450, rarity: 'episch', stats: { hp: 250 }, special: { effect: 'self_repair', value: 1.5, text: 'Repariert alle Teile langsam um 1.5 HP/s' } },
    { id: 'leg012', name: 'Phasen-Teleporter', type: 'Antrieb', slot: 'Beine', cost: 550, rarity: 'legendär', stats: { hp: 350 }, special: { effect: 'dodge_chance', value: 0.15, text: '15% Chance, einem Angriff auszuweichen' } },
    { id: 'leg013', name: 'Chrono-Antrieb', type: 'Antrieb', slot: 'Beine', cost: 620, rarity: 'legendär', stats: { hp: 400 }, special: { effect: 'cooldown_haste', value: 250, text: 'Reduziert bei Treffer alle Cooldowns um 0.25s' } },
    { id: 'leg014', name: 'Fledermausflügel', type: 'Antrieb', slot: 'Beine', cost: 180, rarity: 'super_selten', stats: { hp: 350 }, setName: "Waffen des Blutsaugers" },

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

// --- SPIELSTATUS ---
let player = {
    credits: 100,
    inventory: [],
    tools: [],
    robot: {
        'L-Arm': null,
        'R-Arm': null,
        'Rumpf': null,
        'Beine': null,
        'Energie': null,
    }
};

let opponent = null;
let marketItems = [];
let currentView = 'market';
let battleState = {
    active: false,
    playerCooldowns: {},
    opponentCooldowns: {},
    lastPlayerAttack: {},
    lastOpponentAttack: {},
    playerTotalHP: 0,
    playerStartHP: 0,
    playerBattleParts: {},
    opponentBattleParts: {},
    playerCurrentEnergy: 0,
    playerMaxEnergy: 0,
    playerEnergyRegen: 0,
    opponentCurrentEnergy: 0,
    opponentMaxEnergy: 0,
    opponentEnergyRegen: 0,
    lastFrameTime: 0,
};

// --- DOM ELEMENTE ---
const creditsEl = document.getElementById('player-credits');
const views = {
    market: document.getElementById('market-view'),
    workshop: document.getElementById('workshop-view'),
    arena: document.getElementById('arena-view'),
};
const navButtons = {
    market: document.getElementById('nav-market'),
    workshop: document.getElementById('nav-workshop'),
    arena: document.getElementById('nav-arena'),
};
const marketItemsEl = document.getElementById('market-items');
const inventoryItemsEl = document.getElementById('inventory-items');
const confirmBuyModal = document.getElementById('confirm-buy-modal');
const battleResultModal = document.getElementById('battle-result-modal');

// --- HELPER FUNKTIONEN ---
function uuid() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
}

function showToast(message) {
    const toast = document.getElementById('toast');
    const toastMessage = document.getElementById('toast-message');
    if (!toast || !toastMessage) return;
    toastMessage.innerText = message;
    toast.classList.remove('hidden');
    setTimeout(() => {
        toast.classList.add('hidden');
    }, 3000);
}

// --- INITIALISIERUNG & SPEICHERN ---
function initializeGame() {
    // Event Delegation für Spieler-Angriffe in der Arena
    document.addEventListener('click', (event) => {
        const button = event.target.closest('button[data-action="player-attack"]');
        if (button && currentView === 'arena') {
            if (!button.disabled) {
                playerAttack(button.dataset.slot);
            }
        }
    });

    const savedData = localStorage.getItem(SAVE_GAME_KEY);
    if (savedData) {
        if (confirm("Ein gespeicherter Spielstand wurde gefunden. Möchtest du ihn laden?")) {
            loadGame();
        } else {
            startNewGame();
        }
    } else {
        startNewGame();
    }
}

function startNewGame() {
    generateMarket();
    navigateTo('market');
    renderAll();
}

function saveGame() {
    try {
        localStorage.setItem(SAVE_GAME_KEY, JSON.stringify(player));
        showToast("Spiel gespeichert!");
    } catch (e) {
        console.error("Fehler beim Speichern des Spiels:", e);
        alert("Spiel konnte nicht gespeichert werden.");
    }
}

function loadGame() {
    const savedData = localStorage.getItem(SAVE_GAME_KEY);
    if (savedData) {
        try {
            player = JSON.parse(savedData);
            showToast("Spielstand geladen!");
            navigateTo('workshop');
            renderAll();
        } catch (e) {
            console.error("Fehler beim Laden des Spiels:", e);
            alert("Der gespeicherte Spielstand ist fehlerhaft und konnte nicht geladen werden.");
            localStorage.removeItem(SAVE_GAME_KEY);
            startNewGame();
        }
    }
}

// --- NAVIGATION ---
function navigateTo(viewName) {
    currentView = viewName;
    Object.values(views).forEach(v => v.classList.remove('active-view'));
    if (views[viewName]) {
        views[viewName].classList.add('active-view');
    }

    Object.values(navButtons).forEach(b => {
        b.classList.remove('btn-primary', 'text-gray-900');
        b.classList.add('btn-secondary');
    });
    if (navButtons[viewName]) {
        navButtons[viewName].classList.add('btn-primary');
        navButtons[viewName].classList.remove('btn-secondary');
    }

    if (viewName === 'market') generateMarket();
    if (viewName === 'arena' && !battleState.active) startBattle();
    renderAll();
}

function renderAll() {
    if (creditsEl) creditsEl.innerText = player.credits;
    if (currentView === 'market') renderMarket();
    if (currentView === 'workshop') renderWorkshop();
    if (currentView === 'arena') renderArena();
}

// --- MARKT FUNKTIONEN ---
function generateMarket() {
    marketItems = [];
    const usedIds = new Set();
    const numItems = Math.min(6, ALL_PARTS.length);

    const weightedPool = [];
    ALL_PARTS.forEach(part => {
        const weight = RARITY_CONFIG[part.rarity]?.marketWeight || 1;
        for (let i = 0; i < weight; i++) {
            weightedPool.push(part);
        }
    });

    if (weightedPool.length === 0) {
        renderMarket();
        return;
    }

    for (let i = weightedPool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [weightedPool[i], weightedPool[j]] = [weightedPool[j], weightedPool[i]];
    }

    for (const part of weightedPool) {
        if (!usedIds.has(part.id)) {
            marketItems.push(part);
            usedIds.add(part.id);
        }
        if (marketItems.length >= numItems) break;
    }

    if (marketItems.length < numItems) {
        const availableParts = ALL_PARTS.filter(p => !usedIds.has(p.id));
        while (marketItems.length < numItems && availableParts.length > 0) {
            const randomIndex = Math.floor(Math.random() * availableParts.length);
            marketItems.push(availableParts.splice(randomIndex, 1)[0]);
        }
    }

    renderMarket();
}

function renderMarket() {
    if (!marketItemsEl) return;
    marketItemsEl.innerHTML = '';
    marketItems.forEach(item => {
        const canAfford = player.credits >= item.cost;
        const rarityConf = RARITY_CONFIG[item.rarity] || { name: 'Standard', color: 'text-gray-300' };
        const iconSVG = TYPE_ICONS[item.type] || '';
        let specialText = '';
        if (item.special) {
            specialText = `<div class="mt-2 text-sm ${rarityConf.color}">Effekt: ${item.special.text}</div>`;
        }

        let setText = '';
        if (item.setName) {
            setText = `<div class="mt-2 text-sm text-green-400 font-semibold">${item.setName}</div>`;
        }

        const statsHTML = item.stats
            ? Object.entries(item.stats).map(([key, val]) => `<div>${key.charAt(0).toUpperCase() + key.slice(1)}: <span class="font-semibold text-white">${val}</span></div>`).join('')
            : '';

        const buttonHTML = `<button class="btn ${canAfford ? 'btn-primary' : 'btn-secondary disabled'}" onclick="confirmBuy('${item.id}')" ${!canAfford ? 'disabled' : ''}>Kaufen</button>`;
        marketItemsEl.innerHTML += `
            <div class="card p-4 flex flex-col justify-between relative">
                <div class="absolute top-3 right-3" title="${item.type}">${iconSVG}</div>
                <div>
                    <h4 class="text-lg font-bold ${rarityConf.color}">${item.name} <span class="text-sm font-normal text-gray-400">(${item.type})</span></h4>
                    <div class="text-xs ${rarityConf.color}">${rarityConf.name}</div>
                    <div class="text-sm text-gray-300 mt-2">
                        ${statsHTML}
                    </div>
                    ${specialText}
                    ${setText}
                </div>
                <div class="flex justify-between items-center mt-4">
                    <span class="text-lg font-bold text-yellow-400">${item.cost} C</span>
                    ${buttonHTML}
                </div>
            </div>
        `;
    });
}

function confirmBuy(itemId) {
    const item = ALL_PARTS.find(p => p.id === itemId);
    if (!item || player.credits < item.cost) return;

    document.getElementById('confirm-buy-text').innerText = `Möchtest du "${item.name}" für ${item.cost} Credits kaufen?`;
    const confirmBtn = document.getElementById('confirm-buy-btn');
    confirmBtn.onclick = () => buyItem(itemId);
    const cancelBtn = document.getElementById('cancel-buy-btn');
    cancelBtn.onclick = () => confirmBuyModal.classList.add('hidden');
    confirmBuyModal.classList.remove('hidden');
}

function buyItem(itemId) {
    const item = ALL_PARTS.find(p => p.id === itemId);
    if (!item || player.credits < item.cost) return;

    player.credits -= item.cost;
    const newItemInstance = { ...item, instanceId: uuid() };

    if (item.stats && item.stats.hp) {
        newItemInstance.currentHP = item.stats.hp;
    }

    if (item.type === 'Werkzeug') {
        player.tools.push(newItemInstance);
    } else {
        player.inventory.push(newItemInstance);
    }

    confirmBuyModal.classList.add('hidden');
    renderAll();
}

// --- WERKSTATT FUNKTIONEN ---
function renderWorkshop() {
    renderRobotSlots();
    renderInventory();
    renderWorkshopTools();
    renderActiveSetBonuses();
}

function calculateRepairCost(item) {
    const totalDiscount = player.tools.reduce((acc, tool) => {
        if (tool.special?.effect === 'repair_discount') {
            return acc + tool.special.value;
        }
        return acc;
    }, 0);

    const maxHP = item.stats.hp;
    const baseRepairCost = Math.ceil((item.cost / 2) * ((maxHP - item.currentHP) / maxHP));
    const finalCost = Math.ceil(baseRepairCost * (1 - totalDiscount));
    return Math.max(1, finalCost);
}

function renderRobotSlots() {
    const slotsContainer = document.getElementById('robot-slots-visual');
    if (!slotsContainer) return;
    slotsContainer.innerHTML = '';

    slotsContainer.innerHTML = `
        <svg class="robot-silhouette-svg" viewBox="0 0 100 150" xmlns="http://www.w3.org/2000/svg">
            <path d="M 30 10 H 70 L 75 40 V 50 L 60 60 V 70 L 70 100 L 75 140 H 65 L 70 100 L 60 70 H 40 L 30 100 L 35 140 H 25 L 30 100 L 40 70 V 60 L 25 50 V 40 L 30 10 Z" fill="none" stroke="var(--color-border)" stroke-width="2" />
        </svg>
    `;

    Object.keys(player.robot).forEach(slotName => {
        const item = player.robot[slotName];
        const positionClass = SLOT_POSITIONS[slotName] || '';
        let slotHTML = '';

        if (item) {
            const rarityConf = RARITY_CONFIG[item.rarity] || { name: 'Standard', color: 'text-gray-300', hex: '#D1D5DB' };
            const itemIcon = (TYPE_ICONS[item.type] || '').replace('w-8 h-8', 'w-10 h-10').replace('text-gray-400', rarityConf.color);
            const maxHP = item.stats.hp;
            const hpPercentage = (item.currentHP / maxHP) * 100;
            const repairCost = calculateRepairCost(item);

            let setText = '';
            if (item.setName) {
                setText = `<div class="text-xs text-green-400 font-semibold">${item.setName}</div>`;
            }

            slotHTML = `
                <div id="${positionClass}" class="slot-wrapper">
                    <div class="slot-circle slot-filled" style="border-color: ${rarityConf.hex}; box-shadow: 0 0 15px ${rarityConf.hex}60;">
                        ${itemIcon}
                    </div>
                    <span class="slot-name-label ${rarityConf.color}">${item.name}</span>
                    <div class="card p-2 mt-2 w-full text-xs text-left rounded">
                         ${setText}
                         <div class="text-xs text-gray-400">HP: ${item.currentHP} / ${maxHP}</div>
                         <div class="health-bar-bg w-full h-1.5 rounded-full mt-1">
                            <div class="health-bar-fill h-1.5 rounded-full" style="width: ${hpPercentage}%"></div>
                         </div>
                         ${hpPercentage < 100 ? `<button class="btn btn-secondary btn-sm w-full mt-2 text-xs" onclick="repairItem('${item.instanceId}')">Reparieren (${repairCost} C)</button>` : ''}
                         <button class="btn btn-secondary btn-sm w-full mt-1 text-xs" onclick="unequipItem('${slotName}')">Ablegen</button>
                    </div>
                </div>
            `;
        } else {
            slotHTML = `
                <div id="${positionClass}" class="slot-wrapper" title="${slotName}">
                    <div class="slot-circle slot-empty">
                        <svg class="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6"></path></svg>
                    </div>
                    <span class="slot-name-label text-gray-500">${slotName}</span>
                </div>
            `;
        }
        slotsContainer.innerHTML += slotHTML;
    });
}

function renderInventory() {
    if (!inventoryItemsEl) return;
    inventoryItemsEl.innerHTML = '';
    if (player.inventory.length === 0) {
        inventoryItemsEl.innerHTML = '<p class="text-gray-400 col-span-full text-center">Dein Inventar ist leer.</p>';
        return;
    }
    player.inventory.forEach(item => {
        const maxHP = item.stats.hp;
        const hpPercentage = (item.currentHP / maxHP) * 100;
        const repairCost = calculateRepairCost(item);
        const sellPrice = Math.ceil(item.cost * 0.75 - repairCost);
        const rarityConf = RARITY_CONFIG[item.rarity] || { name: 'Standard', color: 'text-gray-300' };
        let specialText = '';
        if (item.special) {
            specialText = `<div class="mt-2 text-sm ${rarityConf.color}">Effekt: ${item.special.text}</div>`;
        }

        let setText = '';
        if (item.setName) {
            setText = `<div class="mt-2 text-sm text-green-400 font-semibold">${item.setName}</div>`;
        }

        inventoryItemsEl.innerHTML += `
        <div class="card p-4 flex flex-col justify-between">
            <div>
                <h4 class="text-lg font-bold ${rarityConf.color}">${item.name} <span class="text-sm font-normal text-gray-400">(${item.type})</span></h4>
                <div class="text-xs ${rarityConf.color}">${rarityConf.name}</div>
                <div class="text-sm text-gray-300 mt-2">
                    ${Object.entries(item.stats).map(([key, val]) => `<div>${key.charAt(0).toUpperCase() + key.slice(1)}: <span class="font-semibold text-white">${val}</span></div>`).join('')}
                </div>
                ${specialText}
                ${setText}
                ${maxHP ? `
                    <div class="text-xs text-gray-400 mt-2">HP: ${item.currentHP} / ${maxHP}</div>
                    <div class="health-bar-bg w-full h-2 rounded-full mt-1">
                        <div class="health-bar-fill h-2 rounded-full" style="width: ${hpPercentage}%"></div>
                    </div>
                `: ''}
            </div>
            <div class="mt-4 flex flex-col space-y-2">
                <button class="btn btn-secondary text-xs" onclick="sellItem('${item.instanceId}', ${sellPrice})">Verkaufen (${sellPrice} C)</button>
                ${hpPercentage < 100 ? `<button class="btn btn-secondary text-xs" onclick="repairItem('${item.instanceId}')">Reparieren (${repairCost} C)</button>` : ''}
                <button class="btn btn-primary text-xs" onclick="equipItem('${item.instanceId}')">Ausrüsten</button>
            </div>
        </div>
    `;
    });
}

function sellItem(instanceId, price) {
    const itemIndex = player.inventory.findIndex(i => i.instanceId === instanceId);
    if (itemIndex === -1) return;
    if (confirm(`Wirklich verkaufen für ${price} Credits?`)) {
        player.inventory.splice(itemIndex, 1);
        player.credits += price;
        renderAll();
    }
}

function equipItem(instanceId) {
    const itemIndex = player.inventory.findIndex(i => i.instanceId === instanceId);
    if (itemIndex === -1) return;

    const item = player.inventory[itemIndex];
    let targetSlot = null;

    if (item.slot === 'Arm') {
        if (!player.robot['L-Arm']) targetSlot = 'L-Arm';
        else if (!player.robot['R-Arm']) targetSlot = 'R-Arm';
    } else {
        if (!player.robot[item.slot]) targetSlot = item.slot;
    }

    if (targetSlot) {
        if (player.robot[targetSlot]) {
            unequipItem(targetSlot);
        }
        player.robot[targetSlot] = item;
        player.inventory.splice(itemIndex, 1);
        renderWorkshop();
    } else {
        alert(`Kein freier Slot für "${item.name}"!`);
    }
}

function unequipItem(slotName) {
    const item = player.robot[slotName];
    if (!item) return;

    player.inventory.push(item);
    player.robot[slotName] = null;
    renderWorkshop();
}

function repairItem(instanceId) {
    let item = Object.values(player.robot).find(i => i && i.instanceId === instanceId);
    if (!item) {
        item = player.inventory.find(i => i.instanceId === instanceId);
    }

    if (!item) return;

    const repairCost = calculateRepairCost(item);

    if (player.credits >= repairCost) {
        player.credits -= repairCost;
        item.currentHP = item.stats.hp;
        renderAll();
    } else {
        alert("Nicht genug Credits für die Reparatur!");
    }
}

function renderWorkshopTools() {
    const toolsEl = document.getElementById('workshop-tools');
    if (!toolsEl) return;
    toolsEl.innerHTML = '';
    if (player.tools.length === 0) {
        toolsEl.innerHTML = '<p class="text-gray-400 text-center">Keine Werkzeuge vorhanden.</p>';
        return;
    }

    player.tools.forEach(tool => {
        const rarityConf = RARITY_CONFIG[tool.rarity] || { color: 'text-gray-300' };
        toolsEl.innerHTML += `
            <div class="card p-3">
                <div class="font-bold ${rarityConf.color}">${tool.name}</div>
                <div class="text-sm ${rarityConf.color}">${tool.special.text}</div>
            </div>
        `;
    });
}

function renderActiveSetBonuses() {
    const bonusEl = document.getElementById('workshop-set-bonuses');
    if (!bonusEl) return;
    bonusEl.innerHTML = '';
    const equippedSets = {};

    Object.values(player.robot).forEach(item => {
        if (item && item.setName) {
            if (!equippedSets[item.setName]) {
                equippedSets[item.setName] = 0;
            }
            equippedSets[item.setName]++;
        }
    });

    if (Object.keys(equippedSets).length === 0) {
        bonusEl.innerHTML = '<p class="text-gray-400 text-center">Keine Set-Boni aktiv.</p>';
        return;
    }

    Object.entries(equippedSets).forEach(([setName, count]) => {
        const setInfo = SET_BONUSES[setName];
        if (!setInfo) return;

        let bonusHTML = `<div class="card p-3">`;
        bonusHTML += `<div class="font-bold text-green-400">${setName} (${count} Teile)</div>`;

        for (let i = 2; i <= 4; i++) {
            if (setInfo[i]) {
                const active = count >= i;
                bonusHTML += `<div class="text-sm ${active ? 'text-white' : 'text-gray-500'}">(${i}) ${setInfo[i].text}</div>`;
            }
        }
        bonusHTML += `</div>`;
        bonusEl.innerHTML += bonusHTML;
    });
}

// --- ARENA & KAMPF FUNKTIONEN ---
function getRobotPower(robot) {
    return Object.values(robot).reduce((sum, item) => sum + (item ? item.cost : 0), 0);
}

function generateOpponent() {
    const playerPower = getRobotPower(player.robot);
    opponent = {
        'L-Arm': null,
        'R-Arm': null,
        'Rumpf': null,
        'Beine': null,
        'Energie': null,
    };

    const targetPower = Math.max(30, playerPower * (0.8 + Math.random() * 0.4));
    let currentPower = 0;

    const partTypes = ['Rumpf', 'Beine', 'Energie', 'Arm', 'Arm'];

    for (const type of partTypes) {
        let slotToFill = null;
        if (type === 'Arm') {
            if (!opponent['L-Arm']) slotToFill = 'L-Arm';
            else if (!opponent['R-Arm']) slotToFill = 'R-Arm';
        } else {
            if (!opponent[type]) slotToFill = type;
        }

        if (slotToFill) {
            const potentialParts = ALL_PARTS.filter(p => p.slot === type && p.type !== 'Werkzeug' && p.cost <= Math.max(30, targetPower - currentPower + 30));
            if (potentialParts.length > 0) {
                const part = potentialParts[Math.floor(Math.random() * potentialParts.length)];
                opponent[slotToFill] = { ...part, instanceId: uuid(), currentHP: part.stats.hp };
                currentPower += part.cost;
            }
        }
    }
}

function startBattle() {
    if (Object.values(player.robot).every(p => p === null)) {
        alert("Du kannst nicht ohne Teile kämpfen!");
        navigateTo('workshop');
        return;
    }

    generateOpponent();

    battleState.playerBattleParts = JSON.parse(JSON.stringify(player.robot));
    battleState.opponentBattleParts = JSON.parse(JSON.stringify(opponent));

    battleState.playerBattleParts.lastStandUsed = false;
    battleState.opponentBattleParts.lastStandUsed = false;

    // Cooldown-Reduktionseffekte
    Object.values(battleState.playerBattleParts).forEach(part => {
        if (part?.special?.effect === 'cooldown_reduction') {
            Object.values(battleState.playerBattleParts).forEach(weapon => {
                if (weapon?.type === 'Waffe') weapon.stats.cooldown -= part.special.value;
            });
        }
    });
    Object.values(battleState.opponentBattleParts).forEach(part => {
        if (part?.special?.effect === 'cooldown_reduction') {
            Object.values(battleState.opponentBattleParts).forEach(weapon => {
                if (weapon?.type === 'Waffe') weapon.stats.cooldown -= part.special.value;
            });
        }
    });

    const playerEnergyCore = Object.values(battleState.playerBattleParts).find(p => p?.slot === 'Energie');
    battleState.playerMaxEnergy = BASE_ENERGY_MAX + (playerEnergyCore?.stats.maxEnergy || 0);
    battleState.playerEnergyRegen = BASE_ENERGY_REGEN + (playerEnergyCore?.stats.energyGen || 0);
    battleState.playerCurrentEnergy = battleState.playerMaxEnergy;

    const opponentEnergyCore = Object.values(battleState.opponentBattleParts).find(p => p?.slot === 'Energie');
    battleState.opponentMaxEnergy = BASE_ENERGY_MAX + (opponentEnergyCore?.stats.maxEnergy || 0);
    battleState.opponentEnergyRegen = BASE_ENERGY_REGEN + (opponentEnergyCore?.stats.energyGen || 0);
    battleState.opponentCurrentEnergy = battleState.opponentMaxEnergy;

    const playerBoost = Object.values(battleState.playerBattleParts).find(p => p?.special?.effect === 'initial_boost');
    if (playerBoost) battleState.playerCurrentEnergy *= playerBoost.special.value;
    const opponentBoost = Object.values(battleState.opponentBattleParts).find(p => p?.special?.effect === 'initial_boost');
    if (opponentBoost) battleState.opponentCurrentEnergy *= opponentBoost.special.value;

    battleState.active = true;
    battleState.playerCooldowns = {};
    battleState.opponentCooldowns = {};
    battleState.lastPlayerAttack = {};
    battleState.lastOpponentAttack = {};

    battleState.playerStartHP = Object.values(player.robot).reduce((sum, p) => sum + (p ? p.currentHP : 0), 0);

    Object.entries(battleState.playerBattleParts).forEach(([slot, item]) => {
        if (item && item.type === 'Waffe') {
            battleState.playerCooldowns[slot] = 0;
            battleState.lastPlayerAttack[slot] = 0;
        }
    });
    Object.entries(battleState.opponentBattleParts).forEach(([slot, item]) => {
        if (item && item.type === 'Waffe') {
            battleState.opponentCooldowns[slot] = 0;
            battleState.lastOpponentAttack[slot] = item.stats.cooldown * Math.random();
        }
    });

    battleState.lastFrameTime = performance.now();
    renderArena();
    requestAnimationFrame(gameLoop);
}

function createArenaPartHTML(part, originalPart, slot, isPlayer) {
    if (!part) {
        return `<div class="card p-3 border-dashed text-center text-gray-400">${slot}: Leer</div>`;
    }

    const maxHP = part.stats.hp;
    const hpPercentage = Math.max(0, (part.currentHP / maxHP) * 100);
    const rarityConf = RARITY_CONFIG[part.rarity] || { color: 'text-gray-300' };

    let actionButton = '';
    if (isPlayer && part.type === 'Waffe') {
        const energyCost = part.stats.energyCost || 0;
        const energyCostText = energyCost > 0 ? ` / ${energyCost} E` : '';
        actionButton = `
            <div class="relative w-full h-8 mt-2">
                <button class="btn btn-danger w-full h-full text-sm" data-action="player-attack" data-slot="${slot}">Angriff${energyCostText}</button>
                <div id="cooldown-${slot}" class="cooldown-overlay"></div>
            </div>
        `;
    }

    return `
        <div class="card p-3 relative" id="part-${part.instanceId}">
            <div class="flex justify-between items-center text-sm">
                <span class="font-bold ${rarityConf.color}">${slot}: ${part.name}</span>
                <span>HP: ${Math.ceil(part.currentHP)} / ${maxHP}</span>
            </div>
            <div class="health-bar-bg w-full h-2 rounded-full mt-1">
                <div class="health-bar-fill h-2 rounded-full" style="width: ${hpPercentage}%; background-color: ${hpPercentage < 30 ? 'var(--color-danger)' : 'var(--color-accent)'}"></div>
            </div>
            ${actionButton}
            <div id="destroyed-${part.instanceId}" class="destroyed-overlay hidden">ZERSTÖRT</div>
        </div>
    `;
}

function renderArena() {
    const playerPartsEl = document.getElementById('player-robot-parts');
    const opponentPartsEl = document.getElementById('opponent-robot-parts');
    if (!playerPartsEl || !opponentPartsEl) return;

    playerPartsEl.innerHTML = Object.entries(battleState.playerBattleParts).map(([slot, part]) => createArenaPartHTML(part, player.robot[slot], slot, true)).join('');
    opponentPartsEl.innerHTML = Object.entries(battleState.opponentBattleParts).map(([slot, part]) => createArenaPartHTML(part, opponent[slot], slot, false)).join('');

    const playerEnergyPercentage = (battleState.playerCurrentEnergy / battleState.playerMaxEnergy) * 100;
    const playerEnergyBar = document.getElementById('player-energy-bar');
    if (playerEnergyBar) playerEnergyBar.style.width = `${playerEnergyPercentage}%`;

    const opponentEnergyPercentage = (battleState.opponentCurrentEnergy / battleState.opponentMaxEnergy) * 100;
    const opponentEnergyBar = document.getElementById('opponent-energy-bar');
    if (opponentEnergyBar) opponentEnergyBar.style.width = `${opponentEnergyPercentage}%`;
}

function gameLoop(timestamp) {
    if (!battleState.active) return;
    const deltaTime = (timestamp - battleState.lastFrameTime) / 1000;
    battleState.lastFrameTime = timestamp;

    const playerEnergyCore = Object.values(battleState.playerBattleParts).find(p => p?.slot === 'Energie');
    const opponentEnergyCore = Object.values(battleState.opponentBattleParts).find(p => p?.slot === 'Energie');

    const playerCoreActive = playerEnergyCore && playerEnergyCore.currentHP > 0;
    const opponentCoreActive = opponentEnergyCore && opponentEnergyCore.currentHP > 0;

    battleState.playerMaxEnergy = BASE_ENERGY_MAX + (playerCoreActive ? playerEnergyCore.stats.maxEnergy || 0 : 0);
    battleState.playerEnergyRegen = BASE_ENERGY_REGEN + (playerCoreActive ? playerEnergyCore.stats.energyGen || 0 : 0);

    battleState.opponentMaxEnergy = BASE_ENERGY_MAX + (opponentCoreActive ? opponentEnergyCore.stats.maxEnergy || 0 : 0);
    battleState.opponentEnergyRegen = BASE_ENERGY_REGEN + (opponentCoreActive ? opponentEnergyCore.stats.energyGen || 0 : 0);

    battleState.playerCurrentEnergy = Math.min(battleState.playerMaxEnergy, battleState.playerCurrentEnergy + battleState.playerEnergyRegen * deltaTime);
    battleState.opponentCurrentEnergy = Math.min(battleState.opponentMaxEnergy, battleState.opponentCurrentEnergy + battleState.opponentEnergyRegen * deltaTime);

    const playerEnergyBar = document.getElementById('player-energy-bar');
    if (playerEnergyBar) playerEnergyBar.style.width = `${(battleState.playerCurrentEnergy / battleState.playerMaxEnergy) * 100}%`;
    const opponentEnergyBar = document.getElementById('opponent-energy-bar');
    if (opponentEnergyBar) opponentEnergyBar.style.width = `${(battleState.opponentCurrentEnergy / battleState.opponentMaxEnergy) * 100}%`;

    const applyFrameEffects = (parts) => {
        Object.values(parts).forEach(part => {
            if (!part || part.currentHP <= 0) return;

            if (part.special?.effect === 'shield_recharge' && parts.currentEnergy > 0) {
                part.currentHP = Math.min(part.stats.hp, part.currentHP + part.special.value * deltaTime);
            }
            if (part.special?.effect === 'self_repair') {
                Object.values(parts).forEach(p_to_repair => {
                    if (p_to_repair) {
                        p_to_repair.currentHP = Math.min(p_to_repair.stats.hp, p_to_repair.currentHP + part.special.value * deltaTime);
                    }
                });
            }
        });
    };
    applyFrameEffects(battleState.playerBattleParts);
    applyFrameEffects(battleState.opponentBattleParts);

    const updatePartUI = (part) => {
        if (!part) return;
        const partEl = document.getElementById(`part-${part.instanceId}`);
        if (!partEl) return;

        const maxHP = part.stats.hp;
        const hpPercentage = Math.max(0, (part.currentHP / maxHP) * 100);

        const hpTextEl = partEl.querySelector('.flex > span:last-child');
        if (hpTextEl) {
            hpTextEl.innerText = `HP: ${Math.ceil(part.currentHP)} / ${maxHP}`;
        }

        const healthBarFillEl = partEl.querySelector('.health-bar-fill');
        if (healthBarFillEl) {
            healthBarFillEl.style.width = `${hpPercentage}%`;
            healthBarFillEl.style.backgroundColor = hpPercentage < 30 ? 'var(--color-danger)' : 'var(--color-accent)';
        }

        const destroyedOverlay = partEl.querySelector(`#destroyed-${part.instanceId}`);
        if (destroyedOverlay) {
            destroyedOverlay.classList.toggle('hidden', part.currentHP > 0);
        }
    };

    Object.values(battleState.playerBattleParts).forEach(updatePartUI);
    Object.values(battleState.opponentBattleParts).forEach(updatePartUI);

    Object.entries(battleState.playerBattleParts).forEach(([slot, item]) => {
        if (item && item.type === 'Waffe') {
            const cooldown = item.stats.cooldown;
            const elapsed = timestamp - (battleState.lastPlayerAttack[slot] || 0);
            const cooldownPercentage = Math.min(100, (elapsed / cooldown) * 100);
            battleState.playerCooldowns[slot] = Math.max(0, cooldown - elapsed);

            const partEl = document.getElementById(`part-${item.instanceId}`);
            if (!partEl) return;

            const button = partEl.querySelector('button[data-action="player-attack"]');
            const overlay = partEl.querySelector('.cooldown-overlay');

            if (overlay) {
                overlay.style.height = `${100 - cooldownPercentage}%`;
            }
            if (button) {
                const energyCost = item.stats.energyCost || 0;
                button.disabled = item.currentHP <= 0 || cooldownPercentage < 100 || battleState.playerCurrentEnergy < energyCost;
            }
        }
    });

    Object.entries(battleState.opponentBattleParts).forEach(([slot, item]) => {
        if (item && item.type === 'Waffe' && item.currentHP > 0) {
            const cooldown = item.stats.cooldown;
            const elapsed = timestamp - (battleState.lastOpponentAttack[slot] || 0);
            const energyCost = item.stats.energyCost || 0;

            if (elapsed >= cooldown && battleState.opponentCurrentEnergy >= energyCost) {
                opponentAttack(slot);
                battleState.lastOpponentAttack[slot] = timestamp;
            }
        }
    });

    const playerCanAttack = Object.values(battleState.playerBattleParts).some(p => p?.type === 'Waffe' && p.currentHP > 0);
    const opponentCanAttack = Object.values(battleState.opponentBattleParts).some(p => p?.type === 'Waffe' && p.currentHP > 0);

    if (!playerCanAttack && !opponentCanAttack && battleState.active) {
        endBattle('draw');
        return;
    }

    checkEndCondition();
    requestAnimationFrame(gameLoop);
}

function showDamage(partInstanceId, damage, specialText = null) {
    const partEl = document.getElementById(`part-${partInstanceId}`);
    if (!partEl) return;

    const damageEl = document.createElement('div');
    damageEl.className = 'damage-popup';
    damageEl.innerText = specialText ? specialText : `-${damage}`;
    damageEl.style.color = specialText ? '#22c55e' : '#EF4444';
    damageEl.style.left = `${Math.random() * 50 + 25}%`;
    damageEl.style.top = `${Math.random() * 50 + 25}%`;
    partEl.appendChild(damageEl);

    setTimeout(() => damageEl.remove(), 1000);
}

function handleAttack(attackerParts, defenderParts, weaponSlot) {
    const dodgePart = Object.values(defenderParts).find(p => p?.special?.effect === 'dodge_chance');
    if (dodgePart && dodgePart.currentHP > 0 && Math.random() < dodgePart.special.value) {
        const torso = Object.values(defenderParts).find(p => p?.slot === 'Rumpf') || Object.values(defenderParts).find(p => p);
        if (torso) showDamage(torso.instanceId, 0, 'Ausgewichen!');
        return;
    }

    const weapon = attackerParts[weaponSlot];
    const targetableParts = Object.values(defenderParts).filter(p => p && p.currentHP > 0);
    if (targetableParts.length === 0) return;

    const target = targetableParts[Math.floor(Math.random() * targetableParts.length)];
    let damage = Math.round(weapon.stats.damage * (0.8 + Math.random() * 0.4));

    if (weapon.special?.effect === 'armor_pierce' && target.slot === 'Rumpf') {
        damage = Math.round(damage * weapon.special.value);
    }

    if (weapon.special?.effect === 'rampage') {
        const attackerTorso = Object.values(attackerParts).find(p => p?.slot === 'Rumpf');
        if (attackerTorso) {
            const missingHpPercent = 1 - (attackerTorso.currentHP / attackerTorso.stats.hp);
            const damageMultiplier = 1 + (missingHpPercent * (weapon.special.value - 1));
            damage = Math.round(damage * damageMultiplier);
        }
    }

    const reflectPart = Object.values(defenderParts).find(p => p?.special?.effect === 'damage_reflect');
    if (reflectPart && reflectPart.currentHP > 0) {
        const reflectDamage = Math.round(damage * reflectPart.special.value);
        const attackerTorso = Object.values(attackerParts).find(p => p?.slot === 'Rumpf');
        if (attackerTorso && reflectDamage > 0) {
            attackerTorso.currentHP -= reflectDamage;
            showDamage(attackerTorso.instanceId, reflectDamage);
        }
    }

    target.currentHP -= damage;

    if (target.currentHP <= 0 && target.special?.effect === 'last_stand' && !defenderParts.lastStandUsed) {
        target.currentHP = 1;
        defenderParts.lastStandUsed = true;
        showDamage(target.instanceId, 0, 'Überlebt!');
    }

    showDamage(target.instanceId, damage);

    if (target.currentHP <= 0) {
        target.currentHP = 0;
    }

    if (weapon.special?.effect === 'lifesteal') {
        const healAmount = Math.round(damage * weapon.special.value);
        const torso = Object.values(attackerParts).find(p => p?.slot === 'Rumpf');
        if (torso) {
            torso.currentHP = Math.min(torso.stats.hp, torso.currentHP + healAmount);
            showDamage(torso.instanceId, 0, `+${healAmount}`);
        }
    }

    if (weapon.special?.effect === 'energy_drain') {
        const drainAmount = weapon.special.value;
        defenderParts.currentEnergy = Math.max(0, defenderParts.currentEnergy - drainAmount);
        attackerParts.currentEnergy = Math.min(attackerParts.maxEnergy, attackerParts.currentEnergy + drainAmount);
    }

    const hastePart = Object.values(defenderParts).find(p => p?.special?.effect === 'cooldown_haste');
    if (hastePart && hastePart.currentHP > 0 && defenderParts.lastPlayerAttack) {
        Object.keys(defenderParts.lastPlayerAttack).forEach(slot => {
            defenderParts.lastPlayerAttack[slot] -= hastePart.special.value;
        });
    }
}

function playerAttack(slot) {
    const weapon = battleState.playerBattleParts[slot];
    const cooldownRemaining = battleState.playerCooldowns[slot];
    const energyCost = weapon?.stats?.energyCost || 0;

    if (!weapon || cooldownRemaining > 0 || battleState.playerCurrentEnergy < energyCost || !battleState.active) {
        return;
    }

    battleState.playerCurrentEnergy -= energyCost;
    handleAttack(battleState.playerBattleParts, battleState.opponentBattleParts, slot);
    battleState.lastPlayerAttack[slot] = performance.now();
}

function opponentAttack(slot) {
    const weapon = battleState.opponentBattleParts[slot];
    if (!weapon || !battleState.active) return;

    const energyCost = weapon.stats.energyCost || 0;
    battleState.opponentCurrentEnergy -= energyCost;

    handleAttack(battleState.opponentBattleParts, battleState.playerBattleParts, slot);
}

function checkEndCondition() {
    const isPlayerAlive = Object.values(battleState.playerBattleParts).some(p => p && p.currentHP > 0);
    const isOpponentAlive = Object.values(battleState.opponentBattleParts).some(p => p && p.currentHP > 0);

    if (!isPlayerAlive) {
        endBattle('loss');
    } else if (!isOpponentAlive) {
        endBattle('win');
    }
}

function endBattle(result) {
    battleState.active = false;

    Object.keys(player.robot).forEach(slot => {
        if (player.robot[slot]) {
            const finalBattlePart = battleState.playerBattleParts[slot];
            player.robot[slot].currentHP = finalBattlePart.currentHP;
        }
    });

    const titleEl = document.getElementById('battle-result-title');
    const baseEl = document.getElementById('battle-result-base');
    const bonusEl = document.getElementById('battle-result-bonus');
    const totalEl = document.getElementById('battle-result-total');

    let baseReward = 0;
    let bonusReward = 0;

    if (result === 'win') {
        titleEl.innerText = "Sieg!";
        titleEl.className = "text-2xl font-bold mb-4 text-emerald-400";
        baseReward = 50 + Math.round(getRobotPower(opponent) * 0.2);

        const playerCurrentHP = Object.values(player.robot).reduce((sum, p) => sum + (p ? p.currentHP : 0), 0);
        const hpLost = Math.max(0, battleState.playerStartHP - playerCurrentHP);
        const hpLostPercentage = battleState.playerStartHP > 0 ? (hpLost / battleState.playerStartHP) : 0;
        bonusReward = Math.max(0, Math.round(baseReward * (1 - hpLostPercentage)));

        baseEl.innerText = `Basis-Belohnung: ${baseReward} C`;
        bonusEl.innerText = `Effizienz-Bonus: ${bonusReward} C`;
    } else if (result === 'loss') {
        titleEl.innerText = "Niederlage";
        titleEl.className = "text-2xl font-bold mb-4 text-red-400";
        baseReward = 10;
        bonusReward = 0;
        baseEl.innerText = `Teilnahme-Belohnung: ${baseReward} C`;
        bonusEl.innerText = ``;
    } else {
        titleEl.innerText = "Unentschieden";
        titleEl.className = "text-2xl font-bold mb-4 text-amber-400";
        baseReward = 15;
        bonusReward = 0;
        baseEl.innerText = `Keine Waffen mehr: ${baseReward} C`;
        bonusEl.innerText = ``;
    }

    const totalReward = baseReward + bonusReward;
    totalEl.innerText = `Gesamt: ${totalReward} C`;
    player.credits += totalReward;
    if (creditsEl) creditsEl.innerText = player.credits;

    battleResultModal.classList.remove('hidden');
}

// --- EVENT LISTENERS ---
if (navButtons.market) navButtons.market.addEventListener('click', () => navigateTo('market'));
if (navButtons.workshop) navButtons.workshop.addEventListener('click', () => navigateTo('workshop'));
if (navButtons.arena) {
    navButtons.arena.addEventListener('click', () => {
        if (confirm("Bist du bereit zu kämpfen? Du kannst die Werkstatt danach nicht mehr betreten.")) {
            navigateTo('arena');
        }
    });
}

const battleResultCloseBtn = document.getElementById('battle-result-close-btn');
if (battleResultCloseBtn) {
    battleResultCloseBtn.addEventListener('click', () => {
        battleResultModal.classList.add('hidden');
        navigateTo('workshop');
    });
}

const saveGameBtn = document.getElementById('save-game-btn');
if (saveGameBtn) saveGameBtn.addEventListener('click', saveGame);

// --- SPIELSTART ---
document.addEventListener('DOMContentLoaded', initializeGame);
