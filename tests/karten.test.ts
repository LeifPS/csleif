import { beforeAll, describe, expect, it } from 'vitest';
import { neueDaten, waffenNr } from '../shared/daten/daten.ts';
import { KARTEN, istKarte, ladeKarte } from '../shared/karten/index.ts';
import type { Karte, Vek } from '../shared/karten/karte.ts';
import { stoffMaterial, type Stoff } from '../shared/karten/stoffe.ts';
import { Zufall } from '../shared/mathe/zufall.ts';
import { ORT_GRENZE } from '../shared/netz/nachrichten.ts';
import { KugelBahn, verfolgeKugel } from '../shared/sim/ballistik.ts';
import { T_DUCKEN, T_LINKS, T_RECHTS, T_SCHLEICHEN, T_SPRUNG, T_VOR, T_ZURUECK, leererBefehl, type Befehl } from '../shared/sim/befehl.ts';
import { bewege, platzFrei, type BewegungsUmgebung } from '../shared/sim/bewegung.ts';
import { neuerModus } from '../shared/sim/modi/index.ts';
import { Simulation } from '../shared/sim/simulation.ts';
import { Spieler, augenHoehe, festigeSpieler, koerperHoehe, kopiereSpieler } from '../shared/sim/spieler.ts';
import { MASKE_KUGEL, MASKE_SICHT, MASKE_SPIELER, StrahlListe, neuerTreffer } from '../shared/welt/kollision.ts';
import { Welt } from '../shared/welt/welt.ts';
import { folgen, stehender } from './hilfe.ts';

const daten = neueDaten();
const HALB = daten.bewegung.halbeBreite;

const umgebungVon = (k: Karte): BewegungsUmgebung => ({ welt: new Welt(k.bloecke, [], k.glas.length), daten, leitern: k.leitern, nachbarn: [] });
const ort = (s: { x: number; y: number; z: number }): string => `(${s.x.toFixed(2)}, ${s.y.toFixed(2)}, ${s.z.toFixed(2)})`;
const steckt = (u: BewegungsUmgebung, s: Spieler): boolean => !platzFrei(u, s.x, s.y, s.z, HALB, koerperHoehe(s, daten));

function gehe(u: BewegungsUmgebung, s: Spieler, tasten: number, takte: number, tempo = 5.6): void {
  for (let i = 0; i < takte; i++) {
    bewege(s, tasten, tempo, false, u, folgen);
    festigeSpieler(s);
  }
}

function kopie(s: Spieler): Spieler {
  const c = new Spieler(0);
  kopiereSpieler(s, c);
  return c;
}

/** Liegt der Punkt in einem Block, durch den man nicht sehen kann? */
const imBlock = (u: BewegungsUmgebung, p: Vek): boolean => !u.welt.istFrei(p[0], p[1], p[2], 0.02, 0.02, 0.02, MASKE_SICHT);

