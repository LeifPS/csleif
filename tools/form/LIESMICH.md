# Formen

Kleiner Baukasten für Modelle in Node. Maße in Metern, der Lauf einer Waffe zeigt nach `-z`, oben ist `+y`.

- `form.ts` – `Form` sammelt Dreiecke mit Stoff und Farbe, `fertig()` liefert das Netz mit geglätteten Normalen
- `prisma.ts`, `dreh.ts`, `rohr.ts`, `koerper.ts`, `huelle.ts`, `pfad.ts` – Grundkörper aus Umrissen, Drehprofilen und Wegen
- `umriss.ts` – Umrisse säubern, mit Löchern zerlegen
- `raster.ts` – umgekehrt: Umrisse aus gerasterten Flächen, für Waffensymbole und Kartenpläne
- `verdeckung.ts` – Schatten in Ecken vorberechnen
- `paket.ts` – binäres Format, das `client/src/bild/netzpaket.ts` liest

Ablauf nach einer Änderung an einem Modell: `npm run modelle`, bei Waffen danach `npm run symbole`.
