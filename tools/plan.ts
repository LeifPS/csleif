/**
 * Zeichnet den Grundriss jeder Karte aus ihrem Navigationsnetz: `npm run plan`, nach jeder Änderung an einer Karte.
 * Schreibt client/erzeugt/plaene/<karte>.json für die Minikarte und docs/karten/<karte>.svg als Skizze.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import type { Plan } from '../client/src/oberflaeche/plan.ts';
import { KARTEN, ladeKarte } from '../shared/karten/index.ts';
import type { Karte } from '../shared/karten/karte.ts';
import { ladeNavNetz } from '../shared/nav/index.ts';
import type { NavFlaeche, NavNetz } from '../shared/nav/netz.ts';
import { TEAM_NETZWACHT, TEAM_NULLPHASE } from '../shared/sim/spieler.ts';
import { ecken, flaeche, konturen, vereinfache } from './form/raster.ts';

/** Felder je Meter. */
const FEIN = 5;
/** Das Netz hält Abstand zu Wänden. So viel kommt für den Plan wieder dazu, in Metern. */
const DAZU = 0.38;
const TEMPO = 5.6;

/** Trennhöhen zwischen den Stockwerken einer Karte. Rampen und Treppen gehören zu beiden Seiten. */
const STOCKWERKE: Record<string, readonly number[]> = { talsperre: [2, 6] };

function baue(k: Karte, n: NavNetz): Plan {
  const x0 = Math.floor(Math.min(...n.flaechen.map((f) => f.x0))) - 1;
  const z0 = Math.floor(Math.min(...n.flaechen.map((f) => f.z0))) - 1;
  const b = Math.ceil(Math.max(...n.flaechen.map((f) => f.x1))) + 1 - x0;
  const t = Math.ceil(Math.max(...n.flaechen.map((f) => f.z1))) + 1 - z0;
  const grenzen = [-Infinity, ...(STOCKWERKE[k.id] ?? []), Infinity];
  const stockwerke = grenzen.slice(1).map((bis, i) => {
    const von = grenzen[i]!;
    const drin = n.flaechen.filter((f) => Math.max(...f.y) > von && Math.min(...f.y) <= bis);
    const bild = new Uint8Array(b * FEIN * t * FEIN);
    for (const f of drin) {
      const rechts = Math.round((f.x1 + DAZU - x0) * FEIN);
      const unten = Math.round((f.z1 + DAZU - z0) * FEIN);
      for (let j = Math.round((f.z0 - DAZU - z0) * FEIN); j < unten; j++) for (let i = Math.round((f.x0 - DAZU - x0) * FEIN); i < rechts; i++) bild[j * b * FEIN + i] = 1;
    }
    const d = konturen(bild, b * FEIN, t * FEIN)
      .filter((w) => flaeche(w) > FEIN * FEIN * 0.4)
      .map((w) => vereinfache(ecken(w), 0.8))
      .filter((w) => w.length > 2)
      .map((w) => `M${w.map(([x, z]) => `${Math.round((x / FEIN) * 10)} ${Math.round((z / FEIN) * 10)}`).join('L')}Z`)
      .join('');
    return { bis: Number.isFinite(bis) ? bis : 999, d };
  });
  return { x: x0, z: z0, b, t, stockwerke };
}

