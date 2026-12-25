/**
 * Formwerkzeug: baut Modelle in Node aus Code. Übersicht und Beispiele stehen in LIESMICH.md.
 *
 * Maße in Metern, Winkel in Grad. y zeigt nach oben, x nach rechts, -z nach vorn (Blickrichtung).
 */
import type { Netz } from '../../client/src/bild/netzpaket.ts';
import { baueDrehkoerper, kuppe, type DrehMasse } from './dreh.ts';
import { baueHaube, baueHuelle, type Querschnitt } from './huelle.ts';
import { Koerper, Schweisser, dreheNormale, glaettbar, glatteNormalen, vieleckNormale } from './koerper.ts';
import { EINHEIT, betrag, determinante, drehung, einheit, lage, mal, normalenMatrix, punktMal, skalar, streckung, verschiebung, type AchsenName, type Matrix, type Punkt3 } from './matrix.ts';
import { wendel } from './pfad.ts';
import { WEICH, bauePrisma, baueQuader, type Fuge, type KantenName, type Relief, type Seite } from './prisma.ts';
import { baueRohr, type RohrEnde } from './rohr.ts';
import { kreis, vieleck, type Punkt2, type Umriss } from './umriss.ts';

export type { Netz } from '../../client/src/bild/netzpaket.ts';
export { backeVerdeckung, type VerdeckungsTeil, type VerdeckungsWahl } from './verdeckung.ts';
export { entpackeNetz, entpackeNetze, packeNetz, packeNetze } from './paket.ts';
export { kennzahlen, verlauf, type Kennzahlen } from './netz.ts';
export { lage, mal, punktMal, type AchsenName, type Matrix, type Punkt3 } from './matrix.ts';
export { bogenzug, kurve, wendel } from './pfad.ts';
export type { Querschnitt } from './huelle.ts';
export type { Fuge, KantenName, Relief, Seite } from './prisma.ts';
export type { RohrEnde } from './rohr.ts';
export { abgetastet, bogen, gedreht, gestreckt, kreis, langloch, linksherum, oval, rechteck, reihe, rund, symmetrisch, verschoben, versetzt, vieleck, type Punkt2, type Umriss } from './umriss.ts';

export interface Anstrich {
  /** #rrggbb */
  farbe: string;
  /** 0 spiegelt, 1 ist matt. Vorgabe 0.6. */
  rau?: number;
  metall?: number;
  /** 0 bis 1. */
  leuchten?: number;
  /** Anteil, mit dem die Teamfarbe die Farbe ersetzt. */
  team?: number;
  /** Helligkeit der Fasen gegenüber der Fläche. Vorgabe 1.25. */
  kante?: number;
}

/**
 * Richtung, in die ein Körper gebaut wird. Umrisse gelten so, wie man sie von der Spitze der Achse aus sieht:
 * z: x rechts, y oben. x: vorn (-z) rechts, y oben. y: x rechts, vorn (-z) oben. -z: links (-x) rechts, y oben.
 */
export type Achse = 'x' | 'y' | 'z' | '-x' | '-y' | '-z';

/** Gilt für jeden Körper, zusätzlich zum Stapel. */
export interface Setzung {
  ort?: Punkt3;
  /** Grad um x, y, z wie `Euler('XYZ')` in three. */
  drehung?: Punkt3;
  /** Nur für diesen Körper. */
  anstrich?: Anstrich;
}

export interface AchsWahl extends Setzung {
  /** Vorgabe z. */
  achse?: Achse;
}

/** Fase an der Stirn am Anfang der Achse, an ihrem Ende und an den Längskanten. */
export interface FaseJeKante {
  anfang?: number;
  ende?: number;
  laengs?: number;
}

interface LangWahl extends AchsWahl {
  /** Beginn entlang der Achse. Ohne Angabe liegt der Körper mittig. */
  von?: number;
  fugen?: readonly Fuge[];
  /** Eine Stufe ergibt eine Fase, mehrere eine Rundung. */
  stufen?: number;
  segmente?: number;
}

export interface QuaderWahl extends Setzung {
  /** Kanten ohne Fase: `'oben-links'` oder alle vier einer Seite mit `'unten'`. */
  ohne?: readonly KantenName[];
  /** Je Seite. Umrisse gelten von außen gesehen, Mitte der Fläche ist der Ursprung. */
  relief?: Partial<Record<Seite, readonly Relief[]>>;
}

