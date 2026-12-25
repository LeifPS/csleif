# Quellen

Alles, was nicht in diesem Repo entstanden ist.

## Bibliotheken

| Name | Zweck | Lizenz |
|---|---|---|
| [three.js](https://github.com/mrdoob/three.js) | Darstellung (WebGPU, WebGL2) | MIT |
| [Preact](https://github.com/preactjs/preact) mit [Signals](https://github.com/preactjs/signals) | Oberfläche | MIT |
| [Barlow und Barlow Condensed](https://github.com/jpt/barlow) über Fontsource | Schrift | SIL Open Font License 1.1 |

Zum Entwickeln: Vite, Vitest, TypeScript, Wrangler. Sie landen nicht im Spiel.

## Mathematik

Die Winkelfunktionen in `shared/mathe/mathe.ts` benutzen die Polynomkoeffizienten aus
[fdlibm](https://www.netlib.org/fdlibm/) (Sun Microsystems, frei verwendbar mit Hinweis).

## Texturen

Keine fremden Texturen. Alle Oberflächen werden im Code gemalt (`client/src/bild/stoffe/`).
