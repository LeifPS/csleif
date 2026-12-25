# Auftrag: „Kurzschluss“ – ein vollständiger Taktik-Shooter im Browser

> Der ursprüngliche Auftrag, wörtlich. Er ist die maßgebliche Spezifikation; `PLAN.md` leitet daraus die Aufgaben ab.

Baue in diesem Repo einen kompletten, rundenbasierten 5-gegen-5-Taktik-Shooter in der Ego-Perspektive. Das Genre ist das von Counter-Strike: kein Respawn in der Runde, Kaufphase mit Geld, zwei Zielorte, präzises Schießen, Granaten, Information über Geräusche. Das Spiel selbst ist ein Original mit eigener Welt.

Der Maßstab ist das Spielgefühl. Lieber eine Karte und sechs Waffen, die sich hervorragend anfühlen, als alles halbfertig.

## Arbeitsweise

- Arbeite die Etappen unten der Reihe nach selbstständig durch. Frage nur, wenn du ohne mich nicht weiterkommst (Zugangsdaten, fehlendes Remote). Alles andere entscheidest du und notierst es mit einem Satz Begründung in `ENTSCHEIDUNGEN.md`.
- Lege zuerst `PLAN.md` an (Etappen, Aufgaben zum Abhaken, Abnahmekriterien) und eine kurze `CLAUDE.md` (Befehle, Architektur, Regeln aus diesem Auftrag). Halte beide aktuell, damit eine neue Sitzung nahtlos weitermachen kann.
- Pushe direkt auf `main`, keine Pull Requests. Nach jeder Etappe: Tests grün, Push, kurzer Bericht auf Deutsch.
- Jede Commit-Nachricht beginnt mit `Major:`, `Großes Update:`, `Kleines Update:` oder `Patch:`. Entscheidend ist, wie viel neu für den Spieler ist, nicht der Aufwand. Was Spieler kaum merken, ist `Patch:`.
- Berichte ehrlich, was du getestet hast und was nicht. „Kompiliert“ ist kein Test. Ob sich etwas gut anfühlt, kannst du nicht messen: Sag mir dann, was ich selbst ausprobieren soll, und arbeite weiter.
- Keine Platzhalter, die wie fertige Funktionen aussehen. Was fehlt, steht in `PLAN.md`.

## Eigenständigkeit

Übernimm nichts aus bestehenden Spielen: keine Namen, Logos, Karten oder Kartengrundrisse, Waffenmodelle, Figuren, Sounds, Musik, Texte oder HUD-Layouts. Auch nichts, was erkennbar nachgebaut und nur umbenannt ist. Modelle, Icons, Sounds und Musik erzeugst du selbst im Code. Für Oberflächentexturen sind CC0-Quellen erlaubt, jede mit Link in `QUELLEN.md`.

## Die Welt

Eine Stadt in naher Zukunft, nachts, abhängig von einem überlasteten Stromnetz.

- **Nullphase** (Angreifer) will an einem von zwei Knotenpunkten den **Überlader** anschließen.
- **Netzwacht** (Verteidiger) verhindert das oder entlädt ihn rechtzeitig.
- **Licht ist das Markenzeichen.** Läuft der Überlader, flackern die Lampen der Karte immer schneller: Das ist der sichtbare Countdown. Geht er hoch, fällt das Licht in einer Welle über die ganze Karte aus. Wird er entladen, fährt es hell hoch.
- **Stil:** klare, leicht stilisierte Formen, dunkle Blau- und Betontöne, warmes Natriumlicht, Nullphase in Magenta, Netzwacht in Türkis. Kein Fotorealismus und kein beliebiger Low-Poly-Look.
- **Kein Blut.** Alle tragen Schutzanzüge. Treffer sprühen Funken, bei 0 LP schaltet der Anzug ab und die Figur sackt zusammen.
- **Fairness vor Stimmung:** Gegner heben sich auch im Dunkeln immer lesbar vom Hintergrund ab.

