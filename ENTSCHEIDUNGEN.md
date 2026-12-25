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
16. **Die Kapsel- und Überlader-Bedienung kommt erst mit ihren Etappen.** Bis dahin gibt es dafür keine halbfertigen Tasten.

## Netz

17. **Offline und online läuft derselbe `Raum`.** Er kennt nur Nachrichten und läuft im Web Worker, im Durable Object und in den Tests.
18. **Der Client gibt an, für welchen Takt eine Eingabe gedacht ist, und regelt seinen Vorlauf nach.** So reicht ein kleiner Puffer, und verspätete Klicks gehen nicht verloren.
19. **Zustände werden als Unterschied zum zuletzt gesendeten Zustand übertragen.** WebSockets liefern in Reihenfolge, deshalb braucht es keine Bestätigungen.
