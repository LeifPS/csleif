# Kurzschluss – Hinweise für Claude

Rundenbasierter 5-gegen-5-Taktik-Shooter im Browser. Auftrag wörtlich in `docs/AUFTRAG.md`, Stand in `PLAN.md`,
Entscheidungen in `ENTSCHEIDUNGEN.md`. Zuerst `PLAN.md` lesen.

## Befehle

```bash
npm run dev        # Client mit Vite, Simulation im Web Worker
npm test           # alle Tests
npm run typen      # TypeScript für shared, client, server, tests
npm run build      # Client nach dist/
npm run karten     # Kartenlicht backen (30 s, mit `-- --schnell` 4 s), nach jeder Änderung an einer Karte
npm run server     # Worker und Durable Object lokal (wrangler dev)
```

`shared/` und `tools/` laufen ohne Bundler direkt in Node ab 22 (`node tools/….ts`).

## Aufbau

- `shared/` – gesamte Spiellogik, kein DOM, kein Three.js
  - `daten/` – alle Werte als JSON, `daten.ts` macht sie typisiert zugänglich
  - `mathe/` – eigene Winkelfunktionen und Zufall; `Math.sin`, `Math.random` usw. sind in `shared/` verboten
  - `welt/` – konvexe Blöcke, BVH, Kasten- und Strahltests
  - `karten/` – Baukasten und Karten
  - `sim/` – Simulation im 60-Hz-Takt; `rechneSpieler` nutzt auch die Vorhersage im Client
  - `netz/` – Binärprotokoll
  - `raum/` – Host für ein Spiel, unabhängig vom Transport (Worker, Durable Object, Test)
- `client/` – Darstellung, Eingabe, Ton, Oberfläche. Spricht nur über Nachrichten mit dem Raum, auch offline
- `server/` – Cloudflare Worker und Durable Object

## Regeln

- Nur mit Nachrichten auf die Simulation zugreifen. Nie `Simulation` im Hauptthread des Clients anlegen.
- Werte gehören in `shared/daten/`, nicht in den Code.
- Simulation deterministisch halten: gleicher Seed, gleiche Eingaben, gleiche Prüfsumme.
- Spielbegriffe deutsch und ohne Umlaute im Code, Oberfläche komplett deutsch mit Umlauten.
- Importe mit Endung `.ts`, nur löschbare TypeScript-Syntax (keine `enum`, keine Parameter-Properties).
- Nichts aus bestehenden Spielen übernehmen. Modelle, Icons, Töne und Musik entstehen im Code. Fremde Texturen nur CC0 und mit Link in `QUELLEN.md`.
- Kein Blut. Gegner müssen auch im Dunkeln lesbar sein. Im HUD bleibt oben links frei.
- Keine Platzhalter, die fertig aussehen. Fehlendes steht in `PLAN.md`.
- Prüfbilder: `/?ansicht=<karte>` zeigt eine Karte ohne Spiel, `window.ansicht.zeige(x, y, z, gier, neigung)` stellt die Kamera, `&webgl` erzwingt WebGL2.
- Sichtbare Änderungen mit Playwright starten, Screenshot ansehen, Konsole prüfen.
- Direkt auf `main` pushen, keine Pull Requests. Commits beginnen mit `Major:`, `Großes Update:`, `Kleines Update:` oder `Patch:` – gemessen daran, wie viel neu für den Spieler ist.
- Ehrlich berichten, was getestet ist und was nicht.
