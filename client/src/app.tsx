import { effect, signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import BOTS from '../../shared/daten/bots.json';
import { waffenNr } from '../../shared/daten/daten.ts';
import { PH_ENDE } from '../../shared/sim/einsatz.ts';
import { AS_WAFFE } from '../../shared/sim/modi/schiessstand.ts';
import { Buehne } from './bild/buehne.ts';
import { bildWahl } from './bildwahl.ts';
import { aendere, einstellungen, type Aktion } from './einstellungen.ts';
import { Einstellungsfenster } from './oberflaeche/einstellungen.tsx';
import { Auswertung } from './oberflaeche/auswertung.tsx';
import { Hud } from './oberflaeche/hud.tsx';
import { Kaufmenue, laden } from './oberflaeche/kaufen.tsx';
import { Knopf, Wahl } from './oberflaeche/teile.tsx';
import { Werkstatt, werkbank } from './oberflaeche/werkstatt.tsx';
import * as ui from './oberflaeche/zustand.ts';
import { Sitzung, type SitzungsWahl } from './spiel/sitzung.ts';
import { Zeigersperre } from './spiel/zeigersperre.ts';
import { TEAM_NETZWACHT, TEAM_NULLPHASE } from '../../shared/sim/spieler.ts';
import { TEAM_NAMEN } from './spiel/matchregie.ts';
import { AM_FUNK } from '../../shared/sim/funk.ts';
import { FUNK_SPRUECHE, funkSektor } from './oberflaeche/funkrad.ts';
import { tastenName } from './tasten.ts';
import { Ton } from './ton/ton.ts';

const einstellungenOffen = signal(false);

/** Es gibt genau eine Tonausgabe je Seite. Was sie über den Raum wissen will, beantwortet das laufende Spiel. */
const ton = new Ton({
  verdeckung: (...o) => ablauf.sitzung?.tonUmgebung.verdeckung(...o) ?? 0,
  raum: (x, y, z) => ablauf.sitzung?.tonUmgebung.raum(x, y, z) ?? 'frei',
});
effect(() => {
  const e = einstellungen.value;
  ton.lautstaerken({ gesamt: e.tonGesamt, effekte: e.tonEffekte, musik: e.tonMusik, ansagen: e.tonAnsagen });
});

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
      if (gesperrt) ui.begonnen.value = true;
      const s = this.sitzung;
      if (s === null) return;
      s.eingabe.aktiv = gesperrt;
      s.eingabe.roh = this.sperre?.roh ?? true;
      if (!gesperrt) s.eingabe.lasseAllesLos();
    });
    // Ohne Klick oder Tastendruck darf eine Seite nicht klingen.
    for (const art of ['pointerdown', 'keydown'] as const) window.addEventListener(art, () => void ton.starte(), { capture: true });
    void ton.lade();
    ton.musik('menue');
    let kaufte = false;
    effect(() => {
      const kauf = ui.kaufOffen.value;
      if (kaufte && !kauf && this.sitzung !== null && ui.match.phase.peek() !== PH_ENDE) void this.holeMaus();
      kaufte = kauf;
    });
    effect(() => {
      const ende = ui.match.an.value && ui.match.phase.value === PH_ENDE;
      if (ende) this.sperre?.loese();
      const halt = ui.ansicht.value !== 'spiel' || !(ui.imSpiel.value || ui.kaufOffen.value || ende);
      if (this.sitzung?.wahl.modus === 'match') this.sitzung.setzePause(halt);
    });
    // Wer ausgeschaltet wird, dessen Funkrad geht zu, ohne etwas zu senden.
    effect(() => {
      if (!ui.hud.lebt.value) this.schliesseFunkrad();
    });
    laden.kaufe = (ware, fuer) => this.sitzung?.regie?.kaufe(ware, fuer) ?? false;
    laden.wiederhole = () => this.sitzung?.regie?.wiederhole();
    laden.letzter = () => this.sitzung?.regie?.letzterEinkauf() ?? [];
    laden.schliesse = () => (ui.kaufOffen.value = false);
    laden.klang = (was) => ton.oberflaeche(was);
  }

  async starte(wahl: SitzungsWahl): Promise<void> {
    this.beende();
    const lauf = ++this.lauf;
    ton.musik('still', 0.8);
    ui.ansicht.value = 'laden';
    ui.ladeText.value = 'Netz wird hochgefahren';
    ui.ladeAnteil.value = 0.05;
    try {
      const s = new Sitzung(this.huelle!, wahl);
      this.sitzung = s;
      s.setzeTon(ton);
      if (wahl.modus === 'match') s.setzePause(true);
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
      // Der Klick aus dem Menü zählt oft noch. Sonst wartet das Spiel auf den nächsten.
      void this.holeMaus().then(() => {
        if (!ui.begonnen.peek()) ui.sperrHinweis.value = '';
      });
      for (const w of s.klient.daten.waffen) void s.ladeWaffe(w.id);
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
    }, s.wahl.modus === 'match' ? ['lux', 'bel', 'zange'] : ['ohm', 'zange']);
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
    if (a === 'funk') this.funkrad(an);
    if (!an) return;
    if (a === 'kaufen' && ui.match.darfKaufen.peek()) {
      ui.kaufOffen.value = true;
      ton.oberflaeche('klick');
      this.sperre?.loese();
    }
    if (a === 'leistung') aendere({ leistungZeigen: !einstellungen.peek().leistungZeigen });
    if (a === 'werkstatt' && this.sitzung?.wahl.entwickler === true) {
      ui.werkstattOffen.value = !ui.werkstattOffen.peek();
      if (ui.werkstattOffen.peek()) this.sperre?.loese();
    }
  }

  /** Das Funkrad ist offen, solange die Taste unten ist. Beim Loslassen geht der gewählte Spruch hinaus. */
  private funkrad(an: boolean): void {
    const e = this.sitzung?.eingabe;
    if (e === undefined) return;
    if (an) {
      if (!ui.match.an.peek() || !ui.hud.lebt.peek() || ui.match.phase.peek() === PH_ENDE) return;
      e.rad = { x: 0, y: 0 };
      e.beiRad = (x, y) => {
        const wahl = funkSektor(x, y);
        if (ui.funkrad.peek()?.wahl === wahl) return;
        ui.funkrad.value = { wahl };
        if (wahl >= 0) ton.oberflaeche('zeigen');
      };
      e.beiRadZiffer = (n) => {
        if (n <= FUNK_SPRUECHE.length) this.funke(n - 1);
      };
      ui.funkrad.value = { wahl: -1 };
      return;
    }
    const wahl = ui.funkrad.peek()?.wahl ?? -1;
    if (wahl >= 0) this.funke(wahl);
    this.schliesseFunkrad();
  }

  private funke(wahl: number): void {
    this.sitzung?.klient.aktion(AM_FUNK, FUNK_SPRUECHE[wahl]!.was);
    this.schliesseFunkrad();
  }

  private schliesseFunkrad(): void {
    if (this.sitzung !== null) this.sitzung.eingabe.rad = null;
    ui.funkrad.value = null;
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
    ui.begonnen.value = false;
    ui.punkteOffen.value = false;
    ui.funkrad.value = null;
    ui.funk.value = [];
    ui.abschuesse.value = [];
    ui.trefferZeichen.value = null;
    for (const z of [ui.stand.schuesse, ui.stand.treffer, ui.stand.kopf, ui.stand.aus]) z.value = 0;
    ui.stand.letzter.value = null;
    ui.stand.stoppzeit.value = null;
  }

  zurueck(): void {
    this.beende();
    ui.ansicht.value = 'menue';
    ton.musik('menue');
  }
}

