import { klemme } from '../mathe/mathe.ts';
import type { Ereignis } from '../sim/ereignisse.ts';
import { liesOrt, liesWinkel, schreibeOrt, schreibeWinkel } from './nachrichten.ts';
import { NachrichtenFehler, type Leser, type Schreiber } from './puffer.ts';

const E_SCHUSS = 1;
const E_SCHLAG = 2;
const E_TREFFER = 3;
const E_AUS = 4;
const E_SCHRITT = 5;
const E_SPRUNG = 6;
const E_LANDUNG = 7;
const E_HAND = 8;
const E_GLAS = 9;
const E_AUFTRITT = 10;
const E_EINSATZ = 11;
const E_HOCH = 12;
const E_FUNK = 13;
const E_KAPSEL = 14;

/** Spielernummer oder -1. */
const nr8 = (n: number): number => (n < 0 ? 255 : n);
const liesNr = (r: Leser): number => {
  const n = r.u8();
  return n === 255 ? -1 : n;
};

export function schreibeEreignis(w: Schreiber, e: Ereignis): void {
  switch (e.art) {
    case 'schuss': {
      const a = e.abgabe;
      w.u8(E_SCHUSS);
      w.u8(a.schuetze);
      w.u8(a.waffe);
      schreibeOrt(w, a.ox, a.oy, a.oz);
      schreibeWinkel(w, a.gier);
      w.i16(Math.round(a.neigung * 20000));
      w.u16(klemme(Math.round(a.streuung * 2000), 0, 0xffff));
      w.u32(a.seed);
      w.u8(Math.round(a.anteil * 255));
      break;
    }
    case 'schlag':
      w.u8(E_SCHLAG);
      w.u8(e.nr);
      schreibeOrt(w, e.x, e.y, e.z);
      w.u8(nr8(e.getroffen));
      break;
    case 'treffer':
      w.u8(E_TREFFER);
      w.u8(nr8(e.von));
      w.u8(e.an);
      w.u8(e.zone | (e.tot ? 16 : 0));
      w.u8(klemme(e.schaden, 0, 255));
      w.u8(klemme(e.ruestung, 0, 255));
      w.u8(nr8(e.waffe));
      schreibeOrt(w, e.x, e.y, e.z);
      break;
    case 'aus':
      w.u8(E_AUS);
      w.u8(e.opfer);
      w.u8(nr8(e.taeter));
      w.u8(nr8(e.helfer));
      w.u8(nr8(e.waffe));
      w.u8((e.kopf ? 1 : 0) | (e.durchWand ? 2 : 0));
      schreibeOrt(w, e.x, e.y, e.z);
      schreibeWinkel(w, e.gier);
      schreibeWinkel(w, e.stoss);
      break;
    case 'schritt':
      w.u8(E_SCHRITT);
      w.u8(e.nr);
      schreibeOrt(w, e.x, e.y, e.z);
      w.u8(e.material | (e.leiter ? 128 : 0));
      break;
    case 'sprung':
      w.u8(E_SPRUNG);
      w.u8(e.nr);
      schreibeOrt(w, e.x, e.y, e.z);
      w.u8(e.material);
      break;
    case 'landung':
      w.u8(E_LANDUNG);
      w.u8(e.nr);
      schreibeOrt(w, e.x, e.y, e.z);
      w.u8(e.material);
      w.u8(klemme(Math.round(e.wucht * 8), 0, 255));
      break;
    case 'hand':
      w.u8(E_HAND);
      w.u8(e.nr);
      schreibeOrt(w, e.x, e.y, e.z);
      w.u8(e.was);
      w.u8(e.waffe);
      break;
    case 'glas':
      w.u8(E_GLAS);
      w.u16(e.scheibe);
      schreibeOrt(w, e.x, e.y, e.z);
      break;
    case 'auftritt':
      w.u8(E_AUFTRITT);
      w.u8(e.nr);
      schreibeWinkel(w, e.gier);
      break;
    case 'einsatz':
      w.u8(E_EINSATZ);
      w.u8(e.nr);
      w.u8(e.was);
      schreibeOrt(w, e.x, e.y, e.z);
      break;
    case 'funk':
      w.u8(E_FUNK);
      w.u8(e.nr);
      w.u8(e.was);
      w.u8(e.wert);
      break;
    case 'kapsel':
      w.u8(E_KAPSEL);
      w.u8(nr8(e.nr));
      w.u8(e.kapsel | (e.was << 4));
      schreibeOrt(w, e.x, e.y, e.z);
      break;
    case 'hoch':
      w.u8(E_HOCH);
      schreibeOrt(w, e.x, e.y, e.z);
      break;
  }
}