## Technik

- TypeScript (strict), Vite, Three.js mit `WebGPURenderer` und WebGL2-Rückfall. Nichts Spielentscheidendes darf Compute-Shader voraussetzen. Prüfe APIs in der aktuellen Doku, statt sie aus dem Kopf zu schreiben.
- Drei Teile: `shared/` (gesamte Spiellogik, ohne DOM und ohne Three.js), `client/`, `server/`.
- `shared/` läuft mit festem 60-Hz-Takt und eigenem Zufallsgenerator mit Seed. Dieselbe Simulation läuft offline im Web Worker, online auf dem Server und in den Tests.
- **Ab Etappe 0 spricht der Client nur über Nachrichten mit der Simulation, auch offline.** Sonst wird der Online-Modus später ein Neubau.
- Alle Werte (Waffen, Geld, Bewegung, Zeiten, Bots) liegen in Datendateien, nicht verstreut im Code.
- Online: Cloudflare Worker, pro Match ein SQLite-basiertes Durable Object, WebSockets mit kompakten Binärnachrichten. Deploy per Push auf `main`. Es muss im Free-Plan laufen.
- Zielgerät: PC mit Maus und Tastatur, Referenz Ryzen 7 5700G + RTX 5060 Ti. Ziel sind stabile 144 FPS bei 3440×1440 auf „Hoch“. 16:9 und 21:9 sauber unterstützen. Auf Handy und Tablet erscheint nur ein freundlicher Hinweis.

Bekannte Stolperfallen:

- Pointer Lock mit `unadjustedMovement: true` anfordern (Rohdaten ohne Mausbeschleunigung), mit Rückfall.
- Strg+W schließt den Tab. Ducken liegt deshalb standardmäßig auf C. Strg nur anbieten, wenn im Vollbild die Keyboard-Lock-API aktiv ist.
- Mausdrehung sofort pro Frame anwenden, nicht erst im Simulationstakt. Bewegung zwischen den Takten interpolieren.
- In Cloudflare Workers läuft die Uhr während reiner Rechenarbeit nicht weiter. Miss die Rechenzeit pro Takt deshalb lokal in Node.
- FPS aus einem Headless-Browser sagen nichts über echte Hardware. Baue eine FPS- und Frametime-Anzeige samt Benchmark-Kamerafahrt ein, die ich selbst starten kann.

## Regeln

| | |
|---|---|
| Match | Wer zuerst 10 Runden hat, Seitenwechsel nach 9; bei 9:9 Verlängerung mit je 2 Runden pro Seite, bis ein Team 2 vorn liegt |
| Kaufphase / Runde | 15 s / 100 s |
| Überlader | Anschließen 3 s, Countdown 35 s, Entladen 8 s, mit Entladezange 4 s |
| Rundensieg | Gegner ausgeschaltet, Überlader hochgegangen, entladen oder Zeit abgelaufen |

- Ist der Überlader angeschlossen, endet die Runde nur durch Hochgehen oder Entladen, oder wenn alle Verteidiger ausgeschaltet sind.
- **Geld („Watt“):** Start 600, Maximum 12 000, Sieg 3 000, Niederlage 1 600 plus 400 je weiterer Niederlage in Folge bis 3 200. Abschuss je nach Waffe 100–900. Anschließen und Entladen 300 extra.
- Überlebende behalten ihre Ausrüstung, Waffen kann man fallen lassen und aufheben. Zur Halbzeit wird alles zurückgesetzt.
- Weste 500, Weste + Helm 900, Entladezange 400 (nur Netzwacht).

## Bewegung und Schießen

Das ist der wichtigste Teil. Nimm dir hier die meiste Zeit.