export const ablauf = new Ablauf();

/** Für automatische Prüfungen: `?pruefen` legt das laufende Spiel offen und erlaubt verstellte Regeln. Online ändert das nichts, dort entscheidet der Server. */
const PRUEFEN = new URLSearchParams(location.search).has('pruefen');
if (PRUEFEN) Object.assign(window, { pruefung: { ablauf, ui } });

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

function starteMatch(): void {
  const e = einstellungen.peek();
  void ablauf.starte({
    karte: 'talsperre',
    modus: 'match',
    code: null,
    entwickler: PRUEFEN,
    name: e.name || 'Du',
    match: { stufen: [e.botStufe, e.botStufe] },
    wunsch: e.seite === 'nullphase' ? TEAM_NULLPHASE : e.seite === 'netzwacht' ? TEAM_NETZWACHT : 0,
  });
}

const STUFEN_TEXT = ['Zum Kennenlernen. Die Bots brauchen lange, bis sie dich bemerken.', 'Ein fairer Gegner für den Anfang.', 'Sie bremsen vor dem Schuss, halten Winkel und hören gut hin.', 'Schnell, genau und geduldig.'];
const matchWahl = signal(false);

function MatchWahl() {
  const e = einstellungen.value;
  return (
    <form
      class="matchwahl"
      onSubmit={(x) => {
        x.preventDefault();
        starteMatch();
      }}
    >
      <label class="textfeld">
        <span>Dein Name</span>
        <input type="text" maxLength={16} value={e.name} placeholder="Du" autocomplete="off" spellcheck={false} onInput={(x) => aendere({ name: x.currentTarget.value.trimStart() })} />
      </label>
      <Wahl name="Stärke der Bots" wert={String(e.botStufe)} werte={BOTS.stufen.map((s, i) => [String(i), s.name] as const)} beiAenderung={(w) => aendere({ botStufe: Number(w) })} hinweis={STUFEN_TEXT[e.botStufe] ?? ''} />
      <Wahl
        name="Deine Seite zuerst"
        wert={e.seite}
        werte={[
          ['egal', 'Zufall'],
          ['nullphase', 'Nullphase'],
          ['netzwacht', 'Netzwacht'],
        ]}
        beiAenderung={(w) => aendere({ seite: w })}
        hinweis={e.seite === 'nullphase' ? 'Schließt den Überlader an' : e.seite === 'netzwacht' ? 'Verteidigt die Knoten' : 'Nach neun Runden wird getauscht'}
      />
      <Knopf art="haupt" autoFokus beiKlick={starteMatch} zusatz="Talsperre, fünf gegen fünf, zehn Runden zum Sieg">
        Match starten
      </Knopf>
      <Knopf beiKlick={() => (matchWahl.value = false)}>Zurück</Knopf>
    </form>
  );
}

