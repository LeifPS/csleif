# Entscheidungen

Je Punkt eine Entscheidung und ein Satz, warum.

## Projekt

1. **Spielbegriffe im Code auf Deutsch, ohne Umlaute.** Auftrag, Oberfläche und Datendateien sind deutsch, so heißt eine Sache überall gleich.
2. **Importe mit `.ts` und nur löschbare TypeScript-Syntax.** Node führt `shared/` und `tools/` dann ohne Bundler aus, was Tests und Auswertungen schnell macht.
3. **Preact mit Signals für die Oberfläche, ohne `@preact/preset-vite`.** Preact ist klein genug für ein Spiel; das Preset brachte sechs Meldungen in `npm audit`, und JSX geht auch über die `tsconfig`.
4. **Der Auftrag liegt wörtlich in `docs/AUFTRAG.md`.** Eine neue Sitzung braucht den vollen Wortlaut, nicht nur meine Zusammenfassung.
5. **Der Worker heißt `csleif` wie das Repo.** Cloudflare verlangt bei verbundenen Repos, dass beide Namen übereinstimmen.

## Simulation

6. **Eigene Winkelfunktionen statt `Math.sin` und Co.** Browser dürfen dort in den letzten Stellen abweichen, damit wäre die Vorhersage nicht exakt.
7. **Spielerzustand wird nach jedem Takt auf 32-Bit-Zahlen gerundet.** Der übertragene Zustand ist damit genau der gerechnete, und der Client muss nicht wegen Rundung korrigieren.
8. **Karten bestehen aus konvexen Blöcken in einem BVH.** Das ist schnell, überall gleich und erlaubt schräge Wände, Rampen und Materialstärken für Durchschläge.
9. **Spieler sind für die Bewegung achsenparallele Kästen, für Treffer Kapseln an einem Skelett.** Kästen gleiten sauber an Wänden, Kapseln treffen das, was man sieht.
10. **Treppen haben sichtbare Stufen und eine unsichtbare Schräge zum Laufen.** So ruckelt weder Kamera noch Zielen.
11. **Mitspieler schieben sich sanft weg, statt sich zu blockieren.** Niemand soll in einer Tür an einem Bot hängen bleiben.
12. **Ein Schuss fällt zu dem Zeitpunkt, an dem geklickt wurde, nicht erst zum Takt.** Der Klick trägt seinen Anteil im Takt und die genaue Blickrichtung, sonst schießt man bei schnellen Drehungen daneben.
13. **Rückstoß ist eine Position auf einem festen Muster je Waffe.** Die Kugeln folgen dem Muster, die Kamera zeigt nur einen Teil davon, und beim Loslassen läuft die Position zurück.
14. **Die Streuung ist für den Client vorhersagbar.** Der Einschlag erscheint sofort an der echten Stelle; ein Betrugsprogramm könnte die sehr kleine Streuung ausgleichen, das nehme ich in Kauf.
15. **Eine Körperhaltung steuert Trefferzonen und Figur.** Was man sieht, ist damit auch das, was man trifft.
16. **Kapseln sind erst ab Etappe 4 käuflich.** Bis dahin gibt es dafür keine halbfertigen Tasten.

## Netz

17. **Offline und online läuft derselbe `Raum`.** Er kennt nur Nachrichten und läuft im Web Worker, im Durable Object und in den Tests.
18. **Der Client gibt an, für welchen Takt eine Eingabe gedacht ist, und regelt seinen Vorlauf nach.** So reicht ein kleiner Puffer, und verspätete Klicks gehen nicht verloren.
19. **Zustände werden als Unterschied zum zuletzt gesendeten Zustand übertragen.** WebSockets liefern in Reihenfolge, deshalb braucht es keine Bestätigungen.
20. **Andere Spieler stehen mit 20 Byte vollständig in jedem Schnappschuss, der Stand von Modus und Welt nur bei Änderung.** Das hält die Nachrichten klein und einfach.
21. **Eigener Knall, Mündungsfeuer und Einschlag erscheinen im Moment des Klicks.** Der Takt kommt bis zu 17 ms später, und das würde man spüren.
22. **Offene Räume benutzen die Hibernation-API, die Uhr läuft nur während eines Spiels.** Sonst wäre das Tageskontingent im Free-Plan schnell verbraucht.
23. **Im Block zählt für Durchschüsse der Kern, für Schritte die Oberseite.** Eine Betondecke mit Gitterrost klingt nach Gitter, hält aber Kugeln auf.

