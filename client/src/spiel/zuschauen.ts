import { klemme, winkelDiff } from '../../../shared/mathe/mathe.ts';
import { leererAnderer, type Klient } from '../../../shared/netz/klient.ts';
import { MASKE_SPIELER, neuerTreffer } from '../../../shared/welt/kollision.ts';
import type { Blick } from './blick.ts';

/** So lange bleibt die Kamera bei der eigenen Figur, bevor sie zu einem Mitspieler wechselt, in ms. */
const ABSCHIED = 2300;

/**
 * Kamera nach dem Ausscheiden: erst ein Blick zurück auf die eigene Figur, dann über die Schulter lebender Mitspieler.
 * Gegner lassen sich nie begleiten.
 */
export class Zuschauer {
  /** Begleiteter Mitspieler oder -1. */
  ziel = -1;
  private seit = 0;
  private von = { x: 0, y: 0, z: 0, gier: 0, neigung: 0 };
  private gier = 0;
  private neigung = 0;
  private weite = 1;
  private neu = true;
  private readonly z = leererAnderer();
  private readonly treffer = neuerTreffer();

  beginne(b: Blick, jetzt: number): void {
    this.seit = jetzt;
    this.ziel = -1;
    this.von = { x: b.x, y: b.y, z: b.z, gier: b.gier, neigung: b.neigung };
  }

  /** Wechselt zum nächsten (1) oder vorigen (-1) lebenden Mitspieler. */
  weiter(k: Klient, richtung: 1 | -1): void {
    const l = this.lebende(k);
    if (l.length === 0) return;
    const i = l.indexOf(this.ziel);
    this.ziel = l[(i + richtung + l.length) % l.length]!;
    this.neu = true;
  }

  private lebende(k: Klient): number[] {
    if (k.stand?.modus !== 'match') return [];
    const team = k.ich.team;
    const mitglied = new Set(k.mitspieler.filter((m) => m.team === team).map((m) => m.nr));
    return k.stand.spieler.filter((s) => s.lebt && s.nr !== k.willkommen!.nr && mitglied.has(s.nr) && k.andere.get(s.nr)?.neuester() != null).map((s) => s.nr);
  }

  /** Stellt `b` auf die Zuschauerkamera. */
  stelle(k: Klient, b: Blick, jetzt: number, dt: number): void {
    if (this.ziel < 0 && jetzt - this.seit > ABSCHIED) this.weiter(k, 1);
    if (this.ziel >= 0 && !this.lebende(k).includes(this.ziel)) {
      const vorher = this.ziel;
      this.weiter(k, 1);
      if (this.ziel === vorher) this.ziel = -2;
    }
    if (this.ziel >= 0 && k.holeAnderen(this.ziel, jetzt, this.z)) this.begleite(k, b, dt);
    else if (this.ziel === -1) this.abschied(k, b, jetzt);
    else {
      // Niemand mehr da: Die Kamera bleibt stehen, wo sie zuletzt war.
      b.x = this.von.x;
      b.y = this.von.y;
      b.z = this.von.z;
      b.gier = this.von.gier;
      b.neigung = this.von.neigung;
    }
    b.rollen = 0;
    if (this.ziel >= 0) this.von = { x: b.x, y: b.y, z: b.z, gier: b.gier, neigung: b.neigung };
  }

  /** Fährt von `(x, y, z)` in eine Richtung, bis eine Wand kommt. Gibt den freien Anteil zurück. */
  private frei(k: Klient, x: number, y: number, z: number, dx: number, dy: number, dz: number): number {
    k.welt!.fahreKasten(x, y, z, x + dx, y + dy, z + dz, 0.14, 0.14, 0.14, MASKE_SPIELER, this.treffer);
    return this.treffer.anteil;
  }

  private abschied(k: Klient, b: Blick, jetzt: number): void {
    const s = this.von;
    const t = klemme((jetzt - this.seit) / 1100, 0, 1);
    const f = 1 - (1 - t) ** 3;
    const zurueck = 2.3 * f;
    const dx = Math.sin(s.gier) * zurueck;
    const dz = Math.cos(s.gier) * zurueck;
    const dy = 0.55 * f;
    const a = this.frei(k, s.x, s.y, s.z, dx, dy, dz);
    b.x = s.x + dx * a;
    b.y = s.y + dy * a;
    b.z = s.z + dz * a;
    b.gier = s.gier;
    // Blick senkt sich auf die eigene Figur am Boden
    const unten = -Math.atan2(b.y - (s.y - 1.35), Math.max(0.6, zurueck * a + 0.5));
    b.neigung = s.neigung + (unten - s.neigung) * f;
  }

  private begleite(k: Klient, b: Blick, dt: number): void {
    const z = this.z;
    if (this.neu) {
      this.gier = z.gier;
      this.neigung = z.neigung;
      this.weite = 0.2;
      this.neu = false;
    }
    const f = 1 - Math.exp(-dt * 11);
    this.gier += winkelDiff(this.gier, z.gier) * f;
    this.neigung += (klemme(z.neigung, -0.9, 0.7) - this.neigung) * f;
    const c = Math.cos(this.neigung);
    const s = Math.sin(this.neigung);
    const kopfX = z.x;
    const kopfY = z.y + 1.62 - 0.5 * z.duck;
    const kopfZ = z.z;
    const [sg, cg] = [Math.sin(this.gier), Math.cos(this.gier)];
    // Hinter und rechts über der Schulter
    const dx = sg * c * 1.9 + cg * 0.5;
    const dy = -s * 1.9 + 0.18;
    const dz = cg * c * 1.9 - sg * 0.5;
    const a = this.frei(k, kopfX, kopfY, kopfZ, dx, dy, dz);
    // Vor Wänden sofort heran, danach sanft wieder zurück
    this.weite = a < this.weite ? a : this.weite + (a - this.weite) * (1 - Math.exp(-dt * 5));
    b.x = kopfX + dx * this.weite;
    b.y = kopfY + dy * this.weite;
    b.z = kopfZ + dz * this.weite;
    b.gier = this.gier;
    b.neigung = this.neigung;
  }
}