const mitte = (f: NavFlaeche): [number, number] => [(f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2];

function skizze(k: Karte, n: NavNetz, p: Plan): string {
  const X = (x: number): string => ((x - p.x) * 10).toFixed(0);
  const Z = (z: number): string => ((z - p.z) * 10).toFixed(0);
  const farben = ['#1d3049', '#35577d', '#6f8fb3'];
  const start = (team: number): { x: number; z: number; f: number } => {
    const s = k.starts.filter((q) => q.team === team)[2]!;
    return { x: s.pos[0], z: s.pos[2], f: n.flaecheBei(...s.pos) };
  };
  const knoten = k.knoten.map((q) => ({ q, f: n.flaecheBei((q.min[0] + q.max[0]) / 2, q.min[1], (q.min[2] + q.max[2]) / 2) }));
  let wege = '';
  for (const [team, farbe, versatz] of [
    [TEAM_NULLPHASE, '#ff2f92', -6],
    [TEAM_NETZWACHT, '#1fe0cf', 6],
  ] as const) {
    const s = start(team);
    for (const { f } of knoten) {
      const [zx, zz] = mitte(n.flaechen[f]!);
      const pfad = n.suchePfad(s.f, f, s.x, s.z, zx, zz);
      if (pfad === null) continue;
      const punkte = [[s.x, s.z] as const, ...n.glaette(pfad, s.x, s.z, zx, zz, f).map((e) => [e.x, e.z] as const)];
      const zeit = n.entfernungen(s.f, s.x, s.z)[f]! / TEMPO;
      wege += `<path d="M${punkte.map(([x, z]) => `${Number(X(x)) + versatz} ${Number(Z(z)) + versatz}`).join('L')}" fill="none" stroke="${farbe}" stroke-width="5" stroke-linejoin="round" stroke-dasharray="16 9"/>`;
      wege += `<text x="${Number(X(zx)) + (team === TEAM_NULLPHASE ? -52 : 52)}" y="${Number(Z(zz)) + 42}" fill="${farbe}" font-size="24" text-anchor="middle">${zeit.toFixed(1).replace('.', ',')} s</text>`;
    }
  }
  // Bereiche liegen übereinander. Wo schon ein Name steht, rückt der nächste nach unten.
  const belegt = k.knoten.map((q) => ({ x: Number(X((q.min[0] + q.max[0]) / 2)), y: Number(Z(q.max[2])) - 14, b: 150, h: 36 }));
  const namen = [...k.zonen]
    .sort((a, c) => c.min[1] - a.min[1])
    .map((z) => {
      const h = Math.min(22, Math.max(14, ((z.max[0] - z.min[0]) * 10) / (z.name.length * 0.56)));
      const b = z.name.length * h * 0.5;
      const x = Number(X((z.min[0] + z.max[0]) / 2));
      let y = Number(Z((z.min[2] + z.max[2]) / 2));
      while (belegt.some((q) => Math.abs(q.x - x) < (q.b + b) / 2 + 4 && Math.abs(q.y - y) < (q.h + h) / 2 + 1)) y += 4;
      belegt.push({ x, y, b, h });
      const stock = p.stockwerke.findIndex((s) => z.min[1] + 1 <= s.bis);
      return `<text x="${x}" y="${y}" font-size="${h.toFixed(0)}" text-anchor="middle" fill="${['#9fb1c6', '#c9d8e8', '#ffffff'][stock]}">${z.name}</text>`;
    })
    .join('');
  const starts = k.starts.map((s) => `<circle cx="${X(s.pos[0])}" cy="${Z(s.pos[2])}" r="5" fill="${s.team === TEAM_NULLPHASE ? '#ff2f92' : '#1fe0cf'}"/>`).join('');
  const orte = k.knoten
    .map((q) => `<rect x="${X(q.min[0])}" y="${Z(q.min[2])}" width="${(q.max[0] - q.min[0]) * 10}" height="${(q.max[2] - q.min[2]) * 10}" fill="#ffb45e" fill-opacity=".2" stroke="#ffb45e" stroke-width="3"/><text x="${X((q.min[0] + q.max[0]) / 2)}" y="${Number(Z(q.max[2])) - 10}" fill="#ffb45e" font-size="44" font-weight="700" text-anchor="middle">${q.id}</text>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${p.b * 10} ${p.t * 10}" font-family="Barlow Condensed, Arial Narrow, sans-serif">
<title>${k.name}: Grundriss, Norden oben. Dunkel ist unten, hell ist oben.</title>
<rect width="100%" height="100%" fill="#0b121d"/>
${p.stockwerke.map((s, i) => `<path d="${s.d}" fill="${farben[i]}" fill-opacity="${i === 0 ? 1 : 0.86}" stroke="#0b121d" stroke-width="3" fill-rule="evenodd"/>`).join('\n')}
${orte}
<g stroke="#0b121d" stroke-width="5" paint-order="stroke">${namen}</g>
${starts}
<g stroke-linecap="round">${wege}</g>
</svg>
`;
}

const PLAENE = new URL('../client/erzeugt/plaene/', import.meta.url);
const SKIZZEN = new URL('../docs/karten/', import.meta.url);
mkdirSync(PLAENE, { recursive: true });
mkdirSync(SKIZZEN, { recursive: true });
for (const id of KARTEN) {
  if (id === 'schiessstand') continue;
  const k = ladeKarte(id);
  const n = ladeNavNetz(id);
  const p = baue(k, n);
  const text = JSON.stringify(p);
  writeFileSync(new URL(`${id}.json`, PLAENE), `${text}\n`);
  writeFileSync(new URL(`${id}.svg`, SKIZZEN), skizze(k, n, p));
  console.log(`${id}: ${p.b} × ${p.t} m, ${p.stockwerke.length} Stockwerke, ${(text.length / 1024).toFixed(1)} KB`);
}
