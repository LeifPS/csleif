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
- [ ] Server: Cloudflare Worker und Durable Object
- [x] Tests: Determinismus, Protokoll, Haltung, Ballistik, Handhabung
- [ ] Deploy per Push auf `main`, Testszene live

## Etappe 1 – Spielgefühl

**Fertig, wenn** Tests Stoppzeiten, Rückstoßmuster und Schaden belegen. Dazu eine Liste zum Anspielen.

- [ ] Bewegung feinabgestimmt, Kamera (Ducken, Landen, Stufen geglättet)
- [ ] Lux, Ampere, Ohm, Candela: Modelle, Animationen, Rückstoß, Streuung, Nachladen, Zielfernrohr
- [ ] Trefferfeedback: Töne für Kopf, Körper, Ausschalten; Funken; Einschläge; dezenter Kamerastoß
- [ ] Schießstand: bewegliche Ziele, Rückstoßwand, Durchschlagproben, Parcours
- [ ] Entwickler-Panel: Bewegung, Rückstoß, Streuung live verstellen und exportieren
- [x] Tests: Stoppzeiten, Rückstoßmuster, Schadenstabelle

## Etappe 2 – Rundenablauf

**Fertig, wenn** 100 Matches nur mit Bots headless ohne Fehler oder Hänger durchlaufen.

- [ ] Grundriss-Skizze der Talsperre mit Laufzeiten (`docs/`)
- [ ] Rohbau der Talsperre
- [ ] Kartentest: Laufzeiten, Erreichbarkeit, Löcher, freie Sicht zwischen den Startbereichen
- [ ] Regeln: Kaufphase, Runde, Überlader, Seitenwechsel, Verlängerung
- [ ] Wirtschaft: Watt, Siege, Niederlagenserie, Abschüsse, Ausrüstung
- [ ] Waffen fallen lassen und aufheben
- [ ] Navigationsnetz aus der Geometrie, einfache Bots
- [ ] 100 Matches headless

## Etappe 3 – Bots

**Fertig, wenn** höhere Stufen niedrigere klar schlagen und beide Seiten 42–58 % der Runden gewinnen.

- [ ] Wahrnehmung: Sicht, Gehör, Meldungen; Nebel, Blitz und Dunkelheit wirken
- [ ] Zielen: Reaktionszeit, Nachziehen, Überschießen, Rückstoßkontrolle
- [ ] Vier Stufen mit unterschiedlichem Verhalten
- [ ] Teamspiel: Taktiken, Rollen, Ecken, Kapseln, Rotation, Überlader decken, Sparen und Kaufen
- [ ] Funkrad-Kommandos
- [ ] Auswertung Stufen gegeneinander und Seitenverteilung

## Etappe 4 – Arsenal

**Fertig, wenn** eine Auswertung aus Bot-Matches zeigt, dass keine Waffe nutzlos oder Pflicht ist.

- [ ] Bel, Joule, Baud, Pascal, Bar, Gray, Kelvin, Newton, Isolierzange
- [ ] Kapseln: Nebel, Blitz, Splitter, Lichtbogen, Störer
- [ ] Auswertung

## Etappe 5 – Talsperre fertig

**Fertig, wenn** Screenshots von mindestens 12 festen Kamerapunkten geprüft sind und die Benchmark-Fahrt läuft.

- [ ] Gestaltung, Texturen, Licht (Flackern, Dunkelwelle, Hochfahren)
- [ ] Figuren, Waffenmodelle, Animationen
- [ ] FPS- und Frametime-Anzeige, Benchmark-Kamerafahrt
- [ ] 12 Kamerapunkte geprüft

## Etappe 6 – Ton und Oberfläche

- [ ] Räumlicher Ton, Schritte je Untergrund, Dämpfung durch Wände, Stockwerk hörbar
- [ ] Waffenklänge nah und fern, eigene Musik, Ansagen, getrennte Regler
- [ ] HUD, Kaufmenü, Punktetafel, Rundenende, Zuschauen, Match-Auswertung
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

Noch keine Liste: Das Spiel ist noch nicht spielbar.