## Darstellung

24. **Das Licht jeder Karte ist vorberechnet, und zwar je Lampe.** So kann jede Lampe flackern, ausfallen und hochfahren, ohne dass im Spiel Schatten gerechnet werden.
25. **Die fertigen Kartenpakete liegen im Repo.** Das Backen dauert eine halbe Minute, und ein Test meldet, wenn Karte und Paket nicht mehr zusammenpassen.
26. **Oberflächen werden beim Laden in Web Workern gemalt.** Das spart Downloads, bleibt überall scharf und braucht keine fremden Texturen.
27. **Modelle entstehen in Node und kommen als fertiges Paket ins Spiel.** Verdeckung und Kanten lassen sich so gründlich vorberechnen.
28. **Kurze Blitze und Mündungsfeuer sind zwei zusätzliche Lichter ohne Schatten.** Mehr sieht man nicht, und es kostet fast nichts.

## Oberfläche und Eingabe

29. **Schrift: Barlow und Barlow Condensed.** Sie erinnert an Straßenschilder und bleibt in kleinen Größen gut lesbar.
30. **Empfindlichkeit zählt in 0,022° je Zählschritt der Maus.** Das ist in vielen Shootern üblich, man kann seinen gewohnten Wert übernehmen.
31. **Das Sichtfeld gilt waagerecht bei 16:9, breitere Bildschirme sehen seitlich mehr.** Ziele sind damit überall gleich groß.
32. **Mausbewegungen werden einzeln aus den gebündelten Ereignissen gezählt.** Manche Browser melden sonst nur die letzte von vielen Messungen.
33. **Ansagen sind kurze Tonfolgen mit Text, keine Sprache.** Eine künstliche Stimme aus dem Browser klänge auf jedem Rechner anders.

## Match und Regeln

34. **Verlängerung läuft in Blöcken zu vier Runden, je zwei pro Seite.** Vorzeitig endet sie nur, wenn der Vorsprung im Block nicht mehr einzuholen ist, damit beide Seiten gleich oft angreifen.
35. **In jeder Hälfte der Verlängerung starten alle mit 8 000 W.** Sonst entscheidet das Geld aus der regulären Zeit die Verlängerung.
36. **Die Netzwacht erfährt, an welchem Knoten der Überlader läuft.** Man hört und sieht es ohnehin, und Suchen macht keinen Spaß.
37. **Hochgehen verletzt im Umkreis auch Überlebende.** Wer am Knoten stehen bleibt, riskiert seine Ausrüstung.
38. **Für Mitspieler gekaufte Waffen gehen direkt an sie.** Zuwerfen in der Kaufphase kostet Zeit und geht schief.
39. **Bots kaufen mit derselben Funktion wie Menschen.** So können sie nichts, was Spieler nicht können.
40. **Wer auf eine Schräge fällt, wird dadurch nicht schneller.** Sonst entstünden ungewollte Tricks für mehr Tempo.
41. **An der Leiter steigt man oben nach vorn auf die Kante und rutscht beim Klettern zur Mitte.** So bleibt niemand am Geländer hängen.

## Bots

42. **Das Navigationsnetz entsteht durch echte Kastenfahrten vom Startpunkt aus.** Es enthält damit nur, was eine Figur wirklich schafft.
43. **Die Stufen heißen Leerlauf, Nennlast, Volllast und Überlast.** Das passt zur Welt und ordnet sich von selbst.
44. **Bots, die einen Winkel halten, erkennen dort schneller, im vollen Lauf langsamer.** Das ist menschlich und belohnt vorsichtiges Vorgehen.
45. **Zum Warten taugt nur eine Stelle mit festem Boden rundum.** Vorher standen Bots auf Geländern und in Leiteröffnungen.

Nachgetragen, deshalb außer der Reihe nummeriert:

