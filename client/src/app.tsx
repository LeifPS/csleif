import { signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { waffenNr } from '../../shared/daten/daten.ts';
import { AS_WAFFE } from '../../shared/sim/modi/schiessstand.ts';
import { Buehne } from './bild/buehne.ts';
import { bildWahl } from './bildwahl.ts';
import { aendere, einstellungen, type Aktion } from './einstellungen.ts';
import { Einstellungsfenster } from './oberflaeche/einstellungen.tsx';
import { Hud } from './oberflaeche/hud.tsx';
import { Knopf } from './oberflaeche/teile.tsx';
import { Werkstatt, werkbank } from './oberflaeche/werkstatt.tsx';
import * as ui from './oberflaeche/zustand.ts';
import { Sitzung, type SitzungsWahl } from './spiel/sitzung.ts';
import { Zeigersperre } from './spiel/zeigersperre.ts';
import { tastenName } from './tasten.ts';

const einstellungenOffen = signal(false);

/** Hält Sitzung, Leinwand und Maus zusammen. Es gibt höchstens ein laufendes Spiel. */
class Ablauf {
  sitzung: Sitzung | null = null;
  huelle: HTMLElement | null = null;
  private sperre: Zeigersperre | null = null;
  private lauf = 0;
  private verluste = 0;
  private grafikFuer = '';

  haengeEin(huelle: HTMLElement): void {
    this.huelle = huelle;
    this.sperre = new Zeigersperre(huelle, (gesperrt) => {
      ui.imSpiel.value = gesperrt;
      const s = this.sitzung;
      if (s === null) return;
      s.eingabe.aktiv = gesperrt;
      s.eingabe.roh = this.sperre?.roh ?? true;
      if (!gesperrt) s.eingabe.lasseAllesLos();
    });
  }

  async starte(wahl: SitzungsWahl): Promise<void> {
    this.beende();
    const lauf = ++this.lauf;
    ui.ansicht.value = 'laden';
    ui.ladeText.value = 'Netz wird hochgefahren';
    ui.ladeAnteil.value = 0.05;
    try {
      const s = new Sitzung(this.huelle!, wahl);
      this.sitzung = s;
      s.eingabe.beiAktion = (a, an) => this.aktion(a, an);
      s.beiEnde = (grund) => {
        if (this.sitzung === s) this.fehler(grund === '' ? 'Die Verbindung ist abgebrochen.' : grund);
      };
      werkbank.schicke = (d) => s.klient.schickeDaten(d);
      werkbank.aktion = (art, a) => s.klient.aktion(art, a);
      await s.aufgenommen;
      if (lauf !== this.lauf) return;
      ui.spielDaten.value = structuredClone(s.klient.daten);
      await this.ladeBuehne(lauf);
      if (lauf !== this.lauf) return;
      ui.ansicht.value = 'spiel';
      document.title = 'Kurzschluss';
    } catch (e) {
      if (lauf === this.lauf) this.fehler(e instanceof Error ? e.message : String(e));
    }
  }

  /** Baut Renderer und Kartenbild. Läuft auch, wenn die Grafikkarte verloren ging oder sich die Grafikstufe ändert. */
  private async ladeBuehne(lauf: number): Promise<void> {
    const s = this.sitzung!;
    const canvas = document.createElement('canvas');
    this.huelle!.replaceChildren(canvas);
    const wahl = bildWahl(einstellungen.peek(), this.verluste > 2 || new URLSearchParams(location.search).has('webgl'));
    this.grafikFuer = JSON.stringify(wahl);
    const b = await Buehne.lade(canvas, s.wahl.karte, s.klient.welt!, wahl, {
      verlust: () => {
        this.verluste++;
        setTimeout(() => void this.ladeNeu(), 400);
      },
      fortschritt: (anteil, text) => {
        ui.ladeAnteil.value = anteil;
        ui.ladeText.value = text;
      },
    });
    if (lauf !== this.lauf) {
      b.raeumeAuf();
      return;
    }
    s.zeige(b);
  }

  private async ladeNeu(): Promise<void> {
    const s = this.sitzung;
    if (s === null) return;
    s.legeAb();
    try {
      await this.ladeBuehne(this.lauf);
    } catch (e) {
      this.fehler(e instanceof Error ? e.message : String(e));
    }
  }

  /** Nach dem Schließen der Einstellungen: Nur wenn sich am Renderer etwas ändert, wird neu gebaut. */
  pruefeGrafik(): void {
    if (this.sitzung === null || ui.ansicht.peek() !== 'spiel') return;
    const wahl = bildWahl(einstellungen.peek(), this.verluste > 2 || new URLSearchParams(location.search).has('webgl'));
    if (JSON.stringify(wahl) !== this.grafikFuer) void this.ladeNeu();
  }

  async holeMaus(): Promise<void> {
    if (this.sperre === null) return;
    ui.sperrHinweis.value = '';
    const f = await this.sperre.hole();
    if (f === null) return;
    ui.sperrHinweis.value =
      f === 'fehlt' || f === 'gesperrt'
        ? 'Dieser Browser gibt die Maus nicht frei. Öffne das Spiel in einem eigenen Tab in Chrome, Edge oder Firefox.'
        : f === 'geste'
          ? 'Klicke noch einmal, damit das Spiel die Maus übernehmen darf.'
          : 'Der Browser braucht nach Escape einen kurzen Moment. Klicke gleich noch einmal.';
  }

  private aktion(a: Aktion, an: boolean): void {
    if (a === 'punkte') ui.punkteOffen.value = an;
    if (!an) return;
    if (a === 'leistung') aendere({ leistungZeigen: !einstellungen.peek().leistungZeigen });
    if (a === 'werkstatt' && this.sitzung?.wahl.entwickler === true) {
      ui.werkstattOffen.value = !ui.werkstattOffen.peek();
      if (ui.werkstattOffen.peek()) this.sperre?.loese();
    }
  }

  private fehler(text: string): void {
    this.beende();
    ui.fehlerText.value = text;
    ui.ansicht.value = 'fehler';
  }

  beende(): void {
    this.lauf++;
    this.sperre?.loese();
    this.sitzung?.beende();
    this.sitzung = null;
    this.huelle?.replaceChildren();
    ui.werkstattOffen.value = false;
    ui.imSpiel.value = false;
    ui.abschuesse.value = [];
    ui.trefferZeichen.value = null;
    for (const z of [ui.stand.schuesse, ui.stand.treffer, ui.stand.kopf, ui.stand.aus]) z.value = 0;
    ui.stand.letzter.value = null;
    ui.stand.stoppzeit.value = null;
  }

  zurueck(): void {
    this.beende();
    ui.ansicht.value = 'menue';
  }
}

export const ablauf = new Ablauf();

function starteSchiessstand(): void {
  void ablauf.starte({ karte: 'schiessstand', modus: 'schiessstand', code: null, entwickler: true, name: einstellungen.peek().name || 'Du' });
}

function Titel() {
  return (
    <h1 class="titel">
      <span>Kurz</span>
      <svg viewBox="0 0 24 40" aria-hidden="true">
        <path d="M16 1 4 22h8L8 39 20 16h-8z" />
      </svg>
      <span>schluss</span>
    </h1>
  );
}

function Startbild() {
  return (
    <main class="start">
      <div class="block">
        <Titel />
        <p class="vorspann">Eine Stadt am Limit. Zwei Knotenpunkte. Ein Überlader.</p>
        <nav>
          <Knopf art="haupt" autoFokus beiKlick={starteSchiessstand} zusatz="Zielen, Rückstoß und Bewegung üben">
            Schießstand
          </Knopf>
          <Knopf beiKlick={() => (einstellungenOffen.value = true)}>Einstellungen</Knopf>
        </nav>
      </div>
    </main>
  );
}

function Ladebild() {
  return (
    <main class="laden" aria-live="polite">
      <p>{ui.ladeText.value}</p>
      <svg viewBox="0 0 400 24" aria-hidden="true">
        <path d="M4 6H262L274 18H396" pathLength="100" />
        <path class="strom" d="M4 6H262L274 18H396" pathLength="100" style={{ strokeDasharray: `${ui.ladeAnteil.value * 100} 200` }} />
        <circle cx="4" cy="6" r="3" />
        <circle cx="396" cy="18" r="3" />
      </svg>
    </main>
  );
}

const HILFE: readonly (readonly [string, readonly Aktion[]])[] = [
  ['Laufen', ['vor', 'links', 'zurueck', 'rechts']],
  ['Leise gehen', ['schleichen']],
  ['Ducken', ['ducken']],
  ['Springen', ['sprung']],
  ['Schießen', ['feuer']],
  ['Zielfernrohr', ['zweit']],
  ['Nachladen', ['nachladen']],
  ['Waffen wechseln', ['primaer', 'sekundaer', 'nahkampf']],
  ['Letzte Waffe', ['letzteWaffe']],
  ['Werkstatt', ['werkstatt']],
  ['Leistung zeigen', ['leistung']],
];

function Pause() {
  if (ui.imSpiel.value) return null;
  const t = einstellungen.value.tasten;
  return (
    <div class="pause">
      <div class="tafel">
        <h2>Schießstand</h2>
        <Knopf art="haupt" autoFokus beiKlick={() => void ablauf.holeMaus()}>
          Weiterspielen
        </Knopf>
        {ui.sperrHinweis.value !== '' && (
          <p class="hinweis" role="alert">
            {ui.sperrHinweis.value}
          </p>
        )}
        <div class="waffenwahl" role="group" aria-label="Waffe nehmen">
          {(ui.spielDaten.value?.waffen ?? [])
            .filter((w) => w.klasse !== 'nahkampf')
            .map((w) => (
              <button key={w.id} type="button" aria-pressed={ui.hud.waffe.value === w.name} onClick={() => werkbank.aktion(AS_WAFFE, waffenNr(w.id))}>
                {w.name}
              </button>
            ))}
        </div>
        <Knopf beiKlick={() => (ui.werkstattOffen.value = !ui.werkstattOffen.value)} zusatz="Bewegung, Rückstoß und Streuung verstellen">
          Werkstatt
        </Knopf>
        <Knopf beiKlick={() => (einstellungenOffen.value = true)}>Einstellungen</Knopf>
        <Knopf beiKlick={() => ablauf.zurueck()}>Zum Hauptmenü</Knopf>
        <dl class="tasten">
          {HILFE.map(([name, aktionen]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>
                {aktionen.map((a) => (
                  <kbd key={a}>{tastenName(t[a][0] ?? '')}</kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

function Spiel() {
  return (
    <>
      <Hud />
      <Pause />
      <Werkstatt />
    </>
  );
}

export function App() {
  const huelle = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ablauf.haengeEin(huelle.current!);
  }, []);
  const a = ui.ansicht.value;
  return (
    <>
      <div ref={huelle} class="leinwand" />
      {a === 'menue' && <Startbild />}
      {a === 'laden' && <Ladebild />}
      {a === 'spiel' && <Spiel />}
      {a === 'fehler' && (
        <main class="start">
          <div class="block" role="alert">
            <h2>Das hat nicht geklappt</h2>
            <p class="vorspann">{ui.fehlerText.value}</p>
            <Knopf art="haupt" autoFokus beiKlick={() => (ui.ansicht.value = 'menue')}>
              Zum Hauptmenü
            </Knopf>
          </div>
        </main>
      )}
      {einstellungenOffen.value && (
        <Einstellungsfenster
          schliesse={() => {
            einstellungenOffen.value = false;
            ablauf.pruefeGrafik();
          }}
        />
      )}
    </>
  );
}