- Laufen 5,6 m/s (je nach Waffe langsamer), Schleichen 2,8 m/s und lautlos, Ducken 1,9 m/s. Beschleunigung und Reibung statt sofortiger Endgeschwindigkeit.
- Gegenlenken stoppt spürbar schneller (unter 100 ms bis zur vollen Genauigkeit) als Loslassen (etwa 220 ms).
- Genauigkeit hängt von Tempo, Haltung und Sprung ab. Im Laufen und Springen sind Gewehre unbrauchbar, Maschinenpistolen eingeschränkt brauchbar.
- Der erste Schuss im Stand ist nahezu exakt. Dauerfeuer folgt einem festen, lernbaren Rückstoßmuster je Waffe plus kleiner Streuung und erholt sich nach dem Loslassen.
- Sofort-Treffer per Strahl, Schadensabfall über Distanz, Trefferzonen: Kopf ×4, Oberkörper ×1, Bauch ×1,25, Beine ×0,75. Getroffene werden kurz langsamer.
- Kugeln durchschlagen dünne Materialien (Holz, Blech, Gips) mit Schadensverlust, dicken Beton nicht.
- Trefferfeedback: klarer eigener Ton für Kopf, Körper und Ausschalten, Funken am Trefferpunkt, dezenter Kamerastoß. Nichts darf das Zielen stören.
- Baue ein Entwickler-Panel, in dem ich Bewegung, Rückstoß und Streuung live verstellen und als Datendatei exportieren kann.

## Arsenal

Alle Waffen sind Eigenentwürfe mit eigener Silhouette, benannt nach physikalischen Einheiten. Die Zahlen sind Startwerte zum Balancen. „Rüstung“ ist der Schadensanteil gegen geschützte Zonen.

| Waffe | Rolle | Seite | Schaden | Schuss/min | Magazin | Rüstung | Preis |
|---|---|---|---|---|---|---|---|
| Lux | Startpistole, präzise | Netzwacht | 28 | 350 | 13 | 0,55 | 0 |
| Bel | Startpistole, viel Munition | Nullphase | 24 | 400 | 18 | 0,50 | 0 |
| Joule | schwere Pistole | beide | 58 | 180 | 7 | 0,80 | 700 |
| Baud | schnelle MP für Nähe | beide | 22 | 900 | 30 | 0,55 | 1 200 |
| Pascal | leise MP | beide | 26 | 700 | 25 | 0,60 | 1 500 |
| Bar | Schrotflinte | beide | 8 × 15 | 75 | 6 | 0,60 | 1 300 |
| Gray | Dreiersalven-Gewehr | beide | 30 | 3er-Salve | 24 | 0,68 | 1 900 |
| Ampere | Sturmgewehr, harter Rückstoß | Nullphase | 37 | 580 | 28 | 0,72 | 2 700 |
| Ohm | Sturmgewehr, ruhig | Netzwacht | 31 | 680 | 25 | 0,70 | 2 900 |
| Kelvin | leichtes Präzisionsgewehr | beide | 78 | 48 | 8 | 0,85 | 1 800 |
| Candela | schweres Präzisionsgewehr | beide | 125 | 38 | 5 | 0,90 | 4 600 |
| Newton | Maschinengewehr | beide | 29 | 760 | 90 | 0,70 | 3 800 |

Dazu ein Nahkampfwerkzeug (Isolierzange). Ein Ampere-Kopftreffer schaltet auf kurze und mittlere Distanz auch mit Helm aus, ein Ohm-Kopftreffer mit Helm nicht: Dieser Unterschied ist gewollt.

**Kapseln** (höchstens 4 tragen, davon 2 Blitz), mit Physik, Abprallen und zwei Wurfstärken:

- **Nebel** (300): füllt Räume glaubhaft, stoppt an Wänden und sinkt Treppen hinab. Er muss für alle Spieler und Bots exakt dieselbe Sicht blockieren.
- **Blitz** (200): Blendung nach Winkel, Entfernung und freier Sicht.
- **Splitter** (300): Flächenschaden mit Abfall, Wände schützen.
- **Lichtbogen** (500): setzt eine Fläche 7 s unter Strom und springt auf Metallböden weiter.
- **Störer** (200): schaltet Lampen in 8 m Umkreis 12 s aus.

