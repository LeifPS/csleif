# Plan

Stand und nächste Schritte für „Kurzschluss“. Der vollständige Auftrag steht wörtlich in [`docs/AUFTRAG.md`](docs/AUFTRAG.md),
Entscheidungen mit Begründung in [`ENTSCHEIDUNGEN.md`](ENTSCHEIDUNGEN.md).

`[x]` heißt: gebaut **und** geprüft. Was hier nicht abgehakt ist, gibt es im Spiel nicht.

## Etappe 0 – Fundament

**Fertig, wenn** dieselbe Eingabefolge mit gleichem Seed zweimal denselben Endzustand ergibt und eine Testszene live ist.

- [x] Projekt: TypeScript strict, Vite, Vitest, getrennte Prüfungen für `shared`, `client`, `server`, `tests`
- [x] Eigene deterministische Mathematik und Zufallsgenerator mit Seed
- [x] Kollision: konvexe Blöcke im BVH, Kasten- und Strahltests
- [x] Bewegung mit Stufen, Rampen, Leitern, Ducken, Springen
- [x] Simulationsklasse mit Lag-Ausgleich, Treffer- und Schadensauflösung, Prüfsumme
- [x] Binärprotokoll und `Raum`: Client und Simulation sprechen nur über Nachrichten
- [x] Client: Web Worker, Vorhersage, Interpolation, Eingabe, Testszene
- [x] Kartenlicht je Lampe vorberechnet (`npm run karten`), Oberflächen beim Laden gemalt
- [x] Server: Cloudflare Worker und Durable Object, lokal mit `wrangler dev` und zehn künstlichen Spielern geprüft
- [x] Tests: Determinismus, Protokoll, Haltung, Ballistik, Handhabung
- [ ] Deploy per Push auf `main`, Testszene live (wartet auf die Verbindung von Repo und Worker im Cloudflare-Dashboard)

## Etappe 1 – Spielgefühl

**Fertig, wenn** Tests Stoppzeiten, Rückstoßmuster und Schaden belegen. Dazu eine Liste zum Anspielen.

- [x] Bewegung feinabgestimmt, Kamera (Ducken, Landen, Stufen geglättet)
- [x] Lux, Ampere, Ohm, Candela: Modelle, Animationen, Rückstoß, Streuung, Nachladen, Zielfernrohr
- [ ] Trefferfeedback (eingebaut, Ton noch von niemandem gehört): Töne für Kopf, Körper, Ausschalten; Funken; Einschläge; dezenter Kamerastoß
- [x] Schießstand: bewegliche Ziele, Rückstoßwand, Durchschlagproben, Parcours
- [x] Entwickler-Panel: Bewegung, Rückstoß, Streuung live verstellen und exportieren
- [x] Tests: Stoppzeiten, Rückstoßmuster, Schadenstabelle

## Etappe 2 – Rundenablauf

**Fertig, wenn** 100 Matches nur mit Bots headless ohne Fehler oder Hänger durchlaufen.

- [x] Grundriss-Skizze der Talsperre mit Laufzeiten (`docs/`)
- [x] Rohbau der Talsperre
- [x] Kartentest: Laufzeiten, Erreichbarkeit, Löcher, freie Sicht zwischen den Startbereichen
- [x] Regeln: Kaufphase, Runde, Überlader, Seitenwechsel, Verlängerung
- [x] Wirtschaft: Watt, Siege, Niederlagenserie, Abschüsse, Ausrüstung
- [x] Waffen fallen lassen und aufheben
- [x] Navigationsnetz aus der Geometrie, einfache Bots
- [x] 100 Matches headless

## Etappe 3 – Bots

**Fertig, wenn** höhere Stufen niedrigere klar schlagen und beide Seiten 42–58 % der Runden gewinnen.

- [x] Wahrnehmung: Sicht, Gehör, Meldungen
- [x] Dunkelheit wirkt auf Bots, über dasselbe Stromnetz wie im Bild
- [ ] Nebel und Blitz wirken auf Bots (mit den Kapseln in Etappe 4)
- [x] Zielen: Reaktionszeit, Nachziehen, Überschießen, Rückstoßkontrolle
- [x] Vier Stufen mit unterschiedlichem Verhalten
- [x] Teamspiel: Taktiken, Rollen (Träger, Vorhut, Vorfühler, Anker, Springer), Ecken, Rotation, Überlader decken, Sparen, Kaufen, Waffen für Mitspieler
- [ ] Kapseln sinnvoll werfen (mit Etappe 4)
- [x] Funkrad mit Antworten der Bots, dazu melden Bots gesichtete Gegner
- [x] Auswertung: Höhere Stufe gewinnt je 12 von 12 Matches. Nullphase bei gleicher Stufe: 54, 54, 52, 45 % der Runden (Stufen 0 bis 3, je 20 bis 72 Matches). Nach Etappe 4 neu messen

