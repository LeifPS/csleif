/** Was die Spielsitzung vom Ton braucht. `null` als Ort heißt: an der eigenen Figur. */
export type KlangOrt = readonly [number, number, number];

export interface Klang {
  hoerer(x: number, y: number, z: number, gier: number, neigung: number): void;
  schuss(waffe: string, ort: KlangOrt | null): void;
  hand(geraeusch: number, waffe: string, ort: KlangOrt | null): void;
  schlag(was: 'nichts' | 'wand' | 'figur', ort: KlangOrt | null): void;
  schritt(art: string, ort: KlangOrt | null, staerke: number, eigen: boolean): void;
  sprung(art: string, ort: KlangOrt | null): void;
  landung(art: string, ort: KlangOrt | null, wucht: number): void;
  einschlag(art: string, ort: KlangOrt): void;
  vorbeiflug(ort: KlangOrt): void;
  treffer(was: 'koerper' | 'kopf' | 'helm' | 'aus' | 'ausKopf'): void;
  getroffen(staerke: number, von: KlangOrt | null): void;
  glasbruch(ort: KlangOrt): void;
  abschalten(ort: KlangOrt): void;
}
