# Talsperre

Staudamm mit offener Krone. Nullphase kommt von Westen, die Netzwacht von Osten, der Stausee liegt im Norden.

![Grundriss](talsperre.svg)

Der Grundriss entsteht aus dem Navigationsnetz (`npm run plan`). Dunkel ist unten, hell ist oben.
Die Striche zeigen den kürzesten Weg von der Startmitte zu jedem Knoten.

## Idee

Drei Stockwerke übereinander, je 4 m hoch. Kein Weg bleibt auf einer Ebene, und fast überall gibt es ein Darüber oder Darunter.

| Höhe | Bereiche |
|---|---|
| 8 m | Westkrone, Schützenhaus, Kronenplatz, Krone, Ostkrone, Schaltwarte (**B**), Leitstand |
| 4 m | Bauhof, Weststollen, Pumpenraum, Kabelgang, Kabelkeller, Übergang, Galerie, Ostgang, Ostwerk |
| 0 m | Zufahrt, Umspannplatz, Turbinenhalle (**A**), Werkstatt, Ostlager |

Dazwischen liegen Auffahrt, Pumpentreppe und Steigschacht.

## Hauptwege

1. **Oben:** Auffahrt, Westkrone, Schützenhaus, Kronenplatz, Schaltwarte. Lange Sicht, wenig Deckung.
2. **Mitte:** Weststollen, Pumpenraum. Von dort geht es zur Galerie über A oder durch Kabelgang und Kabelkeller unter B.
3. **Unten:** Zufahrt, Umspannplatz, Tor der Turbinenhalle.

Querverbindungen: Pumpentreppe (Mitte und oben), Übergang und Galerieleiter (Mitte und unten), Steigschacht (Galerie und Leitstand).

## Laufzeiten

Gemessen im Navigationsnetz mit 5,6 m/s, jeweils vom günstigsten Startplatz zum nächsten Punkt im Bereich.

| Ziel | Nullphase | Netzwacht |
|---|---|---|
| Knoten A | 16,1 s | 10,9 s |
| Knoten B | 18,5 s | 7,7 s |
| Tor der Turbinenhalle | 14,2 s | 15,0 s |
| Schützenhaus, Ostseite | 12,8 s | 12,5 s |
| Pumpenraum | 10,2 s | 14,4 s |
| Kabelkeller | 16,4 s | 8,7 s |

- Rotation von A nach B 10,9 s, von B nach A 8,6 s. Der Test misst zwischen den Mitten und verlangt dort 9 bis 13 s.
- Erster möglicher Kontakt nach 10,7 s (Umspannplatz gegen Turbinenhalle), an den beiden anderen Wegen nach 11,1 und 11,4 s.

## Was geprüft ist

`tests/karten.test.ts` und `tests/navigation.test.ts` prüfen Laufzeiten, Erreichbarkeit, Löcher in der Kollision,
Leitern, Treppen, Stellen zum Hängenbleiben und die Sicht zwischen den Startbereichen.
Das Navigationsnetz hat 668 Flächen und 2 875 Übergänge, alle erreichbar und alle in einem benannten Bereich.
