import { useEffect, useRef } from 'preact/hooks';
import { GRUND_AUS, GRUND_ENTLADEN, GRUND_HOCH } from '../../../shared/sim/modi/match.ts';
import { PH_KAUF, PH_NACHSPIEL, PH_RUNDE, PH_SCHARF } from '../../../shared/sim/einsatz.ts';
import { KEINE_WAFFE } from '../../../shared/daten/daten.ts';
import { einstellungen } from '../einstellungen.ts';
import { tastenName } from '../tasten.ts';
import { Funkrad, Teamfunk } from './funk.tsx';
import { Minikarte } from './minikarte.tsx';
import { WaffenZeichen, Zeichen, watt } from './symbole.tsx';
import { funkrad, hud, imSpiel, kaufOffen, match as m, punkteOffen, spielDaten, type MatchZeile } from './zustand.ts';

const NAMEN = ['', 'Nullphase', 'Netzwacht'];

/** Fortschritt beim Anschließen und Entladen, in jedem Bild neu und deshalb am Aufbau vorbei gesetzt. */
let einsatzElement: SVGPathElement | null = null;
export function setzeEinsatz(anteil: number): void {
  if (einsatzElement !== null) einsatzElement.style.strokeDasharray = `${(anteil * 100).toFixed(1)} 200`;
}

/** Eine Schmelzsicherung je Spieler. Wer ausgeschaltet ist, dessen Draht ist durchgebrannt. */
function Sicherung(p: { z: MatchZeile }) {
  const z = p.z;
  const voll = z.lebt ? (z.offen ? z.lp / 100 : 1) : 0;
  return (
    <li class={`${z.lebt ? '' : 'durch'}${z.ich ? ' ich' : ''}`} title={z.name}>
      <svg viewBox="0 0 14 30" aria-hidden="true">
        <path class="kappe" d="M2 0H12V4H2ZM2 26H12V30H2Z" />
        <rect class="glas" x="3" y="5.500" width="8" height="19" />
        {z.lebt ? <rect class="glut" x="3" y={5.5 + 19 * (1 - voll)} width="8" height={19 * voll} /> : <path class="draht" d="M7 5.500V11L4.500 13M7 24.500V19L9.500 17" />}
      </svg>
      {z.ueberlader && <i class="traegt" />}
      <span class="nur-vorleser">
        {z.name}, {z.lebt ? 'im Spiel' : 'ausgeschaltet'}
      </span>
    </li>
  );
}

function Uhr() {
  const s = m.sekunden.value;
  const ph = m.phase.value;
  const n = m.scharf.value;
  if (ph === PH_SCHARF && n !== null) {
    return (
      <div class="uhr laeuft">
        <span key={m.puls.value} class="puls">
          <Zeichen art="blitz" />
        </span>
        <small>Überlader an {n}</small>
      </div>
    );
  }
  return (
    <div class={`uhr${ph === PH_RUNDE && s <= 10 ? ' knapp' : ''}`}>
      <b>
        {Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}
      </b>
      <small>{ph === PH_KAUF ? 'Kaufphase' : ph === PH_NACHSPIEL ? 'Rundenende' : `Runde ${m.runde.value}`}</small>
    </div>
  );
}

function Kopfleiste() {
  const team = m.team.value;
  const eigene = m.zeilen.value.filter((z) => z.team === team);
  const andere = m.zeilen.value.filter((z) => z.team !== team);
  const [wir, sie] = m.punkte.value;
  return (
    <header class="kopfleiste">
      <div class={`haelfte team${team}`}>
        <ol>
          {eigene.map((z) => (
            <Sicherung key={z.nr} z={z} />
          ))}
        </ol>
        <b class="punkte">{wir}</b>
      </div>
      <Uhr />
      <div class={`haelfte rechts team${3 - team}`}>
        <b class="punkte">{sie}</b>
        <ol>
          {andere.map((z) => (
            <Sicherung key={z.nr} z={z} />
          ))}
        </ol>
      </div>
      <svg class="schiene" viewBox="0 0 600 14" preserveAspectRatio="none" aria-hidden="true">
        <path class={`team${team}`} d="M0 2H208L220 12H262" />
        <path class={`team${3 - team}`} d="M600 2H392L380 12H338" />
      </svg>
    </header>
  );
}

