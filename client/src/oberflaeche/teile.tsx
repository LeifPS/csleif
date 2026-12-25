import type { ComponentChildren } from 'preact';

/** Schaltfläche mit Leitung: Beim Zeigen läuft ein Lichtpunkt über die Linie. */
export function Knopf(p: { children: ComponentChildren; beiKlick: () => void; art?: 'haupt' | 'neben' | 'klein'; zusatz?: string; autoFokus?: boolean; aus?: boolean }) {
  return (
    <button type="button" class={`knopf ${p.art ?? 'neben'}`} onClick={p.beiKlick} autoFocus={p.autoFokus} disabled={p.aus}>
      <span class="text">{p.children}</span>
      {p.zusatz !== undefined && <small>{p.zusatz}</small>}
      {p.art !== 'klein' && (
        <svg class="ader" viewBox="0 0 300 20" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 3H210L226 17H300" pathLength="100" />
          <path class="puls" d="M0 3H210L226 17H300" pathLength="100" />
        </svg>
      )}
    </button>
  );
}

export function Regler(p: { name: string; wert: number; min: number; max: number; schritt: number; zeige?: (w: number) => string; beiAenderung: (w: number) => void; hinweis?: string }) {
  const anteil = (p.wert - p.min) / (p.max - p.min);
  return (
    <label class="regler">
      <span class="name">
        {p.name}
        {p.hinweis !== undefined && <em>{p.hinweis}</em>}
      </span>
      <input type="range" min={p.min} max={p.max} step={p.schritt} value={p.wert} style={{ '--anteil': Math.max(0, Math.min(1, anteil)) } as Record<string, number>} onInput={(e) => p.beiAenderung(Number(e.currentTarget.value))} />
      <output>{p.zeige === undefined ? String(Math.round(p.wert * 1000) / 1000).replace('.', ',') : p.zeige(p.wert)}</output>
    </label>
  );
}

export function Schalter(p: { name: string; an: boolean; beiAenderung: (an: boolean) => void; hinweis?: string }) {
  return (
    <label class="schalter">
      <span class="name">
        {p.name}
        {p.hinweis !== undefined && <em>{p.hinweis}</em>}
      </span>
      <input type="checkbox" checked={p.an} onChange={(e) => p.beiAenderung(e.currentTarget.checked)} />
      <svg viewBox="0 0 56 24" aria-hidden="true">
        <path class="draht" d="M2 12H16M40 12H54" />
        <path class="hebel" d="M16 12H40" />
        <circle cx="16" cy="12" r="3" />
        <circle cx="40" cy="12" r="3" />
      </svg>
    </label>
  );
}

export function Wahl<T extends string>(p: { name: string; wert: T; werte: readonly (readonly [T, string])[]; beiAenderung: (w: T) => void; hinweis?: string }) {
  return (
    <div class="wahl" role="group" aria-label={p.name}>
      <span class="name">
        {p.name}
        {p.hinweis !== undefined && <em>{p.hinweis}</em>}
      </span>
      <div class="felder">
        {p.werte.map(([w, t]) => (
          <button key={w} type="button" aria-pressed={w === p.wert} onClick={() => p.beiAenderung(w)}>
            {t}
          </button>
        ))}
      </div>
    </div>
  );
}