for (const id of KARTEN) {
  describe(`Karte ${id}`, () => {
    let k: Karte;
    let u: BewegungsUmgebung;
    /** Stellen, die ein Spieler vom Start aus wirklich erreicht hat, etwa eine je Quadratmeter und Höhe. */
    const erreicht: Spieler[] = [];

    beforeAll(() => {
      k = ladeKarte(id);
      u = umgebungVon(k);
    });

    it('lädt, ist in sich stimmig und passt in das Netzprotokoll (±127 m)', () => {
      expect(istKarte(id)).toBe(true);
      expect(k.id).toBe(id);
      expect(k.name).not.toBe('');
      expect(k.bloecke.length).toBeGreaterThan(5);
      expect(k.bilder.length).toBe(k.bloecke.length);
      expect(ORT_GRENZE).toBeGreaterThanOrEqual(127);
      k.bloecke.forEach((b, i) => {
        expect(daten.materialien[b.material], `Block ${i}`).toBeDefined();
        for (let a = 0; a < 3; a++) {
          if (k.bilder[i]!.fern) continue;
          expect(b.form.min[a]!, `Block ${i}`).toBeGreaterThanOrEqual(-127);
          expect(b.form.max[a]!, `Block ${i}`).toBeLessThanOrEqual(127);
          expect(b.form.max[a]! - b.form.min[a]!, `Block ${i}`).toBeGreaterThan(0.001);
        }
      });
      k.glas.forEach((g, i) => expect([g.nr, k.bloecke[g.block]!.glas]).toEqual([i, i]));
      k.lampen.forEach((l, i) => expect(l.nr).toBe(i));
    });

    it('alle Startplätze sind frei, stehen auf festem Boden und überlappen sich nicht', () => {
      expect(k.starts.length).toBeGreaterThan(0);
      for (const st of k.starts) {
        const s = stehender(...st.pos);
        const name = `Start ${ort(s)}`;
        expect(steckt(u, s), name).toBe(false);
        gehe(u, s, 0, 30);
        expect(s.amBoden, name).toBe(true);
        expect(Math.hypot(s.x - st.pos[0], s.y - st.pos[1], s.z - st.pos[2]), name).toBeLessThan(0.01);
        for (const anderer of k.starts) if (anderer !== st) expect(Math.hypot(anderer.pos[0] - s.x, anderer.pos[2] - s.z), name).toBeGreaterThan(2 * HALB);
        // Man blickt nicht gegen eine Wand.
        gehe(u, Object.assign(s, { gier: st.gier }), T_VOR, 30);
        expect(Math.hypot(s.x - st.pos[0], s.z - st.pos[2]), name).toBeGreaterThan(1);
      }
    });

    it('Lampen und Kamerapunkte stecken in keinem Block', () => {
      expect(k.lampen.length).toBeGreaterThan(0);
      for (const l of k.lampen) {
        // Röhren auf ganzer Länge prüfen.
        const teile = Math.max(1, Math.ceil(l.laenge / 0.05));
        for (let i = 0; i <= teile; i++) {
          const f = (i / teile - 0.5) * l.laenge;
          const p: Vek = [l.pos[0] + l.achse[0] * f, l.pos[1] + l.achse[1] * f, l.pos[2] + l.achse[2] * f];
          expect(imBlock(u, p), `Lampe ${l.nr} (${l.art}) bei ${p.map((x) => x.toFixed(2)).join(', ')}`).toBe(false);
        }
        for (let a = 0; a < 3; a++) {
          expect(l.pos[a]!, `Lampe ${l.nr}`).toBeGreaterThan(k.grenzen.min[a]!);
          expect(l.pos[a]!, `Lampe ${l.nr}`).toBeLessThan(k.grenzen.max[a]!);
        }
      }
      for (const p of k.kameras) expect(imBlock(u, p.pos), `Kamera ${p.name}`).toBe(false);
    });

    /**
     * Zufallsfahrt über 240 000 Takte. Sie beginnt an den Starts und in jedem benannten Bereich und setzt immer wieder an
     * einer schon erreichten, selten besuchten Stelle an. So kommt sie auch auf Dächer und in Nischen.
     */
    it('Zufallsfahrt: nie in einem Block, nie unter der Welt, nie zu schnell, nirgends gefangen', () => {
      const z = new Zufall(k.bloecke.length);
      const t = neuerTreffer();
      const zellen = new Map<string, number>();
      const besuche: number[] = [];
      const merke = (s: Spieler): void => {
        const zelle = `${Math.floor(s.x)},${Math.floor(s.y * 2)},${Math.floor(s.z)}`;
        if (zellen.has(zelle)) return;
        zellen.set(zelle, erreicht.length);
        erreicht.push(kopie(s));
        besuche.push(0);
      };
      for (const st of k.starts) merke(stehender(...st.pos));
      // Leitern sind schmal, der Zufall findet sie selten.
      for (const l of k.leitern) merke(stehender((l.min[0] + l.max[0]) / 2 + l.nx * 0.6, l.min[1], (l.min[2] + l.max[2]) / 2 + l.nz * 0.6));

      // Von den Starts aus deckt der Zufall eine große Karte nicht ab.
      for (const q of k.zonen) {
        let gefunden = 0;
        for (let i = 0; i < 80 && gefunden < 3; i++) {
          // Mit dem ganzen Körper im Bereich, sonst landet man auf der Mauer nebenan.
          const s = stehender(z.zwischen(q.min[0] + 0.4, q.max[0] - 0.4), z.zwischen(q.min[1] + 0.1, q.max[1] - 1.8), z.zwischen(q.min[2] + 0.4, q.max[2] - 0.4));
          if (steckt(u, s)) continue;
          gehe(u, s, 0, 120);
          if (!s.amBoden || s.y < q.min[1] - 0.1) continue;
          merke(s);
          gefunden++;
        }
        expect(gefunden, `freier Boden im Bereich „${q.name}“`).toBeGreaterThan(0);
      }

      let takte = 0;
      let geklettert = 0;
      while (takte < 240_000) {
        let wahl = z.ganz(erreicht.length);
        for (let i = 0; i < 5; i++) {
          const andere = z.ganz(erreicht.length);
          if (besuche[andere]! < besuche[wahl]!) wahl = andere;
        }
        besuche[wahl]!++;
        // Jede dreißigste Fahrt beginnt an einer Leiter, zufällig greift man sie fast nie.
        const l = k.leitern.length > 0 && z.wahr(1 / 30) ? z.wahl(k.leitern) : null;
        const s = l === null ? kopie(erreicht[wahl]!) : stehender((l.min[0] + l.max[0]) / 2 + l.nx * 0.6, l.min[1], (l.min[2] + l.max[2]) / 2 + l.nz * 0.6);
        s.gier = l === null ? z.zwischen(-Math.PI, Math.PI) : Math.atan2(l.nx, l.nz) + z.zwischen(-0.5, 0.5);
        s.neigung = z.zwischen(-1.5, 1.5);
        const lauf = 5.6 * z.wahl([1, 1, 0.89, 0.78, 0.58]);
        let tasten = 0;
        for (let i = 0; i < 100; i++, takte++) {
          if (i % 25 === 0) {
            tasten = z.wahr(0.85) ? T_VOR : T_ZURUECK;
            if (z.wahr(0.2)) tasten |= T_LINKS;
            else if (z.wahr(0.25)) tasten |= T_RECHTS;
            if (z.wahr(0.3)) tasten |= T_DUCKEN;
            if (z.wahr(0.1)) tasten |= T_SCHLEICHEN;
            if (l === null && z.wahr(0.3)) s.gier = (z.ganz(4) * Math.PI) / 2;
          }
          const [x, y, w] = [s.x, s.y, s.z];
          const vorher = Math.hypot(s.vx, s.vz);
          const tief = s.vy;
          const kletterte = s.leiter >= 0;
          bewege(s, tasten | (z.wahr(0.08) ? T_SPRUNG : 0), lauf, false, u, folgen);
          festigeSpieler(s);

          const tempo = Math.hypot(s.vx, s.vz);
          const weg = Math.hypot(s.x - x, s.z - w);
          const klage = (was: string): never => expect.fail(`${was} in Takt ${takte}: von (${x}, ${y}, ${w}) nach (${s.x}, ${s.y}, ${s.z}), Tempo ${vorher} auf ${tempo}, geduckt ${s.duck}`);
          if (!Number.isFinite(s.x + s.y + s.z + s.vx + s.vy + s.vz + s.duck + s.gangPhase)) klage('Keine Zahl');
          if (steckt(u, s)) klage('Steckt in einem Block');
          if (s.y < k.grenzen.min[1]) klage('Unter der Welt');
          // Draußen reicht der Wertebereich des Netzprotokolls nicht.
          if (s.x < k.grenzen.min[0] || s.x > k.grenzen.max[0] || s.z < k.grenzen.min[2] || s.z > k.grenzen.max[2]) klage('Außerhalb der Karte');
          // Schneller als 6,05 m/s wird man nur, wenn ein Sturz auf einer Schräge endet. Mit Sprüngen hält sich das Tempo.
          if (tempo > 6.06 && tempo > vorher + 0.001 && (folgen.landung === 0 || tempo > 6.06 + Math.abs(tief))) klage('Zu schnell');
          // Was an der Leiter selbst passiert, prüft spielgefuehl.test.ts. Wer auf eine Schräge fällt, rutscht im selben Takt bis zur Hälfte der Fallstrecke zur Seite.
          if (s.leiter < 0 && !kletterte && s.leiterSperre === 0 && weg > Math.max(vorher, tempo, 0.5) / 60 + 0.02 + Math.max(0, -tief) / 120) klage('Sprung zur Seite');
          if (Math.abs(s.y - y) > Math.max(daten.bewegung.stufenHoehe + 0.06, Math.abs(tief) / 60 + 0.1)) klage('Sprung in der Höhe');
          if (s.leiter >= 0) geklettert++;
          if (i % 5 === 4 && (s.amBoden || s.leiter >= 0)) merke(s);
          if (i % 25 === 24) {
            // Unter jeder Stelle, an die man kommt, liegt Boden.
            u.welt.fahreKasten(s.x, s.y + 0.9, s.z, s.x, k.grenzen.min[1] - 5, s.z, 0.05, 0.05, 0.05, MASKE_SPIELER, t);
            if (t.anteil === 1) klage('Kein Boden');
          }
        }
      }
      expect(erreicht.length).toBeGreaterThan(300);
      if (k.leitern.length > 0) expect(geklettert).toBeGreaterThan(1000);

      // Von jeder Stelle kommt man wieder weg, in irgendeine Richtung, notfalls geduckt oder mit einem Sprung.
      for (const s of erreicht) {
        let weit = 0;
        for (let versuch = 0; versuch < 24 && weit < 0.5; versuch++) {
          const c = kopie(s);
          c.gier = (versuch * Math.PI) / 4;
          if (versuch >= 16) gehe(u, c, T_VOR | T_SPRUNG, 1);
          gehe(u, c, T_VOR | (versuch >= 8 ? T_DUCKEN : 0), 40);
          weit = Math.hypot(c.x - s.x, c.z - s.z);
        }
        expect(weit, `gefangen bei ${ort(s)}`).toBeGreaterThanOrEqual(0.5);
      }
    });

    it('hat keine Löcher: Aus jeder erreichten Stelle endet jeder Blick an einer Fläche, höchstens oben am Himmel nicht', () => {
      expect(erreicht.length, 'braucht die Stellen aus der Zufallsfahrt').toBeGreaterThan(300);
      const z = new Zufall(99);
      const liste = new StrahlListe();
      const sichtbar = k.bloecke.filter((_, i) => k.bilder[i]!.sichtbar);
      for (let i = 0; i < 100_000; i++) {
        const s = erreicht[i % erreicht.length]!;
        const aufKante = z.wahr(0.5);
        const auge: Vek = [s.x, s.y + augenHoehe(s, daten), s.z];
        const r: Vek = [z.zwischen(-1, 1), z.zwischen(-1, 1), z.zwischen(-1, 1)];
        if (aufKante) {
          // Genau auf die Kante eines Blocks zielen: Dort klaffen Fugen, die ein beliebiger Strahl nie findet.
          const f = z.wahl(sichtbar).form;
          const ecke = (a: number): number => (z.wahr(0.5) ? f.min[a]! : f.max[a]!) + z.zwischen(-0.003, 0.003);
          const frei = z.ganz(3);
          for (let a = 0; a < 3; a++) r[a] = (a === frei ? z.zwischen(f.min[a]!, f.max[a]!) : ecke(a)) - auge[a]!;
        }
        const l = Math.hypot(...r);
        if (l < 0.05 || (!aufKante && l > 1)) continue;
        for (let a = 0; a < 3; a++) r[a]! /= l;
        u.welt.sammleStrahl(...auge, ...r, 400, MASKE_SICHT | MASKE_KUGEL, liste);
        if (liste.anzahl > 0) continue;
        // Offene Karten stehen in einer Landschaft: Waagerecht und abwärts muss immer etwas zu sehen sein.
        if (r[1]! > 0 && k.bilder.some((b) => b.fern)) continue;
        // Wo verlässt der Strahl die Karte? Nur der Himmel darf offen sein.
        const zurSeite = Math.min(...[0, 2].map((a) => (r[a] === 0 ? Infinity : ((r[a]! > 0 ? k.grenzen.max[a]! : k.grenzen.min[a]!) - auge[a]!) / r[a]!)));
        const nachOben = r[1]! > 0 ? (k.grenzen.max[1] - auge[1]!) / r[1]! : Infinity;
        if (nachOben > zurSeite) expect.fail(`Loch: von ${auge.map((x) => x.toFixed(3)).join(', ')} in Richtung ${r.map((x) => x.toFixed(4)).join(', ')}`);
      }
    });

    it('jede Leiter führt nach oben, egal aus welchem Abstand und wie weit neben der Mitte man sie anläuft', () => {
      k.leitern.forEach((l, nr) => {
        const oben = l.max[1] - 0.9;
        for (const abstand of [0.3, 0.45, 0.6, 1]) {
          for (const [tempo, neben] of [[5.6, 0], [3.25, 0], [5.6, 0.4], [5.6, -0.4]] as const) {
            const s = stehender((l.min[0] + l.max[0]) / 2 + l.nx * abstand + l.nz * neben, l.min[1], (l.min[2] + l.max[2]) / 2 + l.nz * abstand - l.nx * neben);
            s.gier = Math.atan2(l.nx, l.nz);
            for (let i = 0; i < 600 && !(s.amBoden && s.y > oben - 0.02); i++) gehe(u, s, T_VOR, 1, tempo);
            expect([s.amBoden, s.y > oben - 0.02], `Leiter ${nr}, Abstand ${abstand} m, ${neben} m daneben, endet bei ${ort(s)}`).toEqual([true, true]);
          }
        }
      });
    });

    it('jede Leiter führt sicher nach unten', () => {
      k.leitern.forEach((l, nr) => {
        const oben = l.max[1] - 0.9;
        const s = stehender((l.min[0] + l.max[0]) / 2 - l.nx * 1.2, oben, (l.min[2] + l.max[2]) / 2 - l.nz * 1.2);
        s.gier = Math.atan2(l.nx, l.nz);
        gehe(u, s, 0, 5);
        expect([s.amBoden, s.y], `über Leiter ${nr}`).toEqual([true, expect.closeTo(oben, 1)]);
        let klettert = 0;
        for (let i = 0; i < 600 && !(s.amBoden && s.y < l.min[1] + 0.05); i++) {
          gehe(u, s, T_ZURUECK, 1);
          expect(folgen.landung, `Leiter ${nr}`).toBeLessThan(5);
          if (s.leiter >= 0) klettert++;
        }
        expect(s.y, `Leiter ${nr} endet bei ${ort(s)}`).toBeLessThan(l.min[1] + 0.05);
        expect(klettert, `Leiter ${nr}`).toBeGreaterThan(20);
      });
    });

    it('jede Treppe trägt bis oben und wieder hinunter, ohne dass man abhebt', () => {
      k.bloecke.forEach((b, i) => {
        // Treppen erkennt man an ihrer unsichtbaren Laufschräge.
        if (k.bilder[i]!.sichtbar || b.maske !== MASKE_SPIELER) return;
        const schraege = b.form.flaechen.find((f) => f.ny > 0.3 && f.ny < 0.999);
        if (schraege === undefined) return;
        const name = `Treppe ${i}`;
        const { min, max } = b.form;
        const waagerecht = Math.hypot(schraege.nx, schraege.nz);
        const auf: [number, number] = [-schraege.nx / waagerecht, -schraege.nz / waagerecht];
        const laenge = Math.abs(auf[0]) * (max[0] - min[0]) + Math.abs(auf[1]) * (max[2] - min[2]);
        const mitte = [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2] as const;
        const steigung = waagerecht / schraege.ny;
        const s = stehender(mitte[0] - auf[0] * (laenge / 2 - 0.4), max[1] - steigung * (laenge - 0.4 - HALB) + 0.02, mitte[1] - auf[1] * (laenge / 2 - 0.4));
        s.gier = Math.atan2(-auf[0], -auf[1]);
        const unten = s.y;
        let luft = 0;
        const takte = Math.ceil(((laenge - 0.4) / 5.6) * 60) + 15;
        for (let j = 0; j < takte; j++) {
          gehe(u, s, T_VOR, 1);
          if (!s.amBoden && j > 3) luft++;
        }
        expect(s.y, `${name} endet bei ${ort(s)}`).toBeGreaterThan(max[1] - 0.05);
        expect(luft, name).toBe(0);
        // Und wieder hinunter, ohne abzuheben.
        for (let j = 0; j < takte + 10; j++) {
          gehe(u, s, T_ZURUECK, 1);
          if (!s.amBoden) luft++;
        }
        expect(s.y, name).toBeLessThan(unten + 0.3);
        expect(luft, name).toBe(0);
      });
    });
  });
}

