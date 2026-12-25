import { signal } from '@preact/signals';
import { useRef } from 'preact/hooks';
import { neueDaten, waffenNr, type Daten, type WaffenDaten } from '../../../shared/daten/daten.ts';
import { AS_RUESTUNG, AS_WAFFE } from '../../../shared/sim/modi/schiessstand.ts';
import { Knopf, Regler, Schalter } from './teile.tsx';
import { spielDaten, stand, werkstattOffen } from './zustand.ts';

/** Verbindung zum laufenden Spiel. Die Sitzung hängt sich hier ein. */
export const werkbank: { schicke: (d: Daten) => void; aktion: (art: number, a: number) => void } = { schicke: () => {}, aktion: () => {} };

const reiter = signal<'waffen' | 'bewegung' | 'treffer'>('waffen');
const gewaehlt = signal('ohm');

/** Bewegungswerte mit Grenzen für die Regler. Namen und Einheiten für Menschen. */
const BEWEGUNG: readonly (readonly [keyof Daten['bewegung'], string, number, number, number, string])[] = [
  ['tempoLaufen', 'Laufen', 3, 9, 0.05, 'm/s'],
  ['tempoSchleichen', 'Schleichen', 1, 5, 0.05, 'm/s'],
  ['tempoDucken', 'Ducken', 0.5, 4, 0.05, 'm/s'],
  ['beschleunigung', 'Beschleunigung', 8, 90, 0.5, 'm/s²'],
  ['reibung', 'Reibung', 1, 14, 0.02, '1/s'],
  ['bremsSchwelle', 'Bremsschwelle', 0.2, 5, 0.05, 'm/s'],
  ['genauTempo', 'Volle Genauigkeit bis', 0.3, 4, 0.02, 'm/s'],
  ['luftBeschleunigung', 'Luft: Beschleunigung', 0, 200, 1, 'm/s²'],
  ['luftWunschTempo', 'Luft: Wunschtempo', 0, 3, 0.05, 'm/s'],
  ['luftHoechstTempo', 'Luft: Höchsttempo', 4, 12, 0.05, 'm/s'],
  ['schwerkraft', 'Schwerkraft', 6, 35, 0.1, 'm/s²'],
  ['sprungHoehe', 'Sprunghöhe', 0.4, 2, 0.01, 'm'],
  ['duckZeit', 'Zeit zum Ducken', 0.05, 0.6, 0.01, 's'],
  ['aufstehZeit', 'Zeit zum Aufstehen', 0.05, 0.6, 0.01, 's'],
  ['augeStehend', 'Augenhöhe stehend', 1.4, 1.78, 0.01, 'm'],
  ['augeGeduckt', 'Augenhöhe geduckt', 0.8, 1.28, 0.01, 'm'],
  ['trefferTempoFaktor', 'Tempo nach Treffer', 0.2, 1, 0.01, '×'],
  ['trefferTempoErholung', 'Erholung nach Treffer', 0.05, 1.5, 0.01, 's'],
];

const komma = (w: number, stellen = 2): string => (Math.round(w * 10 ** stellen) / 10 ** stellen).toString().replace('.', ',');

function aendereDaten(f: (d: Daten) => void): void {
  const alt = spielDaten.peek();
  if (alt === null) return;
  const neu = structuredClone(alt);
  f(neu);
  spielDaten.value = neu;
  werkbank.schicke(neu);
}

