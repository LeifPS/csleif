import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { KEINE_WAFFE, type Daten, type WaffenDaten } from '../../../shared/daten/daten.ts';
import { WARE_HELM, WARE_WESTE, WARE_ZANGE, darfSeite, pruefeKauf, type Angebot } from '../../../shared/sim/kauf.ts';
import { TEAM_NETZWACHT } from '../../../shared/sim/spieler.ts';
import { einstellungen } from '../einstellungen.ts';
import { tastenName } from '../tasten.ts';
import { WaffenZeichen, Zeichen, watt } from './symbole.tsx';
import { hud, kaufOffen, match as m, spielDaten } from './zustand.ts';

/** Verbindung zur Matchregie. Die Oberfläche selbst entscheidet nichts. */
export const laden = {
  kaufe: (_ware: number, _fuer: number): boolean => false,
  wiederhole: (): void => {},
  letzter: (): number[] => [],
  schliesse: (): void => {},
  klang: (_was: 'zeigen' | 'kauf' | 'geht_nicht' | 'klick' | 'zurueck'): void => {},
};

const SPALTEN: readonly { name: string; klassen: readonly string[] }[] = [
  { name: 'Pistolen', klassen: ['pistole'] },
  { name: 'Für die Nähe', klassen: ['mp', 'flinte'] },
  { name: 'Gewehre', klassen: ['gewehr'] },
  { name: 'Schwer', klassen: ['praezision', 'mg'] },
  { name: 'Ausrüstung', klassen: [] },
];
const TASTE_MITSPIELER = 8;
const TASTE_WIEDERHOLEN = 9;

/** Offene Spalte beim Kaufen per Ziffern, 8 ist die Auswahl des Mitspielers. */
const spalte = signal<number | null>(null);
/** Platznummer des beschenkten Mitspielers oder -1. */
const beschenkt = signal(-1);
const gezeigt = signal<number | null>(null);
const abgelehnt = signal<{ ware: number; nr: number } | null>(null);

interface Ware {
  nr: number;
  name: string;
  waffe: WaffenDaten | null;
}

function warenIn(i: number, d: Daten, team: number): Ware[] {
  const s = SPALTEN[i]!;
  if (s.klassen.length === 0) {
    const l: Ware[] = [
      { nr: WARE_WESTE, name: 'Weste', waffe: null },
      { nr: WARE_HELM, name: 'Weste und Helm', waffe: null },
    ];
    if (team === TEAM_NETZWACHT) l.push({ nr: WARE_ZANGE, name: 'Entladezange', waffe: null });
    return l;
  }
  return d.waffen
    .map((w, nr) => ({ nr, name: w.name, waffe: w }))
    .filter((x) => s.klassen.includes(x.waffe.klasse) && darfSeite(x.waffe.seite, team))
    .sort((a, b) => a.waffe.preis - b.waffe.preis);
}

function angebot(ware: number, d: Daten): Angebot {
  const ich = m.zeilen.value.find((z) => z.ich);
  if (ich === undefined) return { preis: 0, grund: 'unbekannt' };
  const geld = m.geld.value;
  if (beschenkt.value >= 0) {
    const z = m.zeilen.value[beschenkt.value]!;
    if (ware >= WARE_WESTE) return { preis: 0, grund: 'unbekannt' };
    return pruefeKauf(z, geld, ware, d);
  }
  return pruefeKauf({ ...ich, ruestung: hud.ruestung.value, helm: hud.helm.value, entladezange: m.zange.value }, geld, ware, d);
}

function kaufe(ware: number): void {
  if (laden.kaufe(ware, beschenkt.peek())) {
    laden.klang('kauf');
    beschenkt.value = -1;
  } else {
    laden.klang('geht_nicht');
    abgelehnt.value = { ware, nr: (abgelehnt.peek()?.nr ?? 0) + 1 };
  }
  spalte.value = null;
}

function mitspieler() {
  return m.zeilen.value.filter((z) => z.team === m.team.value && !z.ich);
}

function ziffer(n: number, d: Daten): void {
  const s = spalte.peek();
  if (n === 0) {
    if (s !== null) spalte.value = null;
    else if (beschenkt.peek() >= 0) beschenkt.value = -1;
    else laden.schliesse();
    laden.klang('zurueck');
    return;
  }
  if (s === null) {
    if (n <= SPALTEN.length) spalte.value = n - 1;
    else if (n === TASTE_MITSPIELER) spalte.value = TASTE_MITSPIELER;
    else if (n === TASTE_WIEDERHOLEN) {
      laden.wiederhole();
      laden.klang('kauf');
    }
    laden.klang('klick');
    return;
  }
  if (s === TASTE_MITSPIELER) {
    const z = mitspieler()[n - 1];
    if (z !== undefined) beschenkt.value = z.nr;
    spalte.value = null;
    return;
  }
  const w = warenIn(s, d, m.team.peek())[n - 1];
  if (w !== undefined) kaufe(w.nr);
}