function Startbild() {
  return (
    <main class="start">
      <div class={`block${matchWahl.value ? ' breit' : ''}`}>
        <Titel />
        <p class="vorspann">Eine Stadt am Limit. Zwei Knotenpunkte. Ein Überlader.</p>
        {matchWahl.value ? (
          <MatchWahl />
        ) : (
          <nav>
            <Knopf art="haupt" autoFokus beiKlick={() => (matchWahl.value = true)} zusatz="Fünf gegen fünf mit Bots auf der Talsperre">
              Match gegen Bots
            </Knopf>
            <Knopf beiKlick={starteSchiessstand} zusatz="Zielen, Rückstoß und Bewegung üben">
              Schießstand
            </Knopf>
            <Knopf beiKlick={() => (einstellungenOffen.value = true)}>Einstellungen</Knopf>
          </nav>
        )}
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

type Hilfe = readonly (readonly [string, readonly Aktion[]])[];
const HILFE: Hilfe = [
  ['Laufen', ['vor', 'links', 'zurueck', 'rechts']],
  ['Leise gehen', ['schleichen']],
  ['Ducken', ['ducken']],
  ['Springen', ['sprung']],
  ['Schießen', ['feuer']],
  ['Zielfernrohr', ['zweit']],
  ['Nachladen', ['nachladen']],
  ['Waffen wechseln', ['primaer', 'sekundaer', 'nahkampf']],
];
const HILFE_MATCH: Hilfe = [...HILFE, ['Einkaufen', ['kaufen']], ['Aufheben, Überlader', ['benutzen']], ['Waffe ablegen', ['ablegen']], ['Punktetafel', ['punkte']]];
const HILFE_STAND: Hilfe = [...HILFE, ['Letzte Waffe', ['letzteWaffe']], ['Werkstatt', ['werkstatt']], ['Leistung zeigen', ['leistung']]];

function Waffenwahl() {
  return (
    <>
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
    </>
  );
}

function Pause() {
  if (ui.imSpiel.value || ui.kaufOffen.value || (ui.match.an.value && ui.match.phase.value === PH_ENDE)) return null;
  const t = einstellungen.value.tasten;
  const imMatch = ablauf.sitzung?.wahl.modus === 'match';
  const begonnen = ui.begonnen.value;
  return (
    <div class="pause">
      <div class="tafel">
        <h2>{!imMatch ? 'Schießstand' : begonnen ? 'Pause' : 'Talsperre'}</h2>
        {imMatch && !begonnen && ui.match.team.value > 0 && (
          <p class="seite">
            Du spielst <b class={`team${ui.match.team.value}`}>{TEAM_NAMEN[ui.match.team.value]}</b>.{' '}
            {ui.match.team.value === TEAM_NULLPHASE ? 'Bringt den Überlader zu einem der beiden Knoten, schließt ihn an und haltet die Stellung.' : 'Haltet beide Knoten. Läuft der Überlader doch, habt ihr 35 Sekunden, um ihn zu entladen.'}
          </p>
        )}
        <Knopf art="haupt" autoFokus beiKlick={() => void ablauf.holeMaus()}>
          {begonnen || !imMatch ? 'Weiterspielen' : 'Los geht es'}
        </Knopf>
        {ui.sperrHinweis.value !== '' && (
          <p class="hinweis" role="alert">
            {ui.sperrHinweis.value}
          </p>
        )}
        {!imMatch && <Waffenwahl />}
        <Knopf beiKlick={() => (einstellungenOffen.value = true)}>Einstellungen</Knopf>
        <Knopf beiKlick={() => ablauf.zurueck()}>{imMatch ? 'Match verlassen' : 'Zum Hauptmenü'}</Knopf>
        <dl class="tasten">
          {(imMatch ? HILFE_MATCH : HILFE_STAND).map(([name, aktionen]) => (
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
      <Kaufmenue />
      <Pause />
      <Werkstatt />
      <Auswertung nochmal={starteMatch} zurueck={() => ablauf.zurueck()} />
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
