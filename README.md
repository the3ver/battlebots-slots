# 🤖 Battlebots mit Slots (`battlebots-slots`)

> Ein strategisches Mech-Baukasten- und Arena-Battler-Browserspiel mit Markt, Werkstatt, dynamischen Roboter-Slots, Teilschaden und persistentem Speichersystem.

---

## 🎮 Gameplay & Features

- **🛒 Markt**:
  - Dynamisch wechselndes Angebot an Roboterteilen (Waffen, Panzerung, Beine, Energiekerne) und Werkzeugen.
  - Wahrscheinlichkeitsbasierte Seltenheitsstufen (*Gewöhnlich*, *Selten*, *Super Selten*, *Episch*, *Legendär*).
- **🔧 Werkstatt**:
  - Interaktive Roboter-Silhouette mit **5 Ausrüstungs-Slots**:
    - **Rumpf**: Hauptpanzerung und Lebenspunktebasis
    - **Linker Arm**: Waffe oder Defensivmodul
    - **Rechter Arm**: Waffe oder Defensivmodul
    - **Beine / Antrieb**: Mobilität und Spezialfähigkeiten
    - **Energie / Kern**: Maximale Energie & Energieregeneration pro Sekunde
  - Ausrüsten, Ablegen, Verkaufen und Reparieren von beschädigten Teilen.
  - Werkzeuge gewähren passive Boni (z. B. 10–25% Reparatur-Rabatt).
  - Set-Boni (z. B. *Waffen des Blutsaugers*).
- **⚔️ Arena (Kampf)**:
  - Automatisches Gegnergemenge skaliert an die Stärke des eigenen Roboters.
  - Dynamische Energie- und Cooldown-Balken pro Waffe.
  - Teilschaden an spezifischen Roboter-Komponenten mit Zerstörungs-Overlays.
  - Spezialeffekte: *Lebensraub*, *Rüstungsdurchdringung*, *Rampage-Schaden*, *Schadensreflexion*, *Ausweichen*, *Letztes Gefecht*.
  - Belohnungssystem mit Basis-Credits und Effizienzbonus für intakte Rüstung.
- **💾 Speicherstand**:
  - Persistente Speicherung via `localStorage`.

---

## 🚀 Schnellstart (Lokal ausführen)

Es werden keine schweren Build-Tools benötigt! Das Spiel läuft direkt im Browser.

### Option 1: Direkt im Browser
Einfach die Datei `index.html` per Doppelklick in einem modernen Browser (Chrome, Firefox, Edge, Safari) öffnen.

### Option 2: Lokaler Webserver
```bash
# Mit Node / npx
npx serve .

# Oder mit Python 3
python -m http.server 8080
```
Anschließend im Browser `http://localhost:8080` (oder angezeigte URL) öffnen.

---

## 🌐 GitHub Deployment & Remote Setup

Um dieses Repository auf GitHub zu veröffentlichen:

1. Erstelle ein neues, leeres Repository namens **`battlebots-slots`** auf GitHub (ohne README/License).
2. Führe im Terminal folgende Befehle aus:

```bash
git remote add origin https://github.com/<DEIN-BENUTZERNAME>/battlebots-slots.git
git branch -M main
git push -u origin main
```

### 🌍 Kostenloses Hosting via GitHub Pages
1. Navigiere im GitHub-Repository zu **Settings > Pages**.
2. Wähle als Source `Deploy from a branch` und Branch `main` / `root`.
3. Klicke auf **Save**. Nach wenigen Augenblicken ist dein Spiel weltweit unter `https://<DEIN-BENUTZERNAME>.github.io/battlebots-slots/` spielbar!

---

## 🛠️ Technologien

- **HTML5 & Vanilla JavaScript**: Saubere, framework-unabhängige Spiel-Engine.
- **TailwindCSS (CDN)**: Modernes UI-Styling im Dark-Mode.
- **Google Fonts**: `Roboto Mono` für authentischen Terminal-/Mech-Look.
- **LocalStorage API**: Zuverlässiges Speichern von Bot, Inventar und Credits.

---

## 📜 Lizenz
MIT License © 2026 Frank