57. **Angriffe folgen fünf Plänen: Sturm, Zange, Vorfühlen, Finte und jeder für sich.** Niedrige Stufen sprechen sich selten ab, hohe fast immer. Das unterscheidet sie stärker als die Treffsicherheit.
58. **Abgestimmte Verteidiger halten oft zwei Springer zwischen den Knoten.** Geschlossene fünf gegen getrennte zwei und drei gewinnen sonst fast immer.
59. **Zurückerobert wird ab vier Leuten von zwei Seiten zugleich.** Einzeln eintreffende Verteidiger verlieren jeden Kampf.
60. **Bots ziehen sich bei Überzahl nicht zurück.** Ausprobiert und gemessen: Es hat der Netzwacht geschadet.
61. **Feuerstöße der Bots enden, wenn der Lauf zu weit gestiegen ist, nicht nach fester Schusszahl.** So nutzen sie ruhige Waffen wie die Ohm richtig.
62. **Gesammelt wird außer Sicht des Knotens und aller guten Stellungen.** Vorher standen Angreifer beim Warten im Schussfeld.
63. **In der Turbinenhalle stehen vier brusthohe Leitwände.** Ohne sie hatte die Verteidigung an Knoten A keine brauchbare Deckung.
64. **Welche Lampe wohin leuchtet, wissen Bots je Fläche im Voraus, wie hell sie brennt, erst im Moment.** Sie sehen damit dasselbe Licht wie die Spieler und kosten kaum Rechenzeit.
65. **„Mitkommen“ gilt für höchstens drei Bots in der Nähe, „Halten“ zuerst für die Begleiter.** Der Rest der Karte bleibt so besetzt.
66. **„Knoten A“ oder „Knoten B“ lässt als Verteidiger einen Bot am anderen Knoten.** Sonst wäre der Rücken ganz offen.
67. **Kurz vor dem Hochgehen zählt nur noch das Entladen, auch gegen ein Kommando.** Sonst verlöre man Runden, weil der Bot neben einem stehen bleibt.
68. **Ausgeschaltete können nicht funken.** Sie sehen beim Zuschauen mehr, als das Team wissen darf.
69. **Bots melden gesichtete Gegner mit dem Namen des Bereichs, aber nicht auf der Minikarte.** Man muss die Karte kennen und selbst schauen.

## Licht, Bild und Anzeige im Match

46. **Alle Lampen zusammen flackern höchstens 2,8-mal je Sekunde, dazu gibt es „Flackern abschwächen“.** Schnellere Lichtwechsel über das ganze Bild können Anfälle auslösen.
47. **Der Zustand der Lampen kommt vom Match, nicht vom Client.** Dunkelheit entscheidet mit und muss für alle gleich sein.
48. **Notlicht hängt nicht am Netz.** Auch nach dem Ausfall bleibt die Karte lesbar.
49. **Zusammensacken rechnet jeder Client für sich.** Es ist nur Ansicht und muss nicht übertragen werden.
50. **Alle beweglichen Modelle teilen ein Material.** Das spart Zeichenaufrufe und Ladezeit.
51. **Waffensymbole und Minikarte entstehen aus den echten Modellen und Karten.** Sie passen damit immer zum Spiel.
52. **Die Minikarte zeigt nur das eigene Team.** Gegner markiert sie nicht, das würde Hören und Schauen entwerten.
53. **Zugeschaut wird über die Schulter, nicht durch die Augen.** Das Bild bleibt ruhig, und man sieht die Haltung der Figur.
54. **Im Geldverlauf stehen „Dein Team“ und „Gegner“ statt der Teamfarben.** Die Farben wechseln zur Halbzeit und wären dort falsch.
55. **Offline hält das Pausenmenü die Zeit an.** Gegen Bots wartet niemand auf dich.
56. **`?pruefen` legt das laufende Spiel für automatische Prüfungen offen und erlaubt offline kürzere Phasen.** Online hat es keine Wirkung, dort entscheidet der Server.
70. **Das Funkrad öffnet, solange die Taste gedrückt ist, und wählt mit der Maus oder den Ziffern 1 bis 5.** Beim Loslassen in der Mitte wird nichts gesendet.
71. **Die Empfindlichkeit im Zielfernrohr folgt dem Bildmaßstab.** Eine Handbewegung wandert in jeder Zoomstufe gleich weit über den Bildschirm.