## Karten

Drei eigene Karten, jede mit einer Idee, die man nur dort findet:

1. **Talsperre:** Staudamm mit offener Krone, Turbinenhalle (Knoten A), Schaltwarte (Knoten B) und Wartungsgängen dazwischen. Viel Höhenunterschied.
2. **Tramdepot:** Wagenhalle (A) und Gleichrichterwerk (B). Durch die Mitte fährt regelmäßig eine angekündigte Tram, die Sicht und Kugeln blockiert.
3. **Gewächshaus:** Botanischer Garten. Glas zerbricht und öffnet Sichtlinien, Scherben machen Schritte lauter.

Vorgehen je Karte: Grundriss als Skizze mit Laufzeiten, dann grauer Rohbau, dann mit Bots testen, erst danach gestalten. Regeln:

- Drei Hauptwege mit Querverbindungen, jeder Knotenpunkt hat mindestens zwei Eingänge.
- Erster möglicher Kontakt nach 10–14 s. Verteidiger erreichen beide Knoten vor den Angreifern. Rotation zwischen den Knoten 9–13 s.
- Keine Stelle, an der man unsichtbar steht oder hängen bleibt. Jeder Bereich hat einen Namen für Minikarte und Ansagen.
- Ein automatischer Test prüft Laufzeiten, Erreichbarkeit, Löcher in der Kollision und freie Sicht zwischen den Startbereichen (darf es nicht geben).

## Bots

Bots müssen allein schon Spaß machen, weil oft keine zehn Leute da sind.

- Navigationsnetz, automatisch aus der Kartengeometrie erzeugt, mit Sprüngen und Leitern.
- **Kein Schummeln:** Bots wissen nur, was sie sehen, hören oder ein Mitspieler meldet. Nebel, Blitz und Dunkelheit wirken auf sie.
- Menschliches Zielen: Reaktionszeit, Nachziehen, Überschießen, Rückstoßkontrolle je nach Stufe. Vier Stufen, die sich in Verhalten unterscheiden, nicht nur in Treffsicherheit.
- Teamspiel: Taktik pro Runde, Rollen, Ecken absichern, Kapseln sinnvoll werfen, rotieren, Überlader decken, gemeinsam sparen oder kaufen.
- Kommandos per Funkrad: „Mitkommen“, „Halten“, „Knoten A“, „Knoten B“, „Brauche Waffe“.

## Online

- Der Server entscheidet alles. Clients schicken nur Eingaben, gebündelt mit höchstens 30 Nachrichten pro Sekunde (das Tageskontingent im Free-Plan ist begrenzt).
- Client-Vorhersage mit Korrektur, Interpolation der Gegner, Lag-Ausgleich beim Treffer (höchstens 200 ms zurück).
- Gegnerpositionen nur senden, wenn der Spieler sie sehen, gleich sehen oder hören könnte. Das verhindert Wallhacks an der Wurzel.
- Lobby mit kurzem Code und Einladungslink, freie Plätze füllen Bots, Wiedereinstieg nach Verbindungsabbruch, Text-Chat mit Stummschalten. Kein Konto nötig, nur ein Name.
- Testen mit künstlichen 40, 80 und 150 ms Ping, Schwankung und 2 % verzögerten Paketen.

## Ton

- Alles über Web Audio mit räumlichem Klang (HRTF). Schritte je nach Untergrund, hinter Wänden gedämpft. Man muss Richtung, Entfernung und Stockwerk hören können.
- Jede Waffe klingt unverwechselbar, nah und fern verschieden.
- Eigene Musik nur im Menü, in der Kaufphase, bei Rundenende und in den letzten 10 s des Countdowns. Sie darf nie Schritte überdecken.
- Getrennte Regler für Gesamt, Effekte, Musik und Ansagen.

## Oberfläche

