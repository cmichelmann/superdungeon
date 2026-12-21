# superdungeon

Ein kleiner Browser-Prototyp für **Supermarkt Dungeon**: Cozy-Horror meets isometrisches Roguelike.

## Starten

Öffne `index.html` direkt im Browser. Es gibt keinen Build-Schritt und keine externen Abhängigkeiten.

## Steuerung

- **WASD / Pfeiltasten:** bewegen
- **Maus:** zielen
- **Linksklick:** Konservendose werfen
- **E:** Kasse beziehungsweise Interaktion
- **Esc:** Pause

## MVP-Umfang

- prozeduraler Supermarkt mit lösbarem Grundriss
- Einkaufsliste mit drei Produkten
- sechs Produkte mit unterschiedlichen Effekten
- drei Gegnertypen mit klaren Regeln
- Tippspiel am Eingang mit Buff oder Lärm
- Kassen-Sequenz als finale Stress-phase
- Treuepunkte und entdeckte Stats als lokal gespeicherter Meta-Progress

## Tests

```bash
node tests/logic.test.js
```

Der Test prüft 150 prozedurale Läden auf lösbare Wege zu Kasse und Produkten.