export interface PrismaWahl extends Omit<LangWahl, 'segmente'> {
  fase?: number | FaseJeKante;
  /** Durchgehende Öffnungen. */
  loecher?: readonly Umriss[];
  /** Reliefs auf den Stirnflächen. `beide` liegt auf beiden Seiten an derselben Stelle des Umrisses. */
  relief?: { anfang?: readonly Relief[]; ende?: readonly Relief[]; beide?: readonly Relief[] };
  /** Knick in Grad, bis zu dem die Wand glatt schattiert wird. Vorgabe 35. */
  weich?: number;
  /** Größe des Umrisses am Ende der Achse gegenüber dem Anfang. */
  verjuengt?: number | readonly [number, number];
  /** Verschiebung des Umrisses am Ende der Achse, zum Beispiel für schräge Griffe. */
  versatz?: readonly [number, number];
}

export interface DrehWahl extends AchsWahl {
  /** Bricht scharfe Außenkanten des Profils. */
  fase?: number;
  stufen?: number;
  weich?: number;
  /** Das Profil ist ein geschlossener Umriss neben der Achse. */
  ring?: boolean;
  /** Farbe je Profilstrecke. */
  farben?: readonly (Anstrich | undefined)[];
}

export interface ZylinderWahl extends LangWahl {
  /** Radius am Ende der Achse, wenn er anders ist. */
  radius2?: number;
  /** Radius einer Bohrung. */
  innen?: number;
  /** Tiefe der Bohrung vom Ende der Achse aus. Ohne Angabe geht sie durch. */
  tiefe?: number;
  /** Farbe in der Bohrung. */
  innenAnstrich?: Anstrich;
}

export interface RohrWahl extends Setzung {
  /** Vorgabe `rund`. */
  enden?: RohrEnde | readonly [RohrEnde, RohrEnde];
  geschlossen?: boolean;
  /** Eigener Querschnitt in Vielfachen des Radius, zum Beispiel für Gurte und Schienen. Enden dann besser `flach`. */
  querschnitt?: Umriss;
  /** Wohin die y-Richtung des Querschnitts am Anfang zeigt. */
  oben?: Punkt3;
}

export interface HuellenWahl extends AchsWahl {
  /** Zusätzliche weiche Ringe zwischen zwei Querschnitten. Vorgabe 0: gerade verbunden. */
  zwischen?: number;
  /** Höhe runder Kappen, für beide Enden oder einzeln. 0 bleibt flach. */
  kappe?: number | readonly [number, number];
  /** Fase an flachen Enden. */
  fase?: number | readonly [number, number];
  /** Vorgabe 40. */
  weich?: number;
}

/** Radius, Leuchten usw. als Bytes, fertig für das Netz. */
type Ton = readonly [r: number, g: number, b: number, leuchten: number, rau: number, metall: number, team: number];

const byte = (x: number): number => Math.max(0, Math.min(255, Math.round(x)));