export function liesEreignis(r: Leser): Ereignis {
  const art = r.u8();
  switch (art) {
    case E_SCHUSS:
      return {
        art: 'schuss',
        abgabe: {
          schuetze: r.u8(),
          waffe: r.u8(),
          ox: liesOrt(r),
          oy: liesOrt(r),
          oz: liesOrt(r),
          gier: liesWinkel(r),
          neigung: r.i16() / 20000,
          streuung: r.u16() / 2000,
          seed: r.u32(),
          anteil: r.u8() / 255,
        },
      };
    case E_SCHLAG:
      return { art: 'schlag', nr: r.u8(), x: liesOrt(r), y: liesOrt(r), z: liesOrt(r), getroffen: liesNr(r) };
    case E_TREFFER: {
      const von = liesNr(r);
      const an = r.u8();
      const z = r.u8();
      return { art: 'treffer', von, an, zone: z & 15, tot: (z & 16) !== 0, schaden: r.u8(), ruestung: r.u8(), waffe: liesNr(r), x: liesOrt(r), y: liesOrt(r), z: liesOrt(r) };
    }
    case E_AUS: {
      const opfer = r.u8();
      const taeter = liesNr(r);
      const helfer = liesNr(r);
      const waffe = liesNr(r);
      const wie = r.u8();
      return { art: 'aus', opfer, taeter, helfer, waffe, kopf: (wie & 1) !== 0, durchWand: (wie & 2) !== 0, x: liesOrt(r), y: liesOrt(r), z: liesOrt(r), gier: liesWinkel(r), stoss: liesWinkel(r) };
    }
    case E_SCHRITT: {
      const nr = r.u8();
      const x = liesOrt(r);
      const y = liesOrt(r);
      const z = liesOrt(r);
      const m = r.u8();
      return { art: 'schritt', nr, x, y, z, material: m & 127, leiter: (m & 128) !== 0 };
    }
    case E_SPRUNG:
      return { art: 'sprung', nr: r.u8(), x: liesOrt(r), y: liesOrt(r), z: liesOrt(r), material: r.u8() };
    case E_LANDUNG:
      return { art: 'landung', nr: r.u8(), x: liesOrt(r), y: liesOrt(r), z: liesOrt(r), material: r.u8(), wucht: r.u8() / 8 };
    case E_HAND:
      return { art: 'hand', nr: r.u8(), x: liesOrt(r), y: liesOrt(r), z: liesOrt(r), was: r.u8(), waffe: r.u8() };
    case E_GLAS:
      return { art: 'glas', scheibe: r.u16(), x: liesOrt(r), y: liesOrt(r), z: liesOrt(r) };
    case E_AUFTRITT:
      return { art: 'auftritt', nr: r.u8(), gier: liesWinkel(r) };
    case E_EINSATZ:
      return { art: 'einsatz', nr: r.u8(), was: r.u8(), x: liesOrt(r), y: liesOrt(r), z: liesOrt(r) };
    case E_FUNK:
      return { art: 'funk', nr: r.u8(), was: r.u8(), wert: r.u8() };
    case E_KAPSEL: {
      const nr = liesNr(r);
      const k = r.u8();
      return { art: 'kapsel', nr, kapsel: k & 15, was: k >> 4, x: liesOrt(r), y: liesOrt(r), z: liesOrt(r) };
    }
    case E_HOCH:
      return { art: 'hoch', x: liesOrt(r), y: liesOrt(r), z: liesOrt(r) };
    default:
      throw new NachrichtenFehler(`Unbekanntes Ereignis ${art}`);
  }
}
