import { useEffect, useRef } from 'preact/hooks';
import { einstellungen } from '../einstellungen.ts';
import { MatchHud } from './match.tsx';
import { WaffenZeichen, Zeichen } from './symbole.tsx';
import { abschuesse, hud, imSpiel, kaufOffen, leistung, schadensRichtungen, trefferZeichen } from './zustand.ts';

/** Größe des Fadenkreuzes in jedem Bild anpassen, ohne die Oberfläche neu aufzubauen. */
let kreuzElement: HTMLElement | null = null;
export function setzeKreuzLuecke(punkte: number, sichtbar: boolean): void {
  if (kreuzElement === null) return;
  kreuzElement.style.setProperty('--weit', `${punkte.toFixed(1)}px`);
  kreuzElement.style.opacity = sichtbar ? '1' : '0';
}

export function Fadenkreuz(p: { vorschau?: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (p.vorschau === true) return;
    kreuzElement = el.current;
    return () => {
      kreuzElement = null;
    };
  }, []);
  const f = einstellungen.value.fadenkreuz;
  const stil = {
    '--farbe': f.farbe,
    '--laenge': `${f.laenge}px`,
    '--dicke': `${f.dicke}px`,
    '--luecke': `${f.luecke}px`,
    '--deck': f.deckkraft,
  } as Record<string, string | number>;
  return (
    <div ref={el} class={`kreuz${f.umriss ? ' umriss' : ''}`} style={stil} aria-hidden="true">
      {f.laenge > 0 && (
        <>
          {!f.ohneOben && <i class="oben" />}
          <i class="unten" />
          <i class="links" />
          <i class="rechts" />
        </>
      )}
      {f.punkt && <i class="punkt" />}
    </div>
  );
}

function Trefferzeichen() {
  const t = trefferZeichen.value;
  if (t === null) return null;
  return (
    <svg key={t.id} class={`treffer ${t.art}`} viewBox="-20 -20 40 40" aria-hidden="true">
      <path d="M-13-13-6-6M13-13 6-6M-13 13-6 6M13 13 6 6" />
      {t.art === 'aus' && <circle r="16" />}
    </svg>
  );
}

function Schadensrichtung() {
  return (
    <>
      {schadensRichtungen.value.map((r) => (
        <svg key={r.id} class="richtung" viewBox="-100 -100 200 200" style={{ transform: `translate(-50%, -50%) rotate(${r.winkel}rad)`, '--staerke': r.staerke } as Record<string, string | number>} aria-hidden="true">
          <path d="M-26-84Q0-94 26-84L20-79Q0-87-20-79Z" />
        </svg>
      ))}
    </>
  );
}

/** Lebenspunkte und Rüstung: eine Leitung, die mit den Punkten kürzer wird. */
function Zustand() {
  const lp = hud.lp.value;
  const r = hud.ruestung.value;
  const knapp = lp <= 25;
  return (
    <div class={`zustand${knapp ? ' knapp' : ''}`}>
      <div class="lp">
        <svg viewBox="0 0 24 24" class="zeichen" aria-hidden="true">
          <path d="M13 2 5 13.5h5.6L9.8 22 19 9.8h-6z" />
        </svg>
        <b>{lp}</b>
        <span class="nur-vorleser">Lebenspunkte</span>
      </div>
      <svg class="leitung" viewBox="0 0 220 22" aria-hidden="true">
        <path class="grund" d="M2 4H150L166 18H218" pathLength="100" />
        <path class="strom" d="M2 4H150L166 18H218" pathLength="100" style={{ strokeDasharray: `${lp} 200` }} />
        <circle cx="2" cy="4" r="2.2" />
      </svg>
      <div class={`ruestung${r === 0 ? ' leer' : ''}`}>
        <svg viewBox="0 0 24 24" class="zeichen" aria-hidden="true">
          {hud.helm.value ? <path d="M12 2c4.4 0 7 2.7 7 6.4V11H5V8.400C5 4.700 7.600 2 12 2zM6.500 13h11l-1 3h-9zM8.500 18h7l-1 3.500h-5z" /> : <path d="M6 5h12v3H6zM5 10h14v3H5zM6 15h12v3H6zM9 20h6v2H9z" />}
        </svg>
        <b>{r}</b>
        <span class="nur-vorleser">Rüstung{hud.helm.value ? ' mit Helm' : ''}</span>
      </div>
    </div>
  );
}

