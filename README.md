# 🤖 Battlebots mit Slots (`battlebots-slots`)

[![Live Demo](https://img.shields.io/badge/Play%20Live-GitHub%20Pages-brightgreen?style=for-the-badge&logo=github)](https://the3ver.github.io/battlebots-slots/)

> **🎮 Direkt im Browser spielen:** **[https://the3ver.github.io/battlebots-slots/](https://the3ver.github.io/battlebots-slots/)**
> 
> Ein strategisches Mech-Baukasten- und Arena-Battler-Browserspiel mit Markt, Werkstatt, dynamischen Roboter-Slots, Teilschaden, fairem Matchmaking und persistentem Speichersystem.

---


## 🎮 Gameplay & Features

- **🛒 Markt**:
  - Dynamisch wechselndes Angebot an Roboterteilen (Waffen, Panzerung, Beine, Energiekerne) und Werkzeugen.
  - Wahrscheinlichkeitsbasierte Seltenheitsstufen (*Gewöhnlich*, *Selten*, *Super Selten*, *Episch*, *Legendär*).
  - Modernisierte Sci-Fi Vektor-Icons für jeden Ausrüstungstyp.
  - Kompakte Kategorien-Filterchips (*Alle*, *Waffen*, *Panzerung*, *Antrieb*, *Energie*, *Werkzeuge*).

- **🔧 Werkstatt**:
  - Interaktive Roboter-Silhouette mit **5 Ausrüstungs-Slots**:
    - **Rumpf**: Hauptpanzerung und Lebenspunktebasis.
    - **Linker Arm**: Waffe oder Defensivmodul.
    - **Rechter Arm**: Waffe oder Defensivmodul.
    - **Beine / Antrieb**: Mobilität, permanente Ausweichchance (`dodge`), Cooldown-Reduktion (`speed`) und aktive Ausweich-Dashes.
    - **Energie / Kern**: Maximale Energie & Energieregeneration pro Sekunde.
  - **Schnellaktionen**:
    - **`⚡ Alles ausrüsten`**: Wählt automatisch die stärksten Module aus dem Inventar und rüstet alle leeren Slots aus.
    - **`📦 Alles ablegen`**: Legt alle montierten Module mit einem Klick zurück ins Inventar.
  - Ausrüsten, Ablegen, Verkaufen und Reparieren von beschädigten Teilen.
  - Werkzeuge gewähren passive Boni (z. B. 10–25% Reparatur-Rabatt).
  - **Set-Boni**: Vollständig integriertes Set-System (z. B. *Waffen des Blutsaugers* mit Lebensraub, Jagd-Tempo und Rumpf-Wiederbelebung).


- **⚔️ Arena (Kampf)**:
  - **3-Sekunden Countdown & Sperr-Overlay**: Beim Betreten der Arena sichert ein animiertes Cyberpunk-Overlay die Systeme und zählt das Gefecht ein (`3` ➔ `2` ➔ `1` ➔ `KÄMPFEN!`).
  - **Faires Liga-Matchmaking**: Gegner skalieren dynamisch an die Ausrüstung des Spielers (gleiche Slot-Anzahl, Power-Budget 85–115%, angepasste Seltenheitsstufen).
  - **T.K.O.-System (Technisches K.O.)**:
    - Verliert eine Seite alle Waffen (0 Waffen-HP), endet der Kampf sofort siegreich durch Entwaffnung (`win_tko`) mit voller Belohnung.
  - **🏳️ Notausstieg / Aufgeben**:
    - Vorzeitiger Abbruch auswegloser Kämpfe, um verbleibende Bauteile vor Zerstörung und hohen Reparaturkosten zu retten.
  - **Kampfsperre für Navigation**: Während des Gefechts sind Markt, Werkstatt und Speichern gesperrt.
  - **Interaktiver Ausweich-Dash**: Mit installierten Beinen kann per Knopfdruck (`💨 Ausweich-Dash`) für 1.2s voller Schutz vor feindlichen Angriffen aktiviert werden.
  - Spezialeffekte: *Lebensraub*, *Rüstungsdurchdringung*, *Rampage-Schaden*, *Schadensreflexion*, *Ausweichen*, *Letztes Gefecht*.

- **💾 Speicherstand**:
  - Persistente Speicherung via `localStorage` (`roboArenaSave_v1`).

- **🌐 Online-Kampf (Vorschau über `?online=1`)**:
  - Verbindet zwei Spieler per Raumcode über WebRTC (Trystero). Drücken beide „Bereit“, kämpfen die eigenen Bots voll repariert in der Arena. Kein Schaden, keine Credits, kein Fortschritt.
  - Bei Verbindungsabbruch 15 s Wartezeit, dann Ende ohne Wertung. Im Hintergrund oder bei gesperrtem Handy pausiert der Kampf höchstens 60 s am Stück (180 s je Kampf).
  - Datenschutz-/Netzwerk-Hinweis: Beim Öffnen einer Online-Verbindung kontaktiert der Browser öffentliche BitTorrent-Tracker (Signaling) sowie den TURN-Dienst (`starshooter-api.starshooter.workers.dev/api/turn`, bei Fehler Fallback auf STUN). Ohne aktiven Online-Raum finden diese Verbindungen nicht statt.

---

## 📂 Projekt- & Modulstruktur

```
battlebots-slots/
├── index.html                 # Haupteinstiegspunkt (GitHub Pages kompatibel)
├── css/
│   └── style.css              # Cyberpunk-HUD, Theme, Animationen & Silhouette
├── js/
│   ├── config/                # Konstanten, Rarity-Config & SVG-Icons
│   ├── data/                  # Item-Datenbank (ALL_PARTS) & Set-Boni
│   ├── services/              # Pure Services (battleEngine, market, workshop, storage)
│   ├── state/                 # Zentraler GameState
│   ├── ui/                    # Renderer (Market, Workshop, Arena, Toasts)
│   └── main.js                # App Orchestrierung & Event Listeners
├── tests/                     # 50+ Vitest Unit-Tests
├── e2e/                       # 10+ Playwright End-to-End Browser-Tests
├── .agents/                   # Agenten-Konfiguration & Richtlinien
│   ├── AGENTS.md
│   └── rules/
│       └── battlebots-guidelines.md
├── package.json
└── README.md
```

---

## 🚀 Schnellstart & Entwicklung

### Lokaler Server
```bash
# Entwicklungsserver starten
npm run dev
```
Öffne anschließend `http://localhost:3000` (oder die angezeigte Port-Adresse).

---

## 🧪 Tests ausführen

Das Projekt verfügt über eine vollständige Testabdeckung mit **Vitest** (Unit Tests) und **Playwright** (End-to-End Tests):

```bash
# Alle Unit-Tests ausführen (Vitest)
npm test

# E2E Browser-Tests im Headless-Modus ausführen (Playwright)
npm run test:e2e

# Alle Tests auf einmal ausführen
npm run test:all
```

---

## 🌐 GitHub Deployment & Remote Setup

Um dieses Repository auf GitHub zu veröffentlichen:

1. Erstelle ein neues, leeres Repository namens **`battlebots-slots`** auf GitHub.
2. Führe im Terminal folgende Befehle aus:

```bash
git remote add origin https://github.com/the3ver/battlebots-slots.git
git branch -M main
git push -u origin main
```

### 🌍 Kostenloses Hosting via GitHub Pages
Zuerst den Branch `live` anlegen: `git push origin main:live`. Dann:

1. Navigiere im GitHub-Repository zu **Settings > Pages**.
2. Wähle als Source `Deploy from a branch` und Branch `live` / `root`.
3. Klicke auf **Save**. Nach wenigen Augenblicken ist dein Spiel weltweit unter **[https://the3ver.github.io/battlebots-slots/](https://the3ver.github.io/battlebots-slots/)** spielbar!

Veröffentlicht wird danach nur, was per Pull Request von `main` nach `live` gelangt.


---

## 🛠️ Technologien

- **HTML5 & Vanilla JavaScript (ES Modules)**: Saubere, modulare Architektur ohne Framework-Overhead.
- **TailwindCSS (CDN) & Custom CSS**: Dunkles Cyberpunk-HUD Design mit Orbitron/Rajdhani Typografie und Glassmorphism.
- **Vitest**: Schnelle Unit-Tests für Spielmechanik, Berechnungen und State-Transitionen.
- **Playwright**: Umfassende E2E-Automatisierung für Markt, Werkstatt und Gefechte.
- **LocalStorage API**: Zuverlässiges Speichern von Bot, Inventar und Credits.
