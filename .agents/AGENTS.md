# Battlebots mit Slots - Agent Guide (`.agents/AGENTS.md`)

Willkommen im Repository von **Battlebots mit Slots** (`battlebots-slots`)!

---

## 📂 Projektstruktur

```
battlebots-slots/
├── index.html                 # Haupteinstiegspunkt (GitHub Pages kompatibel)
├── css/
│   └── style.css              # Stylesheets, Theme, Animationen & Silhouette
├── js/
│   └── battlebots.js          # Spiel-Engine (Markt, Werkstatt, Kampf, LocalStorage)
├── docs/
│   └── ideas-and-roadmap.md   # Upgrade-System, Bio-Generatoren, Roadmap
├── .agents/                   # Agenten-Konfiguration & Richtlinien
│   ├── AGENTS.md
│   └── rules/
│       └── battlebots-guidelines.md
├── .gitignore
├── package.json
└── README.md
```

---

## 🎮 Architektur-Überblick

1. **State Management**:
   - `player` Objekt mit `credits`, `inventory`, `tools` und `robot` Slots (`L-Arm`, `R-Arm`, `Rumpf`, `Beine`, `Energie`).
   - Persistenz über `localStorage` (`roboArenaSave_v1`).
2. **Markt**:
   - Dynamische Generierung aus `ALL_PARTS` unter Berücksichtigung von Seltenheits-Gewichtungen (`marketWeight`).
3. **Werkstatt**:
   - Visuelle SVG-Silhouette mit 5 überlagerten Slots.
   - Reparaturkosten-Berechnung mit Rabatten durch Werkzeuge (`repair_discount`).
4. **Arena-Kampf**:
   - `gameLoop` mit `requestAnimationFrame` für kontinuierliche Energie-Regeneration, Cooldowns und UI-Aktualisierung.
   - Treffer- und Schadenslogik mit Spezialeffekten (Lebensraub, Rüstungsdurchdringung, Schadensreflexion, Ausweichen, Letztes Gefecht).
