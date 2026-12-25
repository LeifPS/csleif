import { ANSAGEN, ansage } from './ansagen.ts';
import { DAUERARTEN, dauerklang } from './dauer.ts';
import type { Klang } from './grund.ts';
import { GRIFFE, PATRONEN_VARIANTEN, hand } from './haende.ts';
import { RAEUME, raumantwort } from './hall.ts';
import { KAPSELKLANG, KAPSEL_FERN, kapsel, kapselFern } from './kapseln.ts';
import { BEDIENKLAENGE, bedienklang } from './oberflaeche.ts';
import { SCHRITT_VARIANTEN, SPRUNG_VARIANTEN, UNTERGRUND, landung, schritt, sprung } from './schritte.ts';
import { STUECKE } from './stuecke.ts';
import { UEBERLADERKLANG, hochgehen, ueberladerKlang } from './ueberlader.ts';
import { FERN_VARIANTEN, NAH_VARIANTEN, WAFFENKLANG, schuesseFern, schussNah } from './waffen.ts';
import { EINSCHLAEGE, EINSCHLAG_VARIANTEN, TREFFER_ARTEN, VORBEIFLUG_VARIANTEN, einschlag, treffer, wirkung } from './wirkung.ts';

/** Ein Rechenauftrag liefert einen oder mehrere Klänge, die sich Zwischenschritte teilen. */
export interface Auftrag {
  kennungen: string[];
  /** Kleiner Rang wird zuerst gerechnet. */
  rang: number;
  rechne(): Klang[];
}

const reihe = (anzahl: number): number[] => Array.from({ length: anzahl }, (_, i) => i);

export function auftraege(): Auftrag[] {
  const liste: Auftrag[] = [];
  const einzeln = (rang: number, kennung: string, rechne: () => Klang): void => {
    liste.push({ kennungen: [kennung], rang, rechne: () => [rechne()] });
  };
  for (const w of Object.keys(WAFFENKLANG)) {
    for (const v of reihe(NAH_VARIANTEN)) einzeln(1, `schuss/${w}/nah/${v}`, () => schussNah(w, v));
    liste.push({ kennungen: reihe(FERN_VARIANTEN).map((v) => `schuss/${w}/fern/${v}`), rang: 3, rechne: () => schuesseFern(w) });
  }
  for (const art of Object.keys(UNTERGRUND)) {
    for (const v of reihe(SCHRITT_VARIANTEN)) einzeln(1, `schritt/${art}/${v}`, () => schritt(art, v));
    for (const v of reihe(SPRUNG_VARIANTEN)) {
      einzeln(3, `sprung/${art}/${v}`, () => sprung(art, v));
      einzeln(3, `landung/${art}/${v}`, () => landung(art, v));
    }
  }
  for (const w of Object.keys(GRIFFE)) {
    einzeln(2, `hand/ziehen/${w}`, () => hand('ziehen', w));
    if (w === 'zange') continue;
    einzeln(2, `hand/leer/${w}`, () => hand('leer', w));
    einzeln(2, `hand/durchladen/${w}`, () => hand('durchladen', w));
    if (w === 'bar') for (const v of reihe(PATRONEN_VARIANTEN)) einzeln(2, `hand/patrone/${w}/${v}`, () => hand('patrone', w, v));
    else for (const g of ['raus', 'rein'] as const) einzeln(2, `hand/${g}/${w}`, () => hand(g, w));
    if (w === 'kelvin' || w === 'candela') einzeln(2, `hand/zoom/${w}`, () => hand('zoom', w));
  }
  for (const art of Object.keys(EINSCHLAEGE)) for (const v of reihe(EINSCHLAG_VARIANTEN)) einzeln(2, `einschlag/${art}/${v}`, () => einschlag(art, v));
  for (const art of TREFFER_ARTEN) einzeln(1, `treffer/${art}`, () => treffer(art));
  for (const v of reihe(VORBEIFLUG_VARIANTEN)) einzeln(2, `vorbeiflug/${v}`, () => wirkung('vorbeiflug', v));
  for (const name of ['getroffen', 'glasbruch', 'abschalten']) for (const v of reihe(2)) einzeln(2, `${name}/${v}`, () => wirkung(name, v));
  for (const name of ['nichts', 'wand', 'figur']) for (const v of reihe(2)) einzeln(2, `schlag/${name}/${v}`, () => wirkung(`schlag/${name}`, v));
  einzeln(3, 'pfeifen', () => wirkung('pfeifen', 0));
  for (const [art, k] of Object.entries(KAPSELKLANG)) for (const v of reihe(k.varianten)) einzeln(3, `kapsel/${art}/nah/${v}`, () => kapsel(art, v));
  for (const art of Object.keys(KAPSEL_FERN) as (keyof typeof KAPSEL_FERN)[]) liste.push({ kennungen: [`kapsel/${art}/fern/0`, `kapsel/${art}/fern/1`], rang: 3, rechne: () => kapselFern(art) });
  for (const [name, varianten] of UEBERLADERKLANG) for (const v of reihe(varianten)) einzeln(3, `${name}/${v}`, () => ueberladerKlang(name, v));
  einzeln(3, 'ueberlader/hochgehen', hochgehen);
  for (const art of DAUERARTEN) einzeln(3, `dauer/${art}`, () => dauerklang(art));
  for (const art of ANSAGEN) einzeln(3, `ansage/${art}`, () => ansage(art));
  for (const art of Object.keys(RAEUME)) einzeln(2, `hall/${art}`, () => raumantwort(art));
  for (const [name, rechne] of Object.entries(STUECKE)) einzeln(name === 'menue' ? 1.5 : 4, `musik/${name}`, rechne);
  for (const name of BEDIENKLAENGE) einzeln(0, `oberflaeche/${name}`, () => bedienklang(name));
  return liste.sort((a, b) => a.rang - b.rang);
}