function Karte(p: { w: Ware; taste: number; offen: boolean; d: Daten }) {
  const { w, d } = p;
  const a = angebot(w.nr, d);
  const fehlt = a.preis - m.geld.value;
  const zustand = a.grund === 'ok' ? '' : a.grund === 'hat' ? 'hat' : 'zu';
  const wackelt = abgelehnt.value?.ware === w.nr ? abgelehnt.value.nr : 0;
  return (
    <li>
      <button
        key={wackelt}
        type="button"
        class={`ware ${zustand}${wackelt > 0 ? ' wackelt' : ''}`}
        onClick={() => kaufe(w.nr)}
        onPointerEnter={() => {
          gezeigt.value = w.nr;
          laden.klang('zeigen');
        }}
        onFocus={() => (gezeigt.value = w.nr)}
      >
        <span class={`ziffer${p.offen ? ' an' : ''}`}>{p.taste}</span>
        <span class="bild">{w.waffe !== null ? <WaffenZeichen id={w.waffe.id} /> : <Zeichen art={w.nr === WARE_WESTE ? 'weste' : w.nr === WARE_HELM ? 'helm' : 'zange'} />}</span>
        <span class="name">{w.name}</span>
        <span class="preis">{a.grund === 'hat' ? 'vorhanden' : a.grund === 'geld' ? `es fehlen ${watt(fehlt)}` : a.preis === 0 ? 'frei' : watt(a.preis)}</span>
      </button>
    </li>
  );
}

const KLASSEN: Record<string, string> = { pistole: 'Pistole', mp: 'Maschinenpistole', flinte: 'Schrotflinte', gewehr: 'Gewehr', praezision: 'Präzisionsgewehr', mg: 'Maschinengewehr' };

const BESCHREIBUNG: Record<string, string> = {
  lux: 'Ruhig und genau. Belohnt gezielte Einzelschüsse.',
  bel: 'Viel Munition, mehr Streuung. Gut aus der Nähe.',
  joule: 'Wenige Schüsse, die zählen. Schlägt durch Westen.',
  baud: 'Sehr schnell, bleibt auch im Laufen brauchbar.',
  pascal: 'So leise, dass man sie nur aus der Nähe hört.',
  bar: 'Verheerend auf wenige Meter, darüber harmlos.',
  gray: 'Drei Schuss je Klick. Stark, wenn die Salve sitzt.',
  ampere: 'Ein Kopftreffer genügt, auch gegen Helme. Harter Rückstoß.',
  ohm: 'Ruhiges Muster, das sich gut halten lässt.',
  kelvin: 'Leicht und beweglich. Zwei Treffer oder einer in den Kopf.',
  candela: 'Ein Treffer in den Körper schaltet aus. Langsam und teuer.',
  newton: 'Neunzig Schuss am Stück, dafür schwer.',
};
const AUSRUESTUNG: Record<number, readonly [string, string]> = {
  [WARE_WESTE]: ['Weste', 'Fängt an Brust, Bauch und Armen einen Teil des Schadens ab.'],
  [WARE_HELM]: ['Weste und Helm', 'Schützt zusätzlich den Kopf.'],
  [WARE_ZANGE]: ['Entladezange', 'Halbiert die Zeit zum Entladen auf vier Sekunden.'],
};