function Geld() {
  const a = m.geldAenderung.value;
  return (
    <div class="geld">
      <span class="bereich">{m.bereich.value}</span>
      <b>{watt(m.geld.value)}</b>
      {a !== null && (
        <span key={a.id} class={a.betrag > 0 ? 'mehr' : 'weniger'}>
          {a.betrag > 0 ? '+' : '−'}
          {watt(Math.abs(a.betrag))}
        </span>
      )}
      {m.zange.value && (
        <span class="traegt-zange" title="Entladezange">
          <Zeichen art="zange" />
          <span class="nur-vorleser">Entladezange dabei</span>
        </span>
      )}
    </div>
  );
}

function Ansage() {
  const a = m.ansage.value;
  if (a === null) return null;
  return (
    <div key={a.id} class={`ansage ${a.art} team${a.team}`} role="status">
      <h2>{a.titel}</h2>
      <svg viewBox="0 0 600 16" aria-hidden="true">
        <path d="M0 3H250L262 13H338L350 3H600" pathLength="100" />
      </svg>
      <p>{a.text}</p>
      {a.bester !== null && (
        <p class="bester">
          <b class={`team${a.bester.team}`}>{a.bester.name}</b> {a.bester.text}
        </p>
      )}
    </div>
  );
}

function Tipp() {
  const t = m.tipp.value;
  const e = m.einsatz.value;
  const el = useRef<SVGPathElement>(null);
  useEffect(() => {
    einsatzElement = el.current;
  }, [e]);
  if (e !== null) {
    return (
      <div class="einsatz">
        <span>{e === 'anschliessen' ? 'Wird angeschlossen' : m.zange.value ? 'Wird mit der Zange entladen' : 'Wird entladen'}</span>
        <svg viewBox="0 0 300 20" aria-hidden="true">
          <path d="M4 4H196L208 16H296" pathLength="100" />
          <path ref={el} class="strom" d="M4 4H196L208 16H296" pathLength="100" style={{ strokeDasharray: '0 200' }} />
          <circle cx="4" cy="4" r="3" />
          <circle cx="296" cy="16" r="3" />
        </svg>
      </div>
    );
  }
  if (t === null || kaufOffen.value || funkrad.value !== null) return null;
  const taste = einstellungen.value.tasten[t.aktion][0];
  return (
    <p class="tipp">
      {taste !== undefined && <kbd>{tastenName(taste)}</kbd>} {t.text}
    </p>
  );
}

function Begleitet() {
  if (hud.lebt.value) return null;
  const z = m.zeilen.value.find((x) => x.nr === m.begleitet.value);
  const t = einstellungen.value.tasten;
  return (
    <div class="begleitet">
      {z === undefined ? (
        <p>Du bist ausgeschaltet</p>
      ) : (
        <>
          <p>
            Du begleitest <b class={`team${z.team}`}>{z.name}</b>
          </p>
          <p class="werte">
            <Zeichen art="blitz" />
            {z.lp}
            <Zeichen art={z.helm ? 'helm' : 'weste'} />
            {z.ruestung}
            {waffeVon(z) !== null && <WaffenZeichen id={waffeVon(z)!} />}
          </p>
          <p class="wechsel">
            <kbd>{tastenName(t.feuer[0] ?? '')}</kbd> wechseln
          </p>
        </>
      )}
    </div>
  );
}

function waffeVon(z: MatchZeile): string | null {
  const nr = z.prim !== KEINE_WAFFE ? z.prim : z.sek;
  return spielDaten.value?.waffen[nr]?.id ?? null;
}

