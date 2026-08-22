export const SET_BONUSES = {
    "Waffen des Blutsaugers": {
        2: {
            name: "Durst",
            text: "Durst (2): +10% Lebensraub auf alle Angriffe",
            lifesteal: 0.10
        },
        3: {
            name: "Jagd",
            text: "Jagd (3): +20% Angriffsgeschwindigkeit bei geschwächten Gegnern (< 50% HP)",
            huntThreshold: 0.50,
            speedBonus: 0.20
        },
        4: {
            name: "Unsterblichkeit",
            text: "Unsterblichkeit (4): Einmalige sofortige Rumpf-Wiederbelebung auf 30% HP",
            revivePercent: 0.30
        }
    }
};