- Komplett auf Deutsch, hochwertig und eigenständig, alles subtil animiert (120–200 ms, nie im Weg). Reagiert auf „Bewegung reduzieren“.
- HUD: LP, Rüstung, Munition, Geld, Zeit und Punktestand, lebende Spieler, Minikarte, Abschussliste. **Oben links bleibt immer frei**, dort liegt das Logo meines Spiele-Hubs.
- Kaufmenü per Maus und komplett per Zifferntasten, mit „Letzten Kauf wiederholen“ und Waffen für Mitspieler kaufen.
- Punktetafel, Rundenende mit bestem Spieler, Zuschauen nach dem Ausscheiden (nur eigenes Team), Match-Auswertung mit Schaden, Kopftrefferquote und Geldverlauf.
- Einstellungen: Empfindlichkeit (Hüfte und Zielfernrohr getrennt), Sichtfeld, Fadenkreuz-Editor mit Teilen-Code, alle Tasten belegbar, Grafikstufen, Farbenblind-Modi, Ton. Speicherung in `localStorage`.

## Modi

Match gegen Bots, Online-Match, Freies Gefecht mit Respawn, Schießstand (Ziele, Rückstoßwand, Kapselwürfe mit Flugbahn) und ein Einstieg von etwa 5 Minuten, der Bewegung, Schießen, Kaufen und Überlader erklärt.

## Etappen und Abnahme

0. **Fundament:** Projekt, Simulation, Nachrichtenschicht, Tests, Deploy. *Fertig, wenn* dieselbe Eingabefolge mit gleichem Seed zweimal denselben Endzustand ergibt und eine Testszene live ist.
1. **Spielgefühl:** Bewegung, Lux, Ampere, Ohm und Candela, Schießstand, Trefferfeedback, Entwickler-Panel. *Fertig, wenn* Tests Stoppzeiten, Rückstoßmuster und Schaden belegen. Gib mir eine Liste, was ich anspielen soll.
2. **Rundenablauf:** Rohbau der Talsperre, komplette Regeln und Wirtschaft, einfache Bots. *Fertig, wenn* 100 Matches nur mit Bots headless ohne Fehler oder Hänger durchlaufen.
3. **Bots:** alles aus dem Bot-Abschnitt. *Fertig, wenn* höhere Stufen niedrigere klar schlagen und beide Seiten je Karte 42–58 % der Runden gewinnen.
4. **Arsenal:** alle Waffen und Kapseln. *Fertig, wenn* eine Auswertung aus Bot-Matches zeigt, dass keine Waffe nutzlos oder Pflicht ist.
5. **Talsperre fertig:** Gestaltung, Licht, Figuren, Waffenmodelle, Animationen. *Fertig, wenn* Screenshots von mindestens 12 festen Kamerapunkten geprüft sind und die Benchmark-Fahrt läuft.
6. **Ton und Oberfläche:** beide Abschnitte vollständig, dazu Einstieg und Freies Gefecht.
7. **Online:** kompletter Abschnitt. *Fertig, wenn* zwei automatisierte Browser ein ganzes Match gegeneinander spielen, auch bei 80 ms Ping und mit einem Abbruch mittendrin.
8. **Tramdepot und Gewächshaus:** gleiche Qualität, gleiche Prüfungen.
9. **Feinschliff und Hub:** Balancing, Leistung, Fehlerliste leeren. Dann die Vorgaben für neue Spiele im Repo `LeifPS/Leif-Game-Hub` lesen (u. a. `tools/lgh-ton.js`, `tools/lgh-vorlade.js`, `tools/lgh-einbauen.py`), das Spiel danach einbinden, Hub-Eintrag als Alpha mit Beschreibung, Tags und Screenshots vorbereiten. Das Icon baust du als SVG aus Elementen des Spiels, das Banner mache ich.

Prüfe sichtbare Änderungen selbst: Spiel mit Playwright starten, Screenshots machen, ansehen, nachbessern, Konsole auf Fehler prüfen. Beurteile die Bilder streng: Würde das jemand für ein fertiges Spiel halten?