describe('Schießstand', () => {
  const k = ladeKarte('schiessstand');
  const u = umgebungVon(k);
  const bloeckeAus = (stoff: string) => k.bloecke.filter((_, i) => k.bilder[i]!.seite === stoff);

  it('mehrere Spieler auf engem Raum schieben sich nie in Wände oder durch den Boden', () => {
    const leer = { beginne: () => {}, steuere: () => false, vorTakt: () => {}, nachTakt: () => {}, beiAus: () => {} };
    const sim = new Simulation({ karte: k, modus: Object.assign(neuerModus('schiessstand'), leer), seed: 5 });
    const z = new Zufall(17);
    const spieler = Array.from({ length: 8 }, (_, i) => {
      const s = sim.neuerSpieler(`Spieler ${i}`, false);
      // Alle zwischen den Kisten und der Treppe, damit sie ständig aneinanderstoßen.
      sim.stelleAuf(s, 14 + (i % 4) * 0.8, 0, -11 + Math.floor(i / 4) * 0.8, 0);
      return s;
    });
    const befehle = spieler.map(() => leererBefehl());
    for (let i = 0; i < 8000; i++) {
      befehle.forEach((b, nr) => {
        if (!z.wahr(0.05)) return;
        const s = spieler[nr]!;
        b.gier = Math.hypot(s.x - 16, s.z + 11) > 6 ? Math.atan2(s.x - 16, s.z + 11) : z.zwischen(-Math.PI, Math.PI);
        b.tasten = T_VOR | (z.wahr(0.3) ? T_DUCKEN : 0) | (z.wahr(0.3) ? T_SPRUNG : 0) | (z.wahr(0.3) ? T_LINKS : 0);
      });
      sim.schritt(befehle as Befehl[]);
      for (const s of spieler) {
        s.lp = 100;
        if (!platzFrei(sim, s.x, s.y, s.z, HALB, koerperHoehe(s, daten))) expect.fail(`Takt ${i}: ${s.name} steckt bei ${ort(s)}`);
        if (s.y < -0.01) expect.fail(`Takt ${i}: ${s.name} unter dem Boden bei ${ort(s)}`);
      }
    }
  });

  it('auf die Kisten kommt man mit einem Sprung, auf den Blechkasten nur mit angezogenen Beinen, auf den Stapel über die Kiste', () => {
    /** Läuft von +Z her auf einen Block zu, springt kurz davor und gibt die Endhöhe zurück. */
    const springe = (block: (typeof k.bloecke)[number], ducken: boolean): number => {
      const { min, max } = block.form;
      let beste = 0;
      for (const abstand of [0.6, 0.8, 1, 1.2]) {
        const s = stehender((min[0] + max[0]) / 2, 0, max[2] + 2.5);
        let ab = -1;
        for (let i = 0; i < 110; i++) {
          if (ab < 0 && s.z - max[2] < HALB + abstand) ab = i;
          const oben = s.z < (min[2] + max[2]) / 2 + 0.1;
          gehe(u, s, (oben ? 0 : T_VOR) | (i === ab ? T_SPRUNG : 0) | (ducken && ab >= 0 && i > ab + 2 && !oben ? T_DUCKEN : 0), 1);
        }
        if (s.amBoden) beste = Math.max(beste, s.y);
      }
      return beste;
    };
    const kisten = bloeckeAus('kiste').filter((b) => b.form.min[1] === 0);
    expect(kisten.length).toBeGreaterThanOrEqual(3);
    const frei = kisten.filter((b) => u.welt.istFrei((b.form.min[0] + b.form.max[0]) / 2, b.form.max[1] + 0.95, (b.form.min[2] + b.form.max[2]) / 2, HALB, 0.9, HALB, MASKE_SPIELER));
    for (const b of frei) expect(springe(b, false)).toBeCloseTo(b.form.max[1], 1);

    const kasten = bloeckeAus('blech_orange')[0]!;
    expect(kasten.form.max[1]).toBeGreaterThan(1.2);
    expect(springe(kasten, false)).toBeLessThan(0.1);
    expect(springe(kasten, true)).toBeCloseTo(kasten.form.max[1], 1);

    // Von der einzelnen Kiste auf den Stapel daneben.
    const stapel = bloeckeAus('kiste').find((b) => b.form.min[1] > 1)!;
    const daneben = frei.find((b) => Math.abs(b.form.max[0] - stapel.form.min[0]) < 0.01 && b.form.min[2] === stapel.form.min[2])!;
    const s = stehender((daneben.form.min[0] + daneben.form.max[0]) / 2, daneben.form.max[1], (daneben.form.min[2] + daneben.form.max[2]) / 2);
    s.gier = -Math.PI / 2;
    gehe(u, s, 0, 5);
    gehe(u, s, T_VOR | T_SPRUNG, 1);
    for (let i = 0; i < 60; i++) gehe(u, s, s.x < stapel.form.min[0] + 0.5 ? T_VOR : 0, 1);
    expect(s.y).toBeCloseTo(stapel.form.max[1], 1);
  });

  it('auf die Plattform führen drei Wege: Treppe, Rampe und Leiter', () => {
    const plattform = k.bloecke.find((_, i) => k.bilder[i]!.oben === 'gitter')!.form;
    const oben = (s: Spieler): boolean => s.amBoden && Math.abs(s.y - plattform.max[1]) < 0.02 && s.x > plattform.min[0] && s.x < plattform.max[0] && s.z > plattform.min[2] && s.z < plattform.max[2];
    const weg = (x: number, z: number, gier: number): Spieler => {
      const s = stehender(x, 0, z);
      s.gier = gier;
      for (let i = 0; i < 400 && !oben(s); i++) gehe(u, s, T_VOR, 1);
      return s;
    };
    for (const [name, s] of [
      ['Treppe', weg(19.2, -7, 0)],
      ['Rampe', weg(12.5, -29, Math.PI)],
      ['Leiter', weg(15.5, -13, 0)],
    ] as const) expect(oben(s), `${name} endet bei ${ort(s)}`).toBe(true);
  });

  /** Weg einer Ampere-Kugel: Ende und Restkraft. */
  const schuss = (von: Vek, nach: Vek): { ende: number; laenge: number; rest: number } => {
    const d = [nach[0] - von[0], nach[1] - von[1], nach[2] - von[2]];
    const laenge = Math.hypot(...d);
    const bahn = new KugelBahn();
    verfolgeKugel(u.welt, daten, ...von, d[0]! / laenge, d[1]! / laenge, d[2]! / laenge, laenge, daten.waffen[waffenNr('ampere')]!.durchschlag, bahn);
    return { ende: bahn.ende, laenge, rest: bahn.kraftBei(laenge) };
  };

  it('die Durchschlagproben zeigen den Unterschied: Holz, Blech und Gips lassen durch, Beton nicht', () => {
    const proben = (['holz', 'blech', 'gips', 'beton'] as const).map((stoff) => bloeckeAus(stoff).find((b) => b.form.max[2] === -24 && b.form.max[1] < 3)!.form);
    const rest = proben.map((f) => {
      const x = (f.min[0] + f.max[0]) / 2;
      return schuss([x, 1.4, -20], [x, 1.4, -26]).rest;
    });
    for (const r of rest.slice(0, 3)) {
      expect(r).toBeGreaterThan(0.5);
      expect(r).toBeLessThan(0.95);
    }
    expect(rest[3]).toBe(0);
  });

  it('die Halle ist auch nach oben dicht', () => {
    const z = new Zufall(4);
    const liste = new StrahlListe();
    for (let i = 0; i < 5000; i++) {
      const r: Vek = [z.zwischen(-1, 1), z.zwischen(0.05, 1), z.zwischen(-1, 1)];
      const l = Math.hypot(...r);
      u.welt.sammleStrahl(z.zwischen(-7, 7), 1.6, z.zwischen(-50, 8), r[0] / l, r[1] / l, r[2] / l, 200, MASKE_KUGEL, liste);
      expect(liste.anzahl).toBeGreaterThan(0);
    }
  });

  it('was von unten und von der Seite wie dicker Beton aussieht, hält auch Kugeln auf', () => {
    k.bloecke.forEach((b, i) => {
      const bild = k.bilder[i]!;
      if (!bild.sichtbar || (b.maske & MASKE_KUGEL) === 0) return;
      const dichte = (material: number): number => {
        const m = daten.materialien[material]!;
        return Math.min(...[0, 1, 2].map((a) => b.form.max[a]! - b.form.min[a]!)) / Math.max(1e-6, m.maxDicke * 2);
      };
      if (dichte(stoffMaterial(bild.seite as Stoff)) > 1) expect(dichte(b.kern ?? b.material), `Block ${i} aus ${bild.seite}, oben ${bild.oben}`).toBeGreaterThan(1);
    });
  });

  it('von unten hält die Plattform jede Kugel auf, von oben klingt sie nach Gitter', () => {
    for (const x of [13, 17, 21]) {
      const hoch = schuss([x, 1, -16.5], [x, 5, -16.5]);
      expect([hoch.ende, hoch.rest]).toEqual([expect.closeTo(1.7, 6), 0]);
    }
    const s = stehender(17, 3, -16.5);
    gehe(u, s, 0, 5);
    expect(daten.materialien[s.bodenMaterial]!.id).toBe('gitter');
  });

  it('auch der Mensch steht am Schießstand nach dem Ausschalten wieder auf', () => {
    const sim = new Simulation({ karte: k, modus: neuerModus('schiessstand'), seed: 1 });
    const s = sim.modus.tritBei(sim, 'Mensch', 0)!;
    sim.verletze(s, null, 100, 0, 3, -1, s.x, s.y, s.z, false);
    for (let i = 0; i < 600; i++) sim.schritt([]);
    expect(s.lebt).toBe(true);
  });
});