function Einzelheiten(p: { d: Daten }) {
  const nr = gezeigt.value;
  if (nr === null) return <aside class="einzelheiten leer">Zeig auf eine Waffe, um mehr zu erfahren.</aside>;
  const w = p.d.waffen[nr];
  if (w === undefined) {
    const a = AUSRUESTUNG[nr]!;
    return (
      <aside class="einzelheiten">
        <h3>{a[0]}</h3>
        <p>{a[1]}</p>
      </aside>
    );
  }
  const werte: readonly (readonly [string, number, string])[] = [
    ['Schaden', (w.schaden * w.kugeln) / 125, w.kugeln > 1 ? `${w.kugeln} × ${w.schaden}` : String(w.schaden)],
    ['Gegen Schutz', w.ruestung, `${Math.round(w.ruestung * 100)}\u202f%`],
    ['Schuss je Minute', w.schussProMinute / 900, String(w.schussProMinute)],
    ['Magazin', w.magazin / 90, String(w.magazin)],
    ['Lauftempo', (w.tempo - 0.6) / 0.4, `${Math.round(w.tempo * 100)}\u202f%`],
  ];
  return (
    <aside class="einzelheiten">
      <h3>{w.name}</h3>
      <p class="klasse">
        {KLASSEN[w.klasse]} · {watt(w.abschussGeld)} je Abschuss
      </p>
      <WaffenZeichen id={w.id} klasse="gross" />
      <p>{BESCHREIBUNG[w.id]}</p>
      <dl>
        {werte.map(([name, anteil, text]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              <i style={{ '--anteil': Math.min(1, anteil) } as Record<string, number>} />
              {text}
            </dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}

function Fenster(p: { d: Daten }) {
  const { d } = p;
  const team = m.team.value;
  const tasten = einstellungen.value.tasten;
  useEffect(() => {
    spalte.value = null;
    beschenkt.value = -1;
    gezeigt.value = null;
    abgelehnt.value = null;
    const taste = (e: KeyboardEvent): void => {
      if (e.repeat || e.ctrlKey || e.metaKey) return;
      const z = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
      if (z !== null) ziffer(Number(z[1]), d);
      else if (e.code === 'Escape' || tasten.kaufen.includes(e.code)) laden.schliesse();
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', taste, true);
    return () => window.removeEventListener('keydown', taste, true);
  }, []);

  const letzter = laden.letzter();
  const freund = beschenkt.value >= 0 ? m.zeilen.value[beschenkt.value] : undefined;
  const s = spalte.value;
  return (
    <div class="kaufen" role="dialog" aria-label="Einkaufen">
      <header>
        <h2>{freund === undefined ? 'Einkaufen' : `Waffe für ${freund.name}`}</h2>
        <b class="geldstand">{watt(m.geld.value)}</b>
        <span class="rest">noch {m.kaufSekunden.value} s</span>
      </header>
      <div class="regale">
        {SPALTEN.map((sp, i) => (
          <section key={sp.name} class={`${s === i ? 'gewaehlt' : s === null ? '' : 'blass'}${freund !== undefined && sp.klassen.length === 0 ? ' blass' : ''}`}>
            <h3>
              <span class={`ziffer${s === null ? ' an' : ''}`}>{i + 1}</span>
              {sp.name}
            </h3>
            <svg class="zweig" viewBox="0 0 200 14" preserveAspectRatio="none" aria-hidden="true">
              <path d="M0 2H150L162 12H200" />
            </svg>
            <ol>
              {warenIn(i, d, team).map((w, k) => (
                <Karte key={w.nr} w={w} taste={k + 1} offen={s === i} d={d} />
              ))}
            </ol>
          </section>
        ))}
        <Einzelheiten d={d} />
      </div>
      <footer>
        <div class={`freunde${s === TASTE_MITSPIELER ? ' gewaehlt' : ''}`} role="group" aria-label="Für Mitspieler kaufen">
          <span class="wem">
            <span class={`ziffer${s === null ? ' an' : ''}`}>{TASTE_MITSPIELER}</span>
            Für Mitspieler
          </span>
          {mitspieler().map((z, i) => {
            const nr = z.prim !== KEINE_WAFFE ? z.prim : z.sek;
            return (
              <button key={z.nr} type="button" aria-pressed={beschenkt.value === z.nr} onClick={() => (beschenkt.value = beschenkt.peek() === z.nr ? -1 : z.nr)}>
                <span class={`ziffer${s === TASTE_MITSPIELER ? ' an' : ''}`}>{i + 1}</span>
                <span class="name">{z.name}</span>
                {nr !== KEINE_WAFFE && <WaffenZeichen id={d.waffen[nr]!.id} />}
                <small>{watt(z.geld)}</small>
              </button>
            );
          })}
        </div>
        <button type="button" class="wiederholen" disabled={letzter.length === 0} onClick={() => ziffer(TASTE_WIEDERHOLEN, d)}>
          <span class={`ziffer${s === null ? ' an' : ''}`}>{TASTE_WIEDERHOLEN}</span>
          <span>
            Letzten Kauf wiederholen
            <small>{letzter.length === 0 ? 'Noch nichts gekauft' : letzter.map((w) => d.waffen[w]?.name ?? AUSRUESTUNG[w]![0]).join(', ')}</small>
          </span>
        </button>
        <button type="button" class="zu" onClick={() => laden.schliesse()}>
          <kbd>{tastenName(tasten.kaufen[0] ?? 'Digit0')}</kbd> Schließen
        </button>
      </footer>
    </div>
  );
}

export function Kaufmenue() {
  const d = spielDaten.value;
  if (!kaufOffen.value || d === null) return null;
  return <Fenster d={d} />;
}
