import { signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { GRAD_JE_SCHRITT, STANDARD_FADENKREUZ, STANDARD_TASTEN, aendere, einstellungen, type Aktion, type Fadenkreuz as KreuzWahl } from '../einstellungen.ts';
import { tastenName } from '../tasten.ts';
import { Fadenkreuz } from './hud.tsx';
import { Knopf, Regler, Schalter, Wahl } from './teile.tsx';

const REITER = [
  ['steuerung', 'Steuerung'],
  ['tasten', 'Tasten'],
  ['fadenkreuz', 'Fadenkreuz'],
  ['grafik', 'Grafik'],
  ['ton', 'Ton'],
] as const;
const reiter = signal<(typeof REITER)[number][0]>('steuerung');

const GRUPPEN: readonly (readonly [string, readonly (readonly [Aktion, string])[]])[] = [
  [
    'Bewegung',
    [
      ['vor', 'Vorwärts'],
      ['zurueck', 'Rückwärts'],
      ['links', 'Links'],
      ['rechts', 'Rechts'],
      ['sprung', 'Springen'],
      ['ducken', 'Ducken'],
      ['schleichen', 'Leise gehen'],
    ],
  ],
  [
    'Waffen',
    [
      ['feuer', 'Schießen'],
      ['zweit', 'Zielfernrohr'],
      ['nachladen', 'Nachladen'],
      ['ansehen', 'Waffe ansehen'],
      ['primaer', 'Hauptwaffe'],
      ['sekundaer', 'Pistole'],
      ['nahkampf', 'Isolierzange'],
      ['letzteWaffe', 'Letzte Waffe'],
      ['waffeVor', 'Vorige Waffe'],
      ['waffeZurueck', 'Nächste Waffe'],
    ],
  ],
  [
    'Match',
    [
      ['benutzen', 'Aufheben, anschließen, entladen'],
      ['ablegen', 'Waffe fallen lassen'],
      ['ueberlader', 'Überlader nehmen'],
      ['kaufen', 'Einkaufen'],
      ['punkte', 'Punktetafel'],
    ],
  ],
  [
    'Anzeige',
    [
      ['werkstatt', 'Werkstatt'],
      ['leistung', 'Leistung zeigen'],
    ],
  ],
];

/** Aktion, die gerade auf eine neue Taste wartet. */
const wartet = signal<Aktion | null>(null);

function belege(a: Aktion, code: string): void {
  const t = structuredClone(einstellungen.peek().tasten);
  // Eine Taste gehört immer nur zu einer Aktion.
  for (const k of Object.keys(t) as Aktion[]) t[k] = t[k].filter((c) => c !== code);
  t[a] = [code];
  aendere({ tasten: t });
}

function TastenSeite() {
  useEffect(() => {
    const fertig = (code: string, e: Event): void => {
      if (wartet.peek() === null) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (code !== 'Escape') belege(wartet.peek()!, code);
      // Erst danach zurücksetzen, sonst löst derselbe Klick den Knopf erneut aus.
      setTimeout(() => (wartet.value = null), 0);
    };
    const taste = (e: KeyboardEvent): void => fertig(e.code, e);
    const maus = (e: MouseEvent): void => fertig(`Maus${e.button}`, e);
    const rad = (e: WheelEvent): void => fertig(e.deltaY < 0 ? 'RadHoch' : 'RadRunter', e);
    window.addEventListener('keydown', taste, true);
    window.addEventListener('mousedown', maus, true);
    window.addEventListener('wheel', rad, { capture: true, passive: false });
    return () => {
      wartet.value = null;
      window.removeEventListener('keydown', taste, true);
      window.removeEventListener('mousedown', maus, true);
      window.removeEventListener('wheel', rad, true);
    };
  }, []);
  const t = einstellungen.value.tasten;
  return (
    <>
      {GRUPPEN.map(([name, liste]) => (
        <section key={name}>
          <h3>{name}</h3>
          <div class="belegung">
            {liste.map(([a, text]) => (
              <div key={a}>
                <span>{text}</span>
                <button type="button" class={wartet.value === a ? 'wartet' : ''} onClick={() => (wartet.value = a)}>
                  {wartet.value === a ? 'Taste drücken' : t[a].length === 0 ? 'nicht belegt' : t[a].map(tastenName).join(', ')}
                </button>
              </div>
            ))}
          </div>
        </section>
      ))}
      <p class="erklaerung">Strg eignet sich nicht zum Ducken: Strg und W zusammen schließen im Browser den Tab.</p>
      <Knopf art="klein" beiKlick={() => aendere({ tasten: structuredClone(STANDARD_TASTEN) })}>
        Standard wiederherstellen
      </Knopf>
    </>
  );
}

const FARBEN = ['#c9ff6b', '#ffffff', '#5fe8ff', '#ffd34d', '#ff7ad1', '#ff5a36'];

/** Kurzer Code zum Teilen: feste Reihenfolge, als Base64 ohne Sonderzeichen. */
export function kreuzCode(f: KreuzWahl): string {
  const r = parseInt(f.farbe.slice(1), 16);
  const werte = [1, (r >> 16) & 255, (r >> 8) & 255, r & 255, Math.round(f.laenge * 2), Math.round(f.dicke * 2), Math.round(f.luecke * 2) + 40, Math.round(f.deckkraft * 100), (f.punkt ? 1 : 0) | (f.umriss ? 2 : 0) | (f.dynamisch ? 4 : 0) | (f.ohneOben ? 8 : 0)];
  return `KS-${btoa(String.fromCharCode(...werte)).replaceAll('=', '').replaceAll('+', '-').replaceAll('/', '_')}`;
}

export function liesKreuzCode(code: string): KreuzWahl | null {
  const m = /^\s*KS-([\w-]{12})\s*$/.exec(code);
  if (m === null) return null;
  const roh = atob(m[1]!.replaceAll('-', '+').replaceAll('_', '/'));
  const w = [...roh].map((c) => c.charCodeAt(0));
  if (w.length !== 9 || w[0] !== 1) return null;
  const hex = (n: number): string => n.toString(16).padStart(2, '0');
  return {
    farbe: `#${hex(w[1]!)}${hex(w[2]!)}${hex(w[3]!)}`,
    laenge: Math.min(30, w[4]! / 2),
    dicke: Math.max(1, Math.min(8, w[5]! / 2)),
    luecke: Math.max(-10, Math.min(20, (w[6]! - 40) / 2)),
    deckkraft: Math.max(0.2, Math.min(1, w[7]! / 100)),
    punkt: (w[8]! & 1) !== 0,
    umriss: (w[8]! & 2) !== 0,
    dynamisch: (w[8]! & 4) !== 0,
    ohneOben: (w[8]! & 8) !== 0,
  };
}

const codeHinweis = signal('');

function KreuzSeite() {
  const f = einstellungen.value.fadenkreuz;
  const setze = (teil: Partial<KreuzWahl>): void => aendere({ fadenkreuz: { ...f, ...teil } });
  const feld = useRef<HTMLInputElement>(null);
  return (
    <>
      <div class="kreuzprobe">
        {['#0b1420', '#454c55', '#a56a2c', '#c9d3de'].map((c) => (
          <div key={c} style={{ background: c }}>
            <Fadenkreuz vorschau />
          </div>
        ))}
      </div>
      <div class="farbwahl" role="group" aria-label="Farbe">
        {FARBEN.map((c) => (
          <button key={c} type="button" aria-label={`Farbe ${c}`} aria-pressed={c === f.farbe} style={{ background: c }} onClick={() => setze({ farbe: c })} />
        ))}
        <input type="color" aria-label="Eigene Farbe" value={f.farbe} onInput={(e) => setze({ farbe: e.currentTarget.value })} />
      </div>
      <Regler name="Länge" wert={f.laenge} min={0} max={30} schritt={0.5} beiAenderung={(x) => setze({ laenge: x })} />
      <Regler name="Dicke" wert={f.dicke} min={1} max={8} schritt={0.5} beiAenderung={(x) => setze({ dicke: x })} />
      <Regler name="Lücke" wert={f.luecke} min={-5} max={20} schritt={0.5} beiAenderung={(x) => setze({ luecke: x })} />
      <Regler name="Deckkraft" wert={f.deckkraft} min={0.2} max={1} schritt={0.05} zeige={(x) => `${Math.round(x * 100)} %`} beiAenderung={(x) => setze({ deckkraft: x })} />
      <Schalter name="Punkt in der Mitte" an={f.punkt} beiAenderung={(an) => setze({ punkt: an })} />
      <Schalter name="Dunkler Rand" an={f.umriss} beiAenderung={(an) => setze({ umriss: an })} />
      <Schalter name="Ohne oberen Strich" an={f.ohneOben} beiAenderung={(an) => setze({ ohneOben: an })} />
      <Schalter name="Zeigt die Streuung" hinweis="Die Striche wandern nach außen, wenn du ungenau schießt" an={f.dynamisch} beiAenderung={(an) => setze({ dynamisch: an })} />
      <div class="code">
        <label>
          <span class="name">Code zum Teilen</span>
          <input ref={feld} type="text" spellcheck={false} value={kreuzCode(f)} onFocus={(e) => e.currentTarget.select()} />
        </label>
        <Knopf
          art="klein"
          beiKlick={() => {
            void navigator.clipboard.writeText(kreuzCode(f)).then(
              () => (codeHinweis.value = 'Kopiert.'),
              () => (codeHinweis.value = 'Kopieren ging nicht. Markiere den Code und drücke Strg und C.'),
            );
          }}
        >
          Kopieren
        </Knopf>
        <Knopf
          art="klein"
          beiKlick={() => {
            const neu = liesKreuzCode(feld.current?.value ?? '');
            if (neu === null) codeHinweis.value = 'Dieser Code passt nicht. Er beginnt mit KS-.';
            else {
              aendere({ fadenkreuz: neu });
              codeHinweis.value = 'Übernommen.';
            }
          }}
        >
          Übernehmen
        </Knopf>
        <p role="status">{codeHinweis.value}</p>
      </div>
      <Knopf art="klein" beiKlick={() => aendere({ fadenkreuz: { ...STANDARD_FADENKREUZ } })}>
        Standard wiederherstellen
      </Knopf>
    </>
  );
}

export function Einstellungsfenster(p: { schliesse: () => void }) {
  const e = einstellungen.value;
  const el = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    el.current?.showModal();
  }, []);
  const prozent = (x: number): string => `${Math.round(x * 100)} %`;
  const komma = (x: number): string => x.toFixed(2).replace('.', ',');
  return (
    <dialog ref={el} class="einstellungen" aria-label="Einstellungen" onClose={p.schliesse} onCancel={(x) => wartet.value !== null && x.preventDefault()}>
      <header>
        <h2>Einstellungen</h2>
        <nav>
          {REITER.map(([id, name]) => (
            <button key={id} type="button" aria-pressed={reiter.value === id} onClick={() => (reiter.value = id)}>
              {name}
            </button>
          ))}
        </nav>
      </header>
      <div class="inhalt">
        {reiter.value === 'steuerung' && (
          <>
            <Regler name="Empfindlichkeit" wert={e.empfindlichkeit} min={0.1} max={8} schritt={0.01} zeige={komma} hinweis={`Eine ganze Drehung sind ${Math.round((360 / (e.empfindlichkeit * GRAD_JE_SCHRITT) / 800) * 2.54)} cm bei 800 DPI`} beiAenderung={(x) => aendere({ empfindlichkeit: x })} />
            <Regler name="Empfindlichkeit im Zielfernrohr" wert={e.empfindlichkeitZoom} min={0.2} max={2} schritt={0.01} zeige={komma} hinweis="1 fühlt sich gleich schnell an wie ohne Zielfernrohr" beiAenderung={(x) => aendere({ empfindlichkeitZoom: x })} />
            <Regler name="Sichtfeld" wert={e.sichtfeld} min={80} max={115} schritt={1} zeige={(x) => `${x}°`} hinweis="Waagerecht bei 16:9, breitere Bildschirme zeigen seitlich mehr" beiAenderung={(x) => aendere({ sichtfeld: x })} />
            <Schalter name="Maus senkrecht umkehren" an={e.mausUmkehren} beiAenderung={(an) => aendere({ mausUmkehren: an })} />
            <Schalter name="Ducken umschalten statt halten" an={e.duckenUmschalten} beiAenderung={(an) => aendere({ duckenUmschalten: an })} />
            <Schalter name="Leise gehen umschalten statt halten" an={e.schleichenUmschalten} beiAenderung={(an) => aendere({ schleichenUmschalten: an })} />
          </>
        )}
        {reiter.value === 'tasten' && <TastenSeite />}
        {reiter.value === 'fadenkreuz' && <KreuzSeite />}
        {reiter.value === 'grafik' && (
          <>
            <Wahl
              name="Grafikstufe"
              wert={e.grafik}
              werte={[
                ['niedrig', 'Niedrig'],
                ['mittel', 'Mittel'],
                ['hoch', 'Hoch'],
                ['sehrHoch', 'Sehr hoch'],
              ]}
              beiAenderung={(x) => aendere({ grafik: x })}
            />
            <Regler name="Auflösung" wert={e.aufloesung} min={0.5} max={1} schritt={0.05} zeige={prozent} hinweis="Weniger ist schneller, aber unschärfer" beiAenderung={(x) => aendere({ aufloesung: x })} />
            <Schalter name="Ältere Technik benutzen" hinweis="WebGL2 statt WebGPU, falls das Bild Fehler zeigt" an={e.webgl} beiAenderung={(an) => aendere({ webgl: an })} />
            <Schalter name="Flackern abschwächen" hinweis="Lampen pulsieren bei laufendem Überlader nur leicht" an={e.flackernMildern} beiAenderung={(an) => aendere({ flackernMildern: an })} />
            <Schalter name="Minikarte mitdrehen" hinweis="Sonst liegt der Stausee immer oben" an={e.karteDrehen} beiAenderung={(an) => aendere({ karteDrehen: an })} />
            <Schalter name="Leistung anzeigen" an={e.leistungZeigen} beiAenderung={(an) => aendere({ leistungZeigen: an })} />
          </>
        )}
        {reiter.value === 'ton' && (
          <>
            <Regler name="Gesamt" wert={e.tonGesamt} min={0} max={1} schritt={0.01} zeige={prozent} beiAenderung={(x) => aendere({ tonGesamt: x })} />
            <Regler name="Effekte" wert={e.tonEffekte} min={0} max={1} schritt={0.01} zeige={prozent} beiAenderung={(x) => aendere({ tonEffekte: x })} />
            <Regler name="Musik" wert={e.tonMusik} min={0} max={1} schritt={0.01} zeige={prozent} beiAenderung={(x) => aendere({ tonMusik: x })} />
            <Regler name="Ansagen" wert={e.tonAnsagen} min={0} max={1} schritt={0.01} zeige={prozent} beiAenderung={(x) => aendere({ tonAnsagen: x })} />
          </>
        )}
      </div>
      <footer>
        <Knopf art="haupt" beiKlick={() => el.current?.close()}>
          Fertig
        </Knopf>
      </footer>
    </dialog>
  );
}