describe('Talsperre', () => {
  const k = ladeKarte('talsperre');
  const u = umgebungVon(k);

  /** Springt von der Krone auf die Brüstung zum See und läuft darauf bis an ihr Ende. */
  function anDasEnde(x: number, gier: number): Spieler {
    const s = stehender(x, 8, -18.5);
    for (let i = 0; i < 120 && !(s.amBoden && s.y > 9); i++) gehe(u, s, T_VOR | (s.amBoden ? (s.z < -19 ? T_SPRUNG : 0) : T_DUCKEN), 1);
    s.gier = gier;
    gehe(u, s, T_VOR, 90);
    gehe(u, s, 0, 20);
    return s;
  }
  const enden = [anDasEnde(-55, Math.PI / 2), anDasEnde(49, -Math.PI / 2)];

  it('auf die Brüstung zum See kommt man mit angezogenen Beinen, darüber hinaus nicht', () => {
    for (const s of enden) {
      expect([s.amBoden, s.y], ort(s)).toEqual([true, expect.closeTo(9.1, 1)]);
      s.gier = 0;
      for (let i = 0; i < 120; i++) gehe(u, s, T_VOR | (s.amBoden ? T_SPRUNG : T_DUCKEN), 1);
      gehe(u, s, 0, 40);
      expect([s.amBoden, s.y], ort(s)).toEqual([true, expect.closeTo(9.1, 1)]);
    }
  });

  it('auch von der Brüstung zum See sieht man beim Blick nach unten nirgends ins Leere', () => {
    const liste = new StrahlListe();
    for (const s of enden) {
      for (let gier = 0; gier < 360; gier += 2) {
        for (let neigung = -88; neigung < 0; neigung += 2) {
          const [g, n] = [(gier * Math.PI) / 180, (neigung * Math.PI) / 180];
          u.welt.sammleStrahl(s.x, s.y + augenHoehe(s, daten), s.z, -Math.sin(g) * Math.cos(n), Math.sin(n), -Math.cos(g) * Math.cos(n), 400, MASKE_SICHT, liste);
          if (liste.anzahl === 0) expect.fail(`Loch: von ${ort(s)} mit Gier ${gier}° und Neigung ${neigung}°`);
        }
      }
    }
  });
});