## Etappe 4 – Arsenal

**Fertig, wenn** eine Auswertung aus Bot-Matches zeigt, dass keine Waffe nutzlos oder Pflicht ist.

- [x] Bel, Joule, Baud, Pascal, Bar, Gray, Kelvin, Newton, Isolierzange: Werte, Modelle, Klänge
- [ ] Kapseln: Nebel, Blitz, Splitter, Lichtbogen, Störer
- [ ] Auswertung

## Etappe 5 – Talsperre fertig

**Fertig, wenn** Screenshots von mindestens 12 festen Kamerapunkten geprüft sind und die Benchmark-Fahrt läuft.

- [x] Licht: Flackern, Dunkelwelle, Hochfahren
- [ ] Gestaltung und Texturen der Bereiche
- [x] Figuren, Waffenmodelle, Animationen
- [ ] Figuren mit weniger Dreiecken in der Ferne
- [x] FPS- und Frametime-Anzeige
- [ ] Benchmark-Kamerafahrt
- [ ] 12 Kamerapunkte geprüft

## Etappe 6 – Ton und Oberfläche

- [ ] Räumlicher Ton, Schritte je Untergrund, Dämpfung durch Wände, Stockwerk hörbar
- [ ] Waffenklänge nah und fern, eigene Musik, Ansagen, getrennte Regler
- [x] HUD mit Minikarte, Kaufmenü, Punktetafel, Rundenende, Zuschauen, Match-Auswertung
- [ ] Einstellungen, Fadenkreuz-Editor, Tastenbelegung, Grafikstufen, Farbenblind-Modi
- [ ] Einstieg (etwa 5 Minuten), Freies Gefecht

## Etappe 7 – Online

**Fertig, wenn** zwei automatisierte Browser ein ganzes Match gegeneinander spielen, auch bei 80 ms Ping und mit einem Abbruch mittendrin.

- [ ] Lobby mit Code und Einladungslink, Bots füllen auf, Wiedereinstieg, Chat mit Stummschalten
- [ ] Sichtbarkeitsfilter, Lag-Ausgleich, Vorhersage unter 40, 80, 150 ms, Schwankung, 2 % verzögert
- [ ] Zwei-Browser-Test

## Etappe 8 – Tramdepot und Gewächshaus

- [ ] Tramdepot: Skizze, Rohbau, Bot-Test, Gestaltung, Tram
- [ ] Gewächshaus: Skizze, Rohbau, Bot-Test, Gestaltung, Glas und Scherben
- [ ] Gleiche Prüfungen wie bei der Talsperre

## Etappe 9 – Feinschliff und Hub

- [ ] Balancing, Leistung, Fehlerliste leeren
- [ ] Vorgaben im Repo `LeifPS/Leif-Game-Hub` umsetzen
- [ ] Icon als SVG, Hub-Eintrag als Alpha mit Beschreibung, Tags und Screenshots

## Bekannte Fehler

- Joule, Bar und Kelvin gewinnen in Bot-Matches selten. Wer sie kauft, ist oft arm, aber auch die Werte müssen in Etappe 4 auf den Prüfstand.
- Oberflächen (`client/src/bild/kartenbild.ts`): Muster wiederholen sich versetzt, Gitter zerfallen in der Ferne,
  an Kanten von Teilflächen springt am Boden die Helligkeit, im Schießstand sind schmale Streifen falsch hell.
- Der Nahkampf meldet Luft und Wand gleich, deshalb klingt beides gleich.

## Noch nie geprüft

- Bildrate auf echter Hardware. Im Testbrowser rechnet die CPU das Bild, das sagt nichts.
- Klang und Musik. Berechnet und eingebaut, aber von niemandem gehört.
- Die Live-Seite. Der Server läuft lokal, bei Cloudflare noch nicht.
