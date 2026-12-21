# Bobo – Zeitreise-Babysitter

Ein 3D-isometrischer Browser-Prototyp mit Three.js. Passe auf **Bobo** auf, während er durch Steinzeit, altes Rom und die Mondlandung springt.

## Starten

```bash
npm install
npm run dev
```

Für einen Produktions-Build:

```bash
npm run build
```

## Steuerung

- **WASD / Pfeiltasten:** bewegen
- **Space:** Schnuller – Bobo beruhigen und Zeitkraft verzögern
- **F:** Flasche – Hunger stillen
- **C:** Windel wechseln
- **T:** Spielzeugauto als Ablenkung platzieren
- **E:** Schlafplatz aktivieren
- **Esc:** Pause

## Spielidee

Bobo hat Zeitkräfte und springt zufällig durch die Epochen. Du musst seine Bedürfnisse im Blick behalten, ihn beruhigen und ihn zu einem leuchtenden Schlafplatz bringen. Jede Epoche verändert eine zentrale Regel:

- **Steinzeit:** Lärm lockt Raubtiere an.
- **Altes Rom:** Bobo wird für einen Gott gehalten; der Kult will ihn behalten.
- **Mondlandung:** Jedes Schreien ist im gesamten Deck zu hören.

Gesicherte Erinnerungsfotos bleiben via `localStorage` erhalten und schalten kleine Upgrades frei.

## Technik

- Three.js mit orthografischer isometrischer Kamera
- PBR-Materialien, dynamische Schatten, Environment Mapping
- Bloom-Postprocessing und Particle-Effekte
- Prozedurale Epochen-Umgebungen
- Vite für Development und Build

## Tests

```bash
npm test
npm run build
```
