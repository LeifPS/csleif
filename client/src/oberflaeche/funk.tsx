import { FUNK_SPRUECHE } from './funkrad.ts';
import { funk, funkrad } from './zustand.ts';

/** Fünf Leitungen aus der Mitte. Die gewählte steht unter Strom. */
export function Funkrad() {
  const r = funkrad.value;
  if (r === null) return null;
  return (
    <div class="funkrad" role="menu" aria-label="Funkspruch">
      <svg viewBox="-200 -160 400 320" aria-hidden="true">
        {FUNK_SPRUECHE.map((s, i) => {
          const w = (i / FUNK_SPRUECHE.length) * 2 * Math.PI;
          const sx = Math.sin(w);
          const cy = -Math.cos(w);
          return (
            <g key={s.was} class={r.wahl === i ? 'an' : ''}>
              <path d={`M${(sx * 24).toFixed(1)} ${(cy * 24).toFixed(1)}L${(sx * 92).toFixed(1)} ${(cy * 92).toFixed(1)}`} pathLength="100" />
              <circle cx={(sx * 98).toFixed(1)} cy={(cy * 98).toFixed(1)} r="6" />
            </g>
          );
        })}
        <circle class="mitte" r="17" />
      </svg>
      {FUNK_SPRUECHE.map((s, i) => (
        <span key={s.was} class={`sektor s${i}${r.wahl === i ? ' an' : ''}`} role="menuitem">
          <kbd>{i + 1}</kbd> {s.text}
        </span>
      ))}
    </div>
  );
}

/** Funk des eigenen Teams über der Minikarte. */
export function Teamfunk() {
  return (
    <div class="teamfunk" role="log" aria-label="Teamfunk">
      {funk.value.map((f) => (
        <p key={f.id} class={f.warnung ? 'warnung' : ''}>
          <b class={`team${f.team}`}>{f.name}</b> {f.text}
        </p>
      ))}
    </div>
  );
}
