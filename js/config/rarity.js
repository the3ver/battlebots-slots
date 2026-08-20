export const RARITY_CONFIG = {
    gewöhnlich:   { name: 'Gewöhnlich',   color: 'text-gray-300',   marketWeight: 100, hex: '#D1D5DB' },
    selten:       { name: 'Selten',       color: 'text-blue-400',   marketWeight: 45,  hex: '#60A5FA' },
    super_selten: { name: 'Super Selten', color: 'text-purple-500', marketWeight: 20,  hex: '#A855F7' },
    episch:       { name: 'Episch',       color: 'text-amber-400',  marketWeight: 5,   hex: '#F59E0B' },
    legendär:     { name: 'Legendär',     color: 'text-red-500',    marketWeight: 1,   hex: '#EF4444' },
};

export const TYPE_ICONS = {
    'Waffe': `<svg class="w-8 h-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14.5 17.5L3 6V3h3l11.5 11.5m-3 3l2 2 4.5-4.5-2-2m-1.5 1.5l-3-3M9.5 17.5L21 6V3h-3L6.5 14.5m3 3l-2 2-4.5-4.5 2-2m1.5 1.5l3-3"/></svg>`,
    'Panzerung': `<svg class="w-8 h-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 2L4 6v6c0 5.25 3.5 10.15 8 11.5 4.5-1.35 8-6.25 8-11.5V6l-8-4z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" d="M12 6.5v11.5M7.5 9.5l4.5 3 4.5-3"/></svg>`,
    'Antrieb': `<svg class="w-8 h-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 3v7m-4-4l4 4 4-4M6 14l3-5h6l3 5M8 14v6m8-6v6M5 20h6m2 0h6"/></svg>`,
    'Energie': `<svg class="w-8 h-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="2"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 2v3m0 14v3M2 12h3m14 0h3m-3.05-6.95l-2.12 2.12m-9.66 9.66l-2.12 2.12m0-13.9l2.12 2.12m9.66 9.66l2.12 2.12"/><circle cx="12" cy="12" r="7" stroke="currentColor" stroke-dasharray="3 3" stroke-width="1.5"/></svg>`,
    'Werkzeug': `<svg class="w-8 h-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 17l-4 4"/></svg>`
};

export const SLOT_POSITIONS = {
    'L-Arm': 'slot-pos-l-arm',
    'R-Arm': 'slot-pos-r-arm',
    'Rumpf': 'slot-pos-rumpf',
    'Beine': 'slot-pos-beine',
    'Energie': 'slot-pos-energie'
};