function tonVon(a: Anstrich, fase: boolean): Ton {
  if (!/^#[0-9a-f]{6}$/i.test(a.farbe)) throw new Error(`anstrich: „${a.farbe}“ ist keine Farbe der Art #rrggbb.`);
  const n = parseInt(a.farbe.slice(1), 16);
  const f = fase ? (a.kante ?? 1.25) : 1;
  return [byte((n >> 16) * f), byte(((n >> 8) & 255) * f), byte((n & 255) * f), byte((a.leuchten ?? 0) * 255), byte((a.rau ?? 0.6) * 255), byte((a.metall ?? 0) * 255), byte((a.team ?? 0) * 255)];
}

const ACHSEN: Record<Achse, Matrix> = {
  z: EINHEIT,
  x: [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1],
  y: [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1],
  '-z': [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1],
  '-x': [0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 0, 1],
  '-y': [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1],
};

export class Form {
  /** Erlaubte Abweichung runder Teile vom Kreis in Metern. Bestimmt die Segmentzahl, wo keine angegeben ist. */
  toleranz: number;
  private m: Matrix = EINHEIT;
  private farbe: Anstrich = { farbe: '#808080' };
  private readonly stapel: { m: Matrix; farbe: Anstrich }[] = [];
  /** Je Dreieck neun Zahlen. */
  private ort: number[] = [];
  private normale: number[] = [];
  /** Je Dreieck. */
  private ton: number[] = [];
  private fase: boolean[] = [];
  private readonly toene: Ton[] = [];
  private readonly tonNummer = new Map<string, number>();

  constructor(toleranz = 0.00015) {
    this.toleranz = toleranz;
  }

  get dreiecke(): number {
    return this.ton.length;
  }

  // -------------------------------------------------------------- Stapel

  /** Gilt für alle folgenden Körper bis zum Ende der Gruppe. */
  anstrich(a: Anstrich): this {
    this.farbe = a;
    return this;
  }

  /** Alle Lageänderungen wirken im schon verschobenen und gedrehten System, wie beim Zeichnen auf einer Leinwand. */
  schiebe(x: number, y: number, z: number): this {
    this.m = mal(this.m, verschiebung(x, y, z));
    return this;
  }

  drehe(achse: AchsenName, grad: number): this {
    this.m = mal(this.m, drehung(achse, grad));
    return this;
  }

  skaliere(x: number, y = x, z = x): this {
    this.m = mal(this.m, streckung(x, y, z));
    return this;
  }

  /** Kehrt die Richtung einer Achse um. Die Dreiecke bleiben richtig herum. */
  spiegle(achse: AchsenName): this {
    return this.skaliere(achse === 'x' ? -1 : 1, achse === 'y' ? -1 : 1, achse === 'z' ? -1 : 1);
  }

  /** Führt `bau` aus und stellt danach Lage und Anstrich wieder her. */
  gruppe(bau: () => void): this {
    this.stapel.push({ m: this.m, farbe: this.farbe });
    try {
      bau();
    } finally {
      const alt = this.stapel.pop()!;
      this.m = alt.m;
      this.farbe = alt.farbe;
    }
    return this;
  }

  // -------------------------------------------------------------- Wiederholen

  /** `bau` mehrfach im festen Abstand, mittig um die aktuelle Lage. */
  wiederhole(anzahl: number, schritt: Punkt3, bau: (i: number) => void): this {
    for (let i = 0; i < anzahl; i++) {
      const f = i - (anzahl - 1) / 2;
      this.gruppe(() => {
        this.schiebe(schritt[0] * f, schritt[1] * f, schritt[2] * f);
        bau(i);
      });
    }
    return this;
  }

  /** Gitter in der Ebene quer zur Achse, mittig. `spalte` und `zeile` zählen ab 0. */
  raster(spalten: number, zeilen: number, dx: number, dy: number, bau: (spalte: number, zeile: number) => void, achse: Achse = 'z'): this {
    const a = ACHSEN[achse];
    return this.wiederhole(zeilen, [a[4]! * dy, a[5]! * dy, a[6]! * dy], (z) => this.wiederhole(spalten, [a[0]! * dx, a[1]! * dx, a[2]! * dx], (s) => bau(s, z)));
  }

  /** `bau` rund um eine Achse verteilt. `winkel` unter 360 verteilt von 0 bis einschließlich `winkel`. */
  rundum(anzahl: number, achse: AchsenName, bau: (i: number) => void, winkel = 360): this {
    const schritt = winkel >= 360 ? 360 / anzahl : winkel / Math.max(1, anzahl - 1);
    for (let i = 0; i < anzahl; i++) {
      this.gruppe(() => {
        this.drehe(achse, schritt * i);
        bau(i);
      });
    }
    return this;
  }

  /** `bau` einmal so und einmal gespiegelt. `seite` ist 1 oder -1. */
  beidseitig(achse: AchsenName, bau: (seite: number) => void): this {
    this.gruppe(() => bau(1));
    return this.gruppe(() => {
      this.spiegle(achse);
      bau(-1);
    });
  }

  // -------------------------------------------------------------- Körper mit Kanten

  /** Quader um den Ursprung. `fase` für alle Kanten oder je Richtung [Kanten entlang x, y, z]. */
  quader(breite: number, hoehe: number, tiefe: number, fase: number | Punkt3 = 0, wahl: QuaderWahl = {}): this {
    return this.setze(baueQuader({ groesse: [breite, hoehe, tiefe], fase: typeof fase === 'number' ? [fase, fase, fase] : fase, ohne: wahl.ohne ?? [], relief: wahl.relief ?? {} }), wahl);
  }

  /** Umriss entlang der Achse in die Tiefe gezogen. */
  prisma(profil: Umriss, tiefe: number, wahl: PrismaWahl = {}): this {
    const f = typeof wahl.fase === 'object' ? wahl.fase : { anfang: wahl.fase, ende: wahl.fase, laengs: wahl.fase };
    const von = wahl.von ?? -tiefe / 2;
    const beide = wahl.relief?.beide ?? [];
    const k = bauePrisma(profil, {
      von,
      bis: von + tiefe,
      anfang: f.anfang ?? 0,
      ende: f.ende ?? 0,
      laengs: f.laengs ?? 0,
      stufen: wahl.stufen ?? 1,
      weich: wahl.weich ?? WEICH,
      loecher: wahl.loecher ?? [],
      fugen: wahl.fugen ?? [],
      reliefAnfang: [...beide, ...(wahl.relief?.anfang ?? [])],
      reliefEnde: [...beide, ...(wahl.relief?.ende ?? [])],
      verjuengt: typeof wahl.verjuengt === 'object' ? wahl.verjuengt : [wahl.verjuengt ?? 1, wahl.verjuengt ?? 1],
      versatz: wahl.versatz ?? [0, 0],
    });
    return this.setze(k, wahl, wahl.achse);
  }

  /** Block mit ebener Unterseite, der von `hoehe` hinten auf `vorn` abfällt. Unterkante bei y = 0. */
  keil(breite: number, hoehe: number, tiefe: number, vorn = 0, fase = 0, wahl: Setzung = {}): this {
    const t = tiefe / 2;
    const profil: Punkt2[] = [[-t, 0], [t, 0], [t, vorn], [-t, hoehe]];
    return this.prisma(profil, breite, { ...wahl, achse: 'x', fase });
  }

  // -------------------------------------------------------------- Runde Körper

  /**
   * Profil aus [Radius, Höhe] um die Achse gedreht. Endet es nicht auf der Achse, schließt eine ebene Scheibe ab.
   * Knicke bis `weich` Grad werden glatt schattiert, schärfere bleiben hart oder bekommen die Fase.
   */
  drehkoerper(profil: Umriss, segmente = 0, winkel = 360, wahl: DrehWahl = {}): this {
    const masse: DrehMasse = {
      segmente: segmente || this.segmente(Math.max(...profil.map((p) => p[0])), winkel),
      winkel,
      fase: wahl.fase ?? 0,
      stufen: wahl.stufen ?? 1,
      weich: wahl.weich ?? WEICH,
      ring: wahl.ring ?? false,
      farben: wahl.farben ?? [],
    };
    return this.setze(baueDrehkoerper(profil, masse), wahl, wahl.achse);
  }

  /** Zylinder oder Kegelstumpf mit gebrochenen Kanten, auf Wunsch mit Bohrung und Nuten. */
  zylinder(radius: number, laenge: number, fase = 0, wahl: ZylinderWahl = {}): this {
    const a = wahl.von ?? -laenge / 2;
    const e = a + laenge;
    const r2 = wahl.radius2 ?? radius;
    const profil: Punkt2[] = [];
    const farben: (Anstrich | undefined)[] = [];
    const dazu = (r: number, h: number, farbe?: Anstrich): void => {
      profil.push([r, h]);
      farben.push(farbe);
    };
    const durch = wahl.innen !== undefined && wahl.tiefe === undefined;
    dazu(durch ? wahl.innen! : 0, a);
    dazu(radius, a);
    let bisher = a;
    for (const f of [...(wahl.fugen ?? [])].sort((x, y) => x.bei - y.bei)) {
      const [u, o] = [f.bei - f.breite / 2, f.bei + f.breite / 2];
      const r = (h: number): number => radius + ((r2 - radius) * (h - a)) / laenge;
      if (u <= bisher || o >= e || f.tief >= Math.min(r(u), r(o)) - (wahl.innen ?? 0)) throw new Error(`fuge: Die Nut bei ${f.bei} passt nicht auf den Zylinder (${a} bis ${e}, Radius ${radius}).`);
      dazu(r(u), u, f.anstrich);
      dazu(r(u) - f.tief, u, f.anstrich);
      dazu(r(o) - f.tief, o, f.anstrich);
      dazu(r(o), o);
      bisher = o;
    }
    dazu(r2, e);
    if (wahl.innen !== undefined) {
      if (wahl.innen >= Math.min(radius, r2)) throw new Error('zylinder: Die Bohrung ist breiter als der Zylinder.');
      dazu(wahl.innen, e, wahl.innenAnstrich);
      if (!durch) {
        dazu(wahl.innen, e - wahl.tiefe!, wahl.innenAnstrich);
        dazu(0, e - wahl.tiefe!);
      }
    } else dazu(0, e);
    return this.drehkoerper(profil, wahl.segmente, 360, { ...wahl, fase, ring: durch, farben });
  }

  kugel(radius: number, wahl: AchsWahl & { segmente?: number } = {}): this {
    const s = wahl.segmente ?? this.segmente(radius);
    return this.drehkoerper(kuppe(0, radius, -90, 90, Math.max(4, Math.round(s / 2))), s, 360, wahl);
  }

  /** Flache Kuppe, die auf der Ebene steht, für Linsen, Knöpfe und Nieten. `hoehe` höchstens `radius`. */
  linse(radius: number, hoehe: number, wahl: AchsWahl & { segmente?: number } = {}): this {
    const r = (radius * radius + hoehe * hoehe) / (2 * hoehe);
    const start = (Math.acos(Math.min(1, radius / r)) * 180) / Math.PI;
    const s = wahl.segmente ?? this.segmente(radius);
    const bogen = kuppe(hoehe - r, r, start, 90, Math.max(3, Math.round(((90 - start) / 360) * s * 1.5)));
    return this.drehkoerper([[0, 0], [radius, 0], ...bogen.slice(1)], s, 360, { ...wahl, weich: 60 });
  }

  /** `laenge` misst zwischen den Mittelpunkten der Kuppen. Mit `radius2` entsteht ein Glied, das sich verjüngt. */
  kapsel(radius: number, laenge: number, wahl: AchsWahl & { radius2?: number; von?: number; segmente?: number } = {}): this {
    const r2 = wahl.radius2 ?? radius;
    const a = wahl.von ?? -laenge / 2;
    if (Math.abs(radius - r2) >= laenge) throw new Error('kapsel: Die Radien unterscheiden sich stärker, als die Kapsel lang ist.');
    // Die Wand berührt beide Kugeln, bei ungleichen Radien liegt der Übergang deshalb nicht am Äquator.
    const w = (Math.asin((radius - r2) / laenge) * 180) / Math.PI;
    const s = wahl.segmente ?? this.segmente(Math.max(radius, r2));
    const je = Math.max(2, Math.round(s / 4));
    return this.drehkoerper([...kuppe(a, radius, -90, w, je), ...kuppe(a + laenge, r2, w, 90, je)], s, 360, wahl);
  }

  /** Wulstring. `radius` reicht bis zur Mitte des Wulsts, `dicke` ist dessen Radius. */
  ring(radius: number, dicke: number, wahl: AchsWahl & { segmente?: number; wulst?: number } = {}): this {
    const profil = kreis(dicke, wahl.wulst ?? Math.max(8, this.segmente(dicke))).map((p): Punkt2 => [p[0] + radius, p[1], true]);
    return this.drehkoerper(profil, wahl.segmente, 360, { ...wahl, ring: true });
  }

  /**
   * Schlauch entlang eines Pfads aus `kurve`, `bogenzug`, `wendel` oder eigenen Punkten.
   * `radius` als Zahl, als Liste (gleichmäßig über die Länge verteilt) oder als Funktion des Wegs von 0 bis 1.
   */
  rohr(pfad: readonly Punkt3[], radius: number | readonly number[] | ((anteil: number) => number), segmente = 0, wahl: RohrWahl = {}): this {
    const r = typeof radius === 'function' ? radius : typeof radius === 'number' ? () => radius : (t: number) => ausListe(radius, t);
    let groesster = 0;
    for (let i = 0; i <= 16; i++) groesster = Math.max(groesster, r(i / 16));
    const s = segmente || Math.max(6, this.segmente(groesster));
    const enden = wahl.enden ?? 'rund';
    const k = baueRohr(pfad, {
      querschnitt: wahl.querschnitt ?? kreis(1, s),
      radius: r,
      enden: typeof enden === 'string' ? [enden, enden] : enden,
      geschlossen: wahl.geschlossen ?? false,
      oben: wahl.oben ?? null,
      weich: WEICH,
      kappenStufen: Math.max(2, Math.round(s / 4)),
    });
    return this.setze(k, wahl);
  }

  /** Drahtwendel um die Achse. `laenge` misst von Drahtmitte zu Drahtmitte, negative `windungen` drehen andersherum. */
  spule(radius: number, drahtradius: number, windungen: number, laenge: number, wahl: AchsWahl & { segmente?: number; draht?: number; enden?: RohrEnde; von?: number } = {}): this {
    const a = ACHSEN[wahl.achse ?? 'z'];
    const mitte = wahl.von === undefined ? 0 : wahl.von + laenge / 2;
    const pfad = wendel(radius, windungen, laenge, wahl.segmente ?? this.segmente(radius)).map((p) => punktMal(a, [p[0], p[1], p[2] + mitte]));
    return this.rohr(pfad, drahtradius, wahl.draht ?? 8, { ...wahl, enden: wahl.enden ?? 'rund' });
  }

  // -------------------------------------------------------------- Freie Formen

  /** Haut über mehrere Querschnitte gleicher Punktzahl, für Helme, Schalen, Griffe und Gliedmaßen. */
  huelle(querschnitte: readonly Querschnitt[], wahl: HuellenWahl = {}): this {
    const paar = (x: number | readonly [number, number] | undefined): readonly [number, number] => (typeof x === 'object' ? x : [x ?? 0, x ?? 0]);
    return this.setze(baueHuelle(querschnitte, { zwischen: wahl.zwischen ?? 0, kappen: paar(wahl.kappe), fasen: paar(wahl.fase), weich: wahl.weich ?? 40 }), wahl, wahl.achse);
  }

  /**
   * Gewölbter Deckel, steht auf der Ebene. Die Wand läuft in einem Bogen vom Umriss `unten` zum kleineren `oben`,
   * der flach abschließt; ein einzelner Punkt oder ein Faktor für `unten` geht auch.
   * `rundung` 2 ist eine Ellipse, 1 eine gerade Schräge, mehr wird kastenförmiger.
   */
  haube(unten: Umriss, oben: Umriss | number, hoehe: number, wahl: AchsWahl & { stufen?: number; rundung?: number; weich?: number } = {}): this {
    const ziel = typeof oben === 'number' ? unten.map((p): Punkt2 => [p[0] * oben, p[1] * oben]) : oben;
    return this.setze(baueHaube(unten, ziel, hoehe, wahl.stufen ?? 5, wahl.rundung ?? 2, wahl.weich ?? 40), wahl, wahl.achse);
  }

  // -------------------------------------------------------------- Kleinteile

  /** Schraubenkopf, der auf der Ebene sitzt. */
  schraube(radius: number, hoehe: number, wahl: AchsWahl & { antrieb?: 'sechskant' | 'schlitz' | 'kreuz' | 'keiner'; segmente?: number } = {}): this {
    const s = wahl.segmente ?? Math.max(12, this.segmente(radius));
    const b = radius * 0.28;
    const l = radius * 1.25;
    const antrieb = {
      sechskant: [vieleck(6, radius * 0.6)],
      schlitz: [[[-l / 2, -b / 2], [l / 2, -b / 2], [l / 2, b / 2], [-l / 2, b / 2]]],
      kreuz: [[[b, b], [b, l], [-b, l], [-b, b], [-l, b], [-l, -b], [-b, -b], [-b, -l], [b, -l], [b, -b], [l, -b], [l, b]].map(([x, y]): Punkt2 => [x! / 2, y! / 2])],
      keiner: [],
    }[wahl.antrieb ?? 'sechskant'] as Umriss[];
    const relief = antrieb.length > 0 ? { ende: [{ umriss: antrieb, hoehe: -hoehe * 0.6, fase: hoehe * 0.08 }] } : {};
    return this.prisma(kreis(radius, s), hoehe, { ...wahl, von: 0, fase: { ende: Math.min(hoehe * 0.35, radius * 0.2) }, relief });
  }

  // -------------------------------------------------------------- Bearbeiten

  /**
   * Verbiegt alles, was `bau` erzeugt, in der aktuellen Lage: `abbildung` bekommt jeden Punkt und liefert den neuen.
   * `kante` teilt vorher lange Dreiecke, ohne genug Ecken bleibt eine Biegung eckig.
   */
  verforme(abbildung: (x: number, y: number, z: number) => Punkt3, kante: number, bau: () => void): this {
    const ab = this.dreiecke;
    const m = this.m;
    this.gruppe(() => {
      this.m = EINHEIT;
      bau();
    });
    this.teile(kante, ab);
    const k = new Koerper();
    for (let d = ab; d < this.dreiecke; d++) k.vielecke.push({ p: this.dreieckAus(this.ort, d), n: this.dreieckAus(this.normale, d), fase: false, anstrich: null });
    k.verforme(abbildung);
    k.vielecke.forEach((v, i) => this.lege(ab + i, v.p, v.n!));
    this.wandle(ab, m);
    return this;
  }

  /** Teilt Dreiecke, bis keine Kante länger als `kante` ist. Gibt Verdeckung und Verformung mehr Ecken. */
  verfeinere(kante: number): this {
    this.teile(kante, 0);
    return this;
  }

  /** Berechnet alle bisherigen Normalen neu: Knicke bis `winkel` Grad werden glatt, schärfere hart. */
  glaette(winkel: number): this {
    const s = new Schweisser();
    const flaechen = this.ton.map((_, d) => {
      const p = this.dreieckAus(this.ort, d);
      return glaettbar(p.map((q) => s.nummer(q[0], q[1], q[2])), p, this.fase[d]!);
    });
    glatteNormalen(flaechen, winkel).forEach((n, d) => this.lege(d, null, n));
    return this;
  }

  /** Fügt eine andere Form oder ein fertiges Netz ein, in der aktuellen Lage und mit eigenen Farben. */
  fuege(teil: Form | Netz, matrix: Matrix = EINHEIT): this {
    const ab = this.dreiecke;
    if (teil instanceof Form) {
      for (let d = 0; d < teil.dreiecke; d++) this.dazu(teil.dreieckAus(teil.ort, d), teil.dreieckAus(teil.normale, d), this.tonnr(teil.toene[teil.ton[d]!]!), teil.fase[d]!);
    } else {
      const hole = (a: ArrayLike<number>, i: number): Punkt3 => [a[i * 3]!, a[i * 3 + 1]!, a[i * 3 + 2]!];
      for (let i = 0; i < teil.index.length; i += 3) {
        const e = [teil.index[i]!, teil.index[i + 1]!, teil.index[i + 2]!];
        const a = e[0]! * 4;
        const f = teil.farbe;
        this.dazu(e.map((j) => hole(teil.ort, j)), e.map((j) => hole(teil.normale, j)), this.tonnr([f[a]!, f[a + 1]!, f[a + 2]!, f[a + 3]!, teil.stoff[a]!, teil.stoff[a + 1]!, teil.stoff[a + 2]!]), false);
      }
    }
    this.wandle(ab, mal(this.m, matrix));
    return this;
  }

  /** Fasst gleiche Ecken zusammen und gibt das Netz aus. Die Form bleibt benutzbar. */
  fertig(): Netz {
    const s = new Schweisser();
    const nummern = new Map<string, number>();
    const ort: number[] = [];
    const normale: number[] = [];
    const farbe: number[] = [];
    const stoff: number[] = [];
    const index: number[] = [];
    for (let d = 0; d < this.dreiecke; d++) {
      const p = this.dreieckAus(this.ort, d);
      const n = this.dreieckAus(this.normale, d);
      const w = p.map((q) => s.nummer(q[0], q[1], q[2]));
      if (w[0] === w[1] || w[1] === w[2] || w[2] === w[0]) continue;
      const t = this.ton[d]!;
      for (let e = 0; e < 3; e++) {
        const r = n[e]!;
        const name = `${w[e]},${t},${Math.round(r[0] * 2000)},${Math.round(r[1] * 2000)},${Math.round(r[2] * 2000)}`;
        let nr = nummern.get(name);
        if (nr === undefined) {
          nr = nummern.size;
          nummern.set(name, nr);
          const ton = this.toene[t]!;
          ort.push(...s.orte[w[e]!]!);
          normale.push(...r);
          farbe.push(ton[0], ton[1], ton[2], ton[3]);
          stoff.push(ton[4], ton[5], ton[6], 255);
        }
        index.push(nr);
      }
    }
    return { ort: new Float32Array(ort), normale: new Float32Array(normale), farbe: new Uint8Array(farbe), stoff: new Uint8Array(stoff), index: new Uint32Array(index) };
  }

  // -------------------------------------------------------------- Innereien

  /** Segmente für einen Kreis, damit er höchstens um `toleranz` vom Vieleck abweicht. Vielfaches von 4. */
  private segmente(radius: number, winkel = 360): number {
    const je = Math.PI / Math.acos(Math.max(0.2, 1 - this.toleranz / Math.max(radius, 1e-9)));
    const voll = Math.min(48, Math.max(8, Math.ceil(je / 4 - 0.15) * 4));
    return winkel >= 360 ? voll : Math.max(2, Math.ceil((voll * winkel) / 360));
  }

  private setze(k: Koerper, wahl: Setzung, achse: Achse = 'z'): this {
    k.glaette(WEICH);
    const ab = this.dreiecke;
    const farbe = wahl.anstrich ?? this.farbe;
    for (const v of k.vielecke) {
      const t = this.tonnr(tonVon(v.anstrich ?? farbe, v.fase));
      for (let i = 1; i + 1 < v.p.length; i++) {
        const p = [v.p[0]!, v.p[i]!, v.p[i + 1]!];
        const n = [v.n![0]!, v.n![i]!, v.n![i + 1]!];
        this.dazu(p, v.fase ? zugewandt(p, n) : n, t, v.fase);
      }
    }
    this.wandle(ab, mal(mal(this.m, lage(wahl.ort, wahl.drehung)), ACHSEN[achse]));
    return this;
  }

  private tonnr(t: Ton): number {
    const name = t.join();
    let nr = this.tonNummer.get(name);
    if (nr === undefined) {
      nr = this.toene.push(t) - 1;
      this.tonNummer.set(name, nr);
    }
    return nr;
  }

  private dreieckAus(a: readonly number[], d: number): [Punkt3, Punkt3, Punkt3] {
    const i = d * 9;
    return [[a[i]!, a[i + 1]!, a[i + 2]!], [a[i + 3]!, a[i + 4]!, a[i + 5]!], [a[i + 6]!, a[i + 7]!, a[i + 8]!]];
  }

  private dazu(p: readonly Punkt3[], n: readonly Punkt3[], ton: number, fase: boolean): void {
    this.ton.push(ton);
    this.fase.push(fase);
    this.lege(this.dreiecke - 1, p, n);
  }

  private lege(d: number, p: readonly Punkt3[] | null, n: readonly Punkt3[]): void {
    for (let e = 0; e < 3; e++)
      for (let a = 0; a < 3; a++) {
        if (p !== null) this.ort[d * 9 + e * 3 + a] = p[e]![a]!;
        this.normale[d * 9 + e * 3 + a] = n[e]![a]!;
      }
  }

  private wandle(ab: number, m: Matrix): void {
    if (m === EINHEIT) return;
    const kehrt = determinante(m) < 0;
    const mn = normalenMatrix(m);
    for (let d = ab; d < this.dreiecke; d++) {
      const p = this.dreieckAus(this.ort, d).map((q) => punktMal(m, q));
      const n = this.dreieckAus(this.normale, d).map((q) => dreheNormale(mn, q));
      if (kehrt) {
        p.reverse();
        n.reverse();
      }
      this.lege(d, p, n);
    }
  }

  private teile(kante: number, ab: number): void {
    if (!(kante > 0)) return;
    // Jede Kante wird nur nach ihrer Länge beurteilt, deshalb teilen beide Nachbarn gleich und es entstehen keine Lücken.
    for (let runde = 0; runde < 12; runde++) {
      let geteilt = false;
      const ende = this.dreiecke;
      for (let d = ab; d < ende; d++) {
        const p = this.dreieckAus(this.ort, d);
        const n = this.dreieckAus(this.normale, d);
        const teile = teileDreieck(p, n, (a, b) => betrag([a[0] - b[0], a[1] - b[1], a[2] - b[2]]) > kante * (1 + 1e-6));
        if (teile === null) continue;
        geteilt = true;
        teile.forEach((t, i) => {
          if (i === 0) this.lege(d, t.p, t.n);
          else this.dazu(t.p, t.n, this.ton[d]!, this.fase[d]!);
        });
      }
      if (!geteilt) return;
    }
  }
}

/** An sehr spitzen Kanten zeigen die von den Nachbarflächen geliehenen Normalen fast von der Fase weg. Dort bleibt sie flach. */
function zugewandt(p: readonly Punkt3[], n: readonly Punkt3[]): readonly Punkt3[] {
  const g = einheit(vieleckNormale(p));
  const s = n.map((r) => skalar(r, g));
  return Math.max(...s) < -0.2 ? n : n.map((r, i) => (s[i]! < 0.2 ? g : r));
}

function ausListe(liste: readonly number[], t: number): number {
  const x = Math.max(0, Math.min(1, t)) * (liste.length - 1);
  const i = Math.min(Math.floor(x), liste.length - 2);
  return liste.length === 1 ? liste[0]! : liste[i]! + (liste[i + 1]! - liste[i]!) * (x - i);
}

/** Halbiert jede Kante, die `lang` nennt. Null, wenn keine dabei ist. */
function teileDreieck(p: readonly Punkt3[], n: readonly Punkt3[], lang: (a: Punkt3, b: Punkt3) => boolean): { p: Punkt3[]; n: Punkt3[] }[] | null {
  const wer = [0, 1, 2].map((i) => lang(p[i]!, p[(i + 1) % 3]!));
  const zahl = wer.filter(Boolean).length;
  if (zahl === 0) return null;
  const mitte = (i: number): [Punkt3, Punkt3] => {
    const j = (i + 1) % 3;
    const m = (a: Punkt3, b: Punkt3): Punkt3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    return [m(p[i]!, p[j]!), einheit(m(n[i]!, n[j]!))];
  };
  const ecke = (i: number): [Punkt3, Punkt3] => [p[i]!, n[i]!];
  const dreieck = (...e: [Punkt3, Punkt3][]): { p: Punkt3[]; n: Punkt3[] } => ({ p: e.map((x) => x[0]), n: e.map((x) => x[1]) });
  if (zahl === 3) {
    const [a, b, c] = [mitte(0), mitte(1), mitte(2)];
    return [dreieck(ecke(0), a, c), dreieck(a, ecke(1), b), dreieck(c, b, ecke(2)), dreieck(a, b, c)];
  }
  if (zahl === 1) {
    const i = wer.indexOf(true);
    const m = mitte(i);
    return [dreieck(ecke(i), m, ecke((i + 2) % 3)), dreieck(m, ecke((i + 1) % 3), ecke((i + 2) % 3))];
  }
  // Zwei Kanten: die Spitze dazwischen abtrennen, den Rest entlang der kürzeren Diagonale teilen.
  const i = (wer.indexOf(false) + 1) % 3;
  const [a, b, c] = [ecke(i), ecke((i + 1) % 3), ecke((i + 2) % 3)];
  const [ab, bc] = [mitte(i), mitte((i + 1) % 3)];
  const weite = (x: [Punkt3, Punkt3], y: [Punkt3, Punkt3]): number => betrag([x[0][0] - y[0][0], x[0][1] - y[0][1], x[0][2] - y[0][2]]);
  const rest = weite(a, bc) <= weite(ab, c) ? [dreieck(a, ab, bc), dreieck(a, bc, c)] : [dreieck(a, ab, c), dreieck(ab, bc, c)];
  return [dreieck(ab, b, bc), ...rest];
}