/** Wie jede Runde ausging, als Knoten auf einer Leitung. */
export function Rundenverlauf() {
  const v = m.verlauf.value;
  const r = spielDaten.value?.regeln;
  if (r === undefined) return null;
  const zahl = Math.max(2 * r.halbzeit, v.length);
  return (
    <ol class="rundenverlauf" aria-label="Rundenverlauf">
      {Array.from({ length: zahl }, (_, i) => {
        const e = v[i];
        const text = e === undefined ? 'noch offen' : `${e.gewonnen ? 'gewonnen' : 'verloren'} als ${NAMEN[e.gewonnen ? e.team : 3 - e.team]}, ${e.grund === GRUND_AUS ? 'alle ausgeschaltet' : e.grund === GRUND_HOCH ? 'Überlader hochgegangen' : e.grund === GRUND_ENTLADEN ? 'Überlader entladen' : 'Zeit abgelaufen'}`;
        return (
          <li key={i} class={`${e === undefined ? 'offen' : `team${e.team} ${e.gewonnen ? 'oben' : 'unten'}`}${i === r.halbzeit ? ' halbzeit' : ''}`} title={`Runde ${i + 1}: ${text}`}>
            <svg viewBox="0 0 20 20" aria-hidden="true">
              {e === undefined ? (
                <circle r="2.500" cx="10" cy="10" />
              ) : e.grund === GRUND_AUS ? (
                <path d="M4 4 16 16M16 4 4 16" />
              ) : e.grund === GRUND_HOCH ? (
                <path class="flaeche" d="M11 1 4 11.500h5L8 19l8-10.500h-5z" />
              ) : e.grund === GRUND_ENTLADEN ? (
                <path d="M3 10.500 8 15.500 17 5" />
              ) : (
                <path d="M10 3A7 7 0 1 0 10 17 7 7 0 1 0 10 3M10 6V10.500L13 12.500" />
              )}
            </svg>
            <span class="nur-vorleser">
              Runde {i + 1}: {text}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

const quote = (a: number, b: number): string => (b === 0 ? '–' : `${Math.round((100 * a) / b)}\u202f%`);

/** Tabelle eines Teams. Am Ende des Matches kommen Treffer- und Kopfquote dazu. */
export function TeamTafel(p: { eigen: boolean; ende?: boolean }) {
  const team = p.eigen ? m.team.value : 3 - m.team.value;
  const zeilen = m.zeilen.value.filter((z) => z.team === team).sort((a, b) => b.aus - a.aus || b.schaden - a.schaden);
  const mitGeld = p.eigen && p.ende !== true;
  const waffen = spielDaten.value?.waffen;
  return (
    <table class={`teamtafel team${team}`}>
      <thead>
        <tr>
          <th scope="col" class="wer">
            {NAMEN[team]} <b>{m.punkte.value[p.eigen ? 0 : 1]}</b>
          </th>
          {p.ende !== true && <th scope="col">{p.eigen ? 'Waffe' : ''}</th>}
          <th scope="col">Aus</th>
          <th scope="col">Hilfen</th>
          <th scope="col">Tode</th>
          <th scope="col">Schaden</th>
          {p.ende === true && <th scope="col">Treffer</th>}
          {p.ende === true && <th scope="col">Kopf</th>}
          {p.ende !== true && <th scope="col">{mitGeld ? 'Geld' : ''}</th>}
        </tr>
      </thead>
      <tbody>
        {zeilen.map((z) => {
          const nr = z.prim !== KEINE_WAFFE ? z.prim : z.sek;
          return (
            <tr key={z.nr} class={`${z.ich ? 'ich' : ''}${z.lebt || p.ende === true ? '' : ' aus'}`}>
              <th scope="row" class="wer">
                {z.name}
                {z.ueberlader && p.ende !== true && <em>Überlader</em>}
                {z.entladezange && p.ende !== true && <em>Zange</em>}
                {!z.verbunden && !z.istBot && <em>getrennt</em>}
              </th>
              {p.ende !== true && <td class="waffe">{z.offen && nr !== KEINE_WAFFE && waffen !== undefined ? <WaffenZeichen id={waffen[nr]!.id} /> : null}</td>}
              <td>{z.aus}</td>
              <td>{z.hilfen}</td>
              <td>{z.tode}</td>
              <td>{z.schaden}</td>
              {p.ende === true && <td>{quote(z.treffer, z.schuesse)}</td>}
              {p.ende === true && <td>{quote(z.kopftreffer, z.treffer)}</td>}
              {p.ende !== true && <td class="betrag">{mitGeld ? watt(z.geld) : ''}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Punktetafel() {
  if (!punkteOffen.value) return null;
  return (
    <div class="punktetafel">
      <TeamTafel eigen />
      <Rundenverlauf />
      <TeamTafel eigen={false} />
    </div>
  );
}

export function MatchHud() {
  if (!m.an.value || m.phase.value > PH_NACHSPIEL) return null;
  return (
    <>
      <Kopfleiste />
      <Minikarte />
      <Teamfunk />
      <Funkrad />
      {hud.lebt.value && <Geld />}
      {!punkteOffen.value && !kaufOffen.value && imSpiel.value && <Ansage />}
      {imSpiel.value && !punkteOffen.value && <Tipp />}
      <Begleitet />
      <Punktetafel />
    </>
  );
}