function Munition() {
  const n = hud.magazin.value;
  const voll = hud.magazinGroesse.value;
  if (hud.waffe.value === '') return null;
  const knapp = voll > 0 && n <= Math.ceil(voll * 0.25);
  return (
    <div class={`munition${knapp ? ' knapp' : ''}${hud.laedt.value ? ' laedt' : ''}`}>
      <div class="waffenname">{hud.waffe.value}</div>
      {voll > 0 && (
        <>
          <div class="zahl">
            <b>{n}</b>
            <span>{hud.unendlich.value ? '∞' : hud.reserve.value}</span>
          </div>
          <div class="patronen" aria-hidden="true">
            {voll <= 30 ? Array.from({ length: voll }, (_, i) => <i key={i} class={i < n ? 'da' : ''} />) : <i class="balken" style={{ '--voll': n / voll } as Record<string, number>} />}
          </div>
        </>
      )}
    </div>
  );
}

function Plaetze() {
  return (
    <ol class="plaetze">
      {hud.plaetze.value.map((p) => (
        <li key={p.platz} class={p.aktiv ? 'aktiv' : ''}>
          <span>{p.platz + 1}</span>
          {p.name}
        </li>
      ))}
    </ol>
  );
}

function Abschussliste() {
  return (
    <ul class="abschuesse" aria-live="polite">
      {abschuesse.value.map((a) => (
        <li key={a.id} class={a.ich ? 'ich' : ''}>
          {a.taeter !== '' && <b class={`team${a.taeterTeam}`}>{a.taeter}</b>}
          {a.helfer !== '' && (
            <>
              <span class="plus">+</span>
              <b class={`team${a.taeterTeam}`}>{a.helfer}</b>
            </>
          )}
          <span class="mit">
            {a.durchWand && <Zeichen art="wand" />}
            {a.waffenId === '' ? a.waffe : <WaffenZeichen id={a.waffenId} />}
            {a.kopf && <Zeichen art="kopf" />}
            <span class="nur-vorleser">
              {a.waffe}
              {a.durchWand ? ', durch die Wand' : ''}
              {a.kopf ? ', Kopftreffer' : ''}
            </span>
          </span>
          <b class={`team${a.opferTeam}`}>{a.opfer}</b>
        </li>
      ))}
    </ul>
  );
}

function Zielfernrohr() {
  if (hud.zoom.value === 0) return null;
  return (
    <div class={`fernrohr${hud.zoomBereit.value ? ' bereit' : ''}`} aria-hidden="true">
      <svg viewBox="-500 -500 1000 1000">
        <circle class="fassung" r="470" />
        <path class="faden" d="M-470 0H-26M26 0H470M0 26V470M0-470V-26" />
        <path class="marken" d="M-120-7V7M-60-7V7M60-7V7M120-7V7M-7 60H7M-7 120H7M-7 180H7" />
        <path class="balken" d="M-470 0H-250M250 0H470M0 250V470" />
        <circle class="mitte" r="1.6" />
      </svg>
    </div>
  );
}

function LeistungsAnzeige() {
  const l = leistung.value;
  if (l === null || !einstellungen.value.leistungZeigen) return null;
  return (
    <dl class="leistung">
      <dt>Bilder/s</dt>
      <dd>{Math.round(l.fps)}</dd>
      <dt>Bildzeit</dt>
      <dd>{l.bildzeit.toFixed(1)} ms</dd>
      <dt>1 % langsamste</dt>
      <dd>{l.schlimmste.toFixed(1)} ms</dd>
      <dt>CPU</dt>
      <dd>{l.rechenzeit.toFixed(1)} ms</dd>
      <dt>GPU</dt>
      <dd>{l.gpu === null ? '–' : `${l.gpu.toFixed(1)} ms`}</dd>
      <dt>Aufrufe</dt>
      <dd>{l.aufrufe}</dd>
      <dt>Dreiecke</dt>
      <dd>{Math.round(l.dreiecke / 1000)} Tsd.</dd>
      <dt>Ping</dt>
      <dd>{Math.round(l.ping)} ms</dd>
      <dt>Technik</dt>
      <dd>{l.technik}</dd>
      <dt>Auflösung</dt>
      <dd>{l.aufloesung}</dd>
    </dl>
  );
}

export function Hud() {
  return (
    <div class={`hud${imSpiel.value ? '' : kaufOffen.value ? ' einkauf' : ' pause'}`}>
      <Zielfernrohr />
      {hud.lebt.value && hud.zoom.value === 0 && hud.klasse.value !== 'praezision' && <Fadenkreuz />}
      <Trefferzeichen />
      <Schadensrichtung />
      {hud.lebt.value && <Zustand />}
      {hud.lebt.value && <Munition />}
      {hud.lebt.value && <Plaetze />}
      <Abschussliste />
      <MatchHud />
      <LeistungsAnzeige />
    </div>
  );
}
