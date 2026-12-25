import { signal } from '@preact/signals';
import { PH_ENDE } from '../../../shared/sim/einsatz.ts';
import { Rundenverlauf, TeamTafel } from './match.tsx';
import { watt } from './symbole.tsx';
import { Knopf } from './teile.tsx';
import { match as m, spielDaten } from './zustand.ts';

const B = 640;
const H = 190;
const L = 58;
const R = 92;
const O = 14;
const U = 26;

const zeigt = signal<number | null>(null);

/** Wert von Geld und Ausrüstung beider Teams zu Beginn jeder Runde. */
function Geldverlauf() {
  const v = m.geldVerlauf.value;
  if (v.length < 2) return null;
  const hoechst = Math.max(...v.flatMap((p) => [p.eigen, p.gegner]));
  const stufe = hoechst > 40000 ? 20000 : hoechst > 16000 ? 10000 : 5000;
  const oben = Math.ceil(hoechst / stufe) * stufe;
  const x = (i: number): number => L + ((B - L - R) * i) / (v.length - 1);
  const y = (w: number): number => H - U - ((H - U - O) * w) / oben;
  const linie = (k: 'eigen' | 'gegner'): string => v.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(p[k]).toFixed(1)}`).join('');
  const letzter = v[v.length - 1]!;
  // Enden die Linien dicht beieinander, rücken die Beschriftungen auseinander.
  let [ye, yg] = [y(letzter.eigen), y(letzter.gegner)];
  if (Math.abs(ye - yg) < 17) {
    const mitte = (ye + yg) / 2;
    const vor = ye <= yg ? -8.5 : 8.5;
    [ye, yg] = [mitte + vor, mitte - vor];
  }
  const i = zeigt.value !== null && zeigt.value < v.length ? zeigt.value : null;
  const halb = spielDaten.value?.regeln.halbzeit ?? 9;
  const setze = (px: number, el: SVGSVGElement): void => {
    const r = el.getBoundingClientRect();
    const u = ((px - r.left) / r.width) * B;
    zeigt.value = Math.max(0, Math.min(v.length - 1, Math.round(((u - L) / (B - L - R)) * (v.length - 1))));
  };
  return (
    <figure class="geldverlauf">
      <figcaption>
        Geld und Ausrüstung zu Beginn jeder Runde
        <output>
          {i !== null && (
            <>
              Runde {i + 1}: <b>{watt(v[i]!.eigen)}</b> dein Team, <b>{watt(v[i]!.gegner)}</b> Gegner
            </>
          )}
        </output>
      </figcaption>
      <svg
        viewBox={`0 0 ${B} ${H}`}
        tabIndex={0}
        role="img"
        aria-label="Geldverlauf beider Teams, mit den Pfeiltasten Runde für Runde ablesbar"
        onPointerMove={(e) => setze(e.clientX, e.currentTarget)}
        onPointerLeave={() => (zeigt.value = null)}
        onBlur={() => (zeigt.value = null)}
        onKeyDown={(e) => {
          const s = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
          if (s === 0) return;
          e.preventDefault();
          zeigt.value = Math.max(0, Math.min(v.length - 1, (zeigt.peek() ?? (s > 0 ? -1 : v.length)) + s));
        }}
      >
        {Array.from({ length: oben / stufe + 1 }, (_, k) => k * stufe).map((w) => (
          <g key={w} class="raster">
            <path d={`M${L} ${y(w)}H${B - R}`} />
            <text x={L - 8} y={y(w) + 4} text-anchor="end">
              {w === 0 ? '0' : `${w / 1000}\u202fkW`}
            </text>
          </g>
        ))}
        {v.map((_, k) => (k === 0 || (k + 1) % 3 === 0) && (
          <text key={k} class="runde" x={x(k)} y={H - 6} text-anchor="middle">
            {k + 1}
          </text>
        ))}
        {v.length > halb && (
          <g class="wechsel">
            <path d={`M${(x(halb - 1) + x(halb)) / 2} ${O}V${H - U}`} />
          </g>
        )}
        <path class="gegner" d={linie('gegner')} />
        <path class="eigen" d={linie('eigen')} />
        {i !== null && (
          <g class="lot">
            <path d={`M${x(i)} ${O}V${H - U}`} />
            <circle class="gegner" cx={x(i)} cy={y(v[i]!.gegner)} r="4.500" />
            <circle class="eigen" cx={x(i)} cy={y(v[i]!.eigen)} r="4.500" />
          </g>
        )}
        <circle class="eigen" cx={x(v.length - 1)} cy={y(letzter.eigen)} r="4" />
        <circle class="gegner" cx={x(v.length - 1)} cy={y(letzter.gegner)} r="4" />
        <text class="name" x={B - R + 11} y={ye + 4}>
          Dein Team
        </text>
        <text class="name leise" x={B - R + 11} y={yg + 4}>
          Gegner
        </text>
      </svg>
    </figure>
  );
}

export function Auswertung(p: { nochmal: () => void; zurueck: () => void }) {
  if (!m.an.value || m.phase.value !== PH_ENDE) return null;
  const [wir, sie] = m.punkte.value;
  const beste = [...m.zeilen.value].sort((a, b) => b.aus * 100 + b.hilfen * 35 + b.schaden * 0.3 - (a.aus * 100 + a.hilfen * 35 + a.schaden * 0.3))[0];
  return (
    <main class="auswertung">
      <div class="inhalt">
        <header>
          <h1>{wir > sie ? 'Gewonnen' : wir < sie ? 'Verloren' : 'Unentschieden'}</h1>
          <p class="ergebnis">
            <b>{wir}</b> zu <b>{sie}</b>
          </p>
          {beste !== undefined && (
            <p class="beste">
              Stärkster Spieler: <b class={`team${beste.team}`}>{beste.ich ? 'Du' : beste.name}</b> mit {beste.aus} Ausgeschalteten und {beste.schaden} Schaden
            </p>
          )}
        </header>
        <div class="tafeln">
          <TeamTafel eigen ende />
          <TeamTafel eigen={false} ende />
        </div>
        <Rundenverlauf />
        <Geldverlauf />
        <nav>
          <Knopf art="haupt" autoFokus beiKlick={p.nochmal}>
            Noch ein Match
          </Knopf>
          <Knopf beiKlick={p.zurueck}>Zum Hauptmenü</Knopf>
        </nav>
      </div>
    </main>
  );
}