function ladeHerunter(name: string, inhalt: unknown): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([`${JSON.stringify(inhalt, null, 2)}\n`], { type: 'application/json' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** Rückstoßmuster zum Ziehen: jeder Punkt ist ein Schuss, Angaben in Grad. */
function Muster(p: { w: WaffenDaten }) {
  const el = useRef<SVGSVGElement>(null);
  const gezogen = useRef(-1);
  const m = p.w.rueckstoss.muster;
  const hoch = Math.max(4, ...m.map((x) => x[1]!)) * 1.12;
  const breit = hoch * 0.9;
  const X = (x: number): number => (x / breit) * 100;
  const Y = (y: number): number => 100 - (y / hoch) * 100;
  const zieh = (e: PointerEvent): void => {
    if (gezogen.current < 1 || el.current === null) return;
    const r = el.current.getBoundingClientRect();
    const x = (((e.clientX - r.left) / r.width) * 124 - 62) * (breit / 100);
    const y = ((106 - ((e.clientY - r.top) / r.height) * 112) / 100) * hoch;
    const nr = gezogen.current;
    aendereDaten((d) => {
      const punkt = d.waffen[waffenNr(p.w.id)]!.rueckstoss.muster[nr]!;
      punkt[0] = Math.round(x * 100) / 100;
      punkt[1] = Math.round(Math.max(0, y) * 100) / 100;
    });
  };
  return (
    <svg
      ref={el}
      class="muster"
      viewBox="-62 -6 124 112"
      onPointerMove={zieh}
      onPointerUp={() => {
        gezogen.current = -1;
      }}
      role="img"
      aria-label={`Rückstoßmuster ${p.w.name}, ${m.length} Schuss, höchster Punkt ${komma(Math.max(...m.map((x) => x[1]!)))} Grad`}
    >
      <path class="achse" d="M-60 100H60M0-4V104" />
      <polyline points={m.map((x) => `${X(x[0]!)},${Y(x[1]!)}`).join(' ')} />
      {m.map((x, i) => (
        <circle
          key={i}
          cx={X(x[0]!)}
          cy={Y(x[1]!)}
          r={i === 0 ? 2.4 : 1.9}
          class={i === 0 ? 'erster' : ''}
          onPointerDown={(e) => {
            gezogen.current = i;
            el.current?.setPointerCapture(e.pointerId);
          }}
        >
          <title>{`Schuss ${i + 1}: ${komma(x[0]!)}° seitlich, ${komma(x[1]!)}° hoch`}</title>
        </circle>
      ))}
    </svg>
  );
}

function WaffenSeite(p: { d: Daten }) {
  const w = p.d.waffen.find((x) => x.id === gewaehlt.value)!;
  const setze = (f: (w: WaffenDaten) => void): void =>
    aendereDaten((d) => {
      f(d.waffen[waffenNr(w.id)]!);
    });
  const st = (name: string, feld: keyof WaffenDaten['streuung'], max: number, einheit = '°') => (
    <Regler name={name} wert={w.streuung[feld]} min={0} max={max} schritt={max > 3 ? 0.05 : 0.01} zeige={(x) => `${komma(x)}${einheit === '°' ? '' : ' '}${einheit}`} beiAenderung={(x) => setze((y) => (y.streuung[feld] = x))} />
  );
  return (
    <>
      <div class="waffenwahl" role="group" aria-label="Waffe">
        {p.d.waffen
          .filter((x) => x.klasse !== 'nahkampf')
          .map((x) => (
            <button
              key={x.id}
              type="button"
              aria-pressed={x.id === w.id}
              onClick={() => {
                gewaehlt.value = x.id;
                werkbank.aktion(AS_WAFFE, waffenNr(x.id));
              }}
            >
              {x.name}
            </button>
          ))}
      </div>
      <h3>Grundwerte</h3>
      <Regler name="Schaden" wert={w.schaden} min={1} max={160} schritt={1} beiAenderung={(x) => setze((y) => (y.schaden = x))} />
      <Regler name="Anteil gegen Rüstung" wert={w.ruestung} min={0} max={1} schritt={0.01} zeige={(x) => `${Math.round(x * 100)} %`} beiAenderung={(x) => setze((y) => (y.ruestung = x))} />
      <Regler name="Schuss je Minute" wert={w.schussProMinute} min={20} max={1200} schritt={5} beiAenderung={(x) => setze((y) => (y.schussProMinute = x))} />
      <Regler name="Schaden je 10 m" wert={w.abfallPro10m} min={0.5} max={1} schritt={0.005} zeige={(x) => `× ${komma(x, 3)}`} beiAenderung={(x) => setze((y) => (y.abfallPro10m = x))} />
      <Regler name="Lauftempo" wert={w.tempo} min={0.4} max={1.1} schritt={0.01} zeige={(x) => `${Math.round(x * 100)} %`} beiAenderung={(x) => setze((y) => (y.tempo = x))} />
      <h3>Streuung</h3>
      {st('Im Stand', 'stand', 3)}
      {st('Geduckt', 'hocke', 3)}
      {st('Im Lauf zusätzlich', 'lauf', 12)}
      {st('Im Sprung zusätzlich', 'sprung', 20)}
      {st('Nach der Landung', 'landung', 10)}
      {st('Je Schuss zusätzlich', 'proSchuss', 2)}
      {st('Höchstens aus Dauerfeuer', 'max', 6)}
      {st('Erholung', 'erholung', 1.5, 's')}
      {w.zoom.length > 0 && st('Ohne Zielfernrohr', 'ohneZoom', 12)}
      <h3>Rückstoß</h3>
      <Muster w={w} />
      <p class="erklaerung">Punkte ziehen, um das Muster zu ändern. Der große Punkt unten ist der erste Schuss.</p>
      <Regler name="Kamera geht mit" wert={w.rueckstoss.sichtAnteil} min={0} max={1} schritt={0.01} zeige={(x) => `${Math.round(x * 100)} %`} beiAenderung={(x) => setze((y) => (y.rueckstoss.sichtAnteil = x))} />
      <Regler name="Erholung beginnt nach" wert={w.rueckstoss.erholungAb} min={0} max={0.6} schritt={0.005} zeige={(x) => `${Math.round(x * 1000)} ms`} beiAenderung={(x) => setze((y) => (y.rueckstoss.erholungAb = x))} />
      <Regler name="Erholung fest" wert={w.rueckstoss.erholungLinear} min={0} max={60} schritt={0.5} beiAenderung={(x) => setze((y) => (y.rueckstoss.erholungLinear = x))} />
      <Regler name="Erholung anteilig" wert={w.rueckstoss.erholungAnteil} min={0} max={20} schritt={0.1} beiAenderung={(x) => setze((y) => (y.rueckstoss.erholungAnteil = x))} />
    </>
  );
}

const ZONEN = ['Kopf', 'Oberkörper', 'Bauch', 'Beine'] as const;

/** Entwickler-Panel: verstellt die Spielwerte im laufenden Spiel und speichert sie als Datendatei. */
export function Werkstatt() {
  const d = spielDaten.value;
  if (!werkstattOffen.value || d === null) return null;
  const l = stand.letzter.value;
  const quote = stand.schuesse.value === 0 ? 0 : (stand.treffer.value / stand.schuesse.value) * 100;
  return (
    <aside class="werkstatt" aria-label="Werkstatt">
      <header>
        <h2>Werkstatt</h2>
        <nav>
          {(
            [
              ['waffen', 'Waffen'],
              ['bewegung', 'Bewegung'],
              ['treffer', 'Treffer'],
            ] as const
          ).map(([id, name]) => (
            <button key={id} type="button" aria-pressed={reiter.value === id} onClick={() => (reiter.value = id)}>
              {name}
            </button>
          ))}
        </nav>
      </header>
      <dl class="messwerte">
        <div>
          <dt>Tempo</dt>
          <dd>{komma(stand.tempo.value, 1)} m/s</dd>
        </div>
        <div>
          <dt>Streuung</dt>
          <dd>{komma(stand.streuung.value)}°</dd>
        </div>
        <div>
          <dt>Stoppzeit</dt>
          <dd>{stand.stoppzeit.value === null ? '–' : `${stand.stoppzeit.value} ms`}</dd>
        </div>
        <div>
          <dt>Trefferquote</dt>
          <dd>{Math.round(quote)} %</dd>
        </div>
        <div class="breit">
          <dt>Letzter Treffer</dt>
          <dd>{l === null ? '–' : `${ZONEN[l.zone]}, ${l.schaden} Schaden auf ${komma(l.weit, 0)} m`}</dd>
        </div>
      </dl>
      <div class="inhalt">
        {reiter.value === 'waffen' && <WaffenSeite d={d} />}
        {reiter.value === 'bewegung' &&
          BEWEGUNG.map(([feld, name, min, max, schritt, einheit]) => (
            <Regler key={feld} name={name} wert={d.bewegung[feld]} min={min} max={max} schritt={schritt} zeige={(x) => `${komma(x)} ${einheit}`} beiAenderung={(x) => aendereDaten((n) => (n.bewegung[feld] = x))} />
          ))}
        {reiter.value === 'treffer' && (
          <>
            {(['kopf', 'brust', 'bauch', 'beine'] as const).map((z, i) => (
              <Regler key={z} name={ZONEN[i]!} wert={d.treffer.zonen[z]} min={0.1} max={6} schritt={0.05} zeige={(x) => `× ${komma(x)}`} beiAenderung={(x) => aendereDaten((n) => (n.treffer.zonen[z] = x))} />
            ))}
            <Regler name="Verschleiß der Rüstung" wert={d.treffer.ruestungVerschleiss} min={0} max={1.5} schritt={0.05} zeige={(x) => `× ${komma(x)}`} beiAenderung={(x) => aendereDaten((n) => (n.treffer.ruestungVerschleiss = x))} />
            <Schalter
              name="Ziele tragen Weste und Helm"
              an={stand.geruestet.value}
              beiAenderung={(an) => {
                stand.geruestet.value = an;
                werkbank.aktion(AS_RUESTUNG, an ? 1 : 0);
              }}
            />
          </>
        )}
      </div>
      <footer>
        <Knopf art="klein" beiKlick={() => ladeHerunter('waffen.json', d.waffen)}>
          waffen.json
        </Knopf>
        <Knopf art="klein" beiKlick={() => ladeHerunter('bewegung.json', d.bewegung)}>
          bewegung.json
        </Knopf>
        <Knopf art="klein" beiKlick={() => ladeHerunter('treffer.json', d.treffer)}>
          treffer.json
        </Knopf>
        <Knopf
          art="klein"
          beiKlick={() => {
            const n = neueDaten();
            spielDaten.value = n;
            werkbank.schicke(n);
          }}
        >
          Zurücksetzen
        </Knopf>
      </footer>
    </aside>
  );
}
