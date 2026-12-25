/**
 * Musterstücke für das Formwerkzeug.
 *
 *   node tools/modellansicht/zeige.ts tools/modellansicht/probe.ts tafel bild.png --ansichten vorn,schraeg-vorn
 *   node tools/modellansicht/zeige.ts tools/modellansicht/probe.ts pruefgeraet bild.png --verdeckung 64,0.04,0.003
 */
import { Form, abgetastet, bogenzug, kreis, kurve, langloch, oval, rechteck, reihe, rund, symmetrisch, verschoben, vieleck, type Anstrich, type Punkt2 } from '../form/form.ts';

const GRAPHIT: Anstrich = { farbe: '#23272e', rau: 0.55, metall: 0.1, kante: 1.7 };
const STAHL: Anstrich = { farbe: '#5b6b7d', rau: 0.35, metall: 0.9 };
const KUPFER: Anstrich = { farbe: '#c8743a', rau: 0.3, metall: 1 };
const KERAMIK: Anstrich = { farbe: '#d9d4c7', rau: 0.25 };
const GUMMI: Anstrich = { farbe: '#15181d', rau: 0.9, kante: 1.5 };
const TEAM: Anstrich = { farbe: '#dfe9f5', rau: 0.4, team: 1, leuchten: 0.8 };
const WARNUNG: Anstrich = { farbe: '#ff5a36', rau: 0.5 };

/** Alle Körper auf einer Tafel, je Feld einer. Vorn ist -z. */
export function tafel(): Form {
  const f = new Form(0.0003);
  const felder: [Anstrich, () => void][] = [
    [STAHL, () => f.quader(0.07, 0.05, 0.04, 0.004, { relief: { vorn: [{ umriss: rechteck(0.045, 0.028, 0.004), hoehe: -0.004, anstrich: GRAPHIT, relief: [{ umriss: reihe(rechteck(0.003, 0.018, 0.0012), 5, 0.007), hoehe: 0.0025, anstrich: KUPFER }] }], oben: [{ umriss: langloch(0.04, 0.012), hoehe: 0, anstrich: TEAM }] } })],
    [GRAPHIT, () => f.quader(0.07, 0.05, 0.04, [0.012, 0.002, 0.002], { ohne: ['unten'] })],
    [KERAMIK, () => f.prisma(rechteck(0.07, 0.05, 0.016, 6), 0.04, { fase: 0.012, stufen: 4 })],
    [STAHL, () => f.prisma(rund([[-0.035, -0.025], [0.035, -0.025], [0.035, 0], [0, 0.005], [0, 0.025], [-0.035, 0.025]], 0.006), 0.036, { achse: '-z', fase: 0.0025, loecher: [verschoben(kreis(0.007), -0.018, 0.006), verschoben(langloch(0.025, 0.008), 0.012, -0.012)] })],
    [GRAPHIT, () => f.prisma(rechteck(0.05, 0.04, 0.008), 0.06, { achse: 'y', fase: 0.002, fugen: reihe([[0, 0]], 5, 0.009).map((p) => ({ bei: p[0]![0], breite: 0.0035, tief: 0.004, fase: 0.0008, anstrich: KUPFER })) })],
    [WARNUNG, () => f.keil(0.05, 0.05, 0.07, 0.012, 0.003, { ort: [0, -0.025, 0], drehung: [0, 90, 0] })],
    [STAHL, () => f.prisma(rechteck(0.05, 0.05, 0.006), 0.05, { achse: 'y', fase: 0.002, verjuengt: 0.55, versatz: [0.008, 0] })],
    [GRAPHIT, () => f.prisma(vieleck(6, 0.03), 0.04, { achse: '-z', fase: 0.003, relief: { ende: [{ umriss: vieleck(6, 0.02), hoehe: 0.004, relief: [{ umriss: kreis(0.011), hoehe: -0.006, anstrich: TEAM }] }] } })],

    [KERAMIK, () => f.drehkoerper([[0.012, -0.03], [0.03, -0.024], [0.014, -0.016], [0.026, -0.008], [0.013, 0], [0.022, 0.008], [0.012, 0.016], [0.018, 0.022], [0.009, 0.03]], 32, 360, { achse: 'y', fase: 0.0015, stufen: 3 })],
    [KUPFER, () => f.drehkoerper([[0.014, -0.02], [0.034, -0.02], [0.034, -0.01], [0.022, 0.02], [0.014, 0.02]], 32, 250, { achse: 'y', ring: true, fase: 0.002 })],
    [STAHL, () => f.zylinder(0.024, 0.05, 0.003, { achse: '-z', innen: 0.014, tiefe: 0.03, innenAnstrich: GUMMI, fugen: [{ bei: 0.004, breite: 0.005, tief: 0.003, fase: 0.0006, anstrich: TEAM }] })],
    [GRAPHIT, () => f.zylinder(0.03, 0.05, 0.002, { achse: 'y', radius2: 0.016 })],
    [KERAMIK, () => f.kugel(0.028)],
    [STAHL, () => f.linse(0.03, 0.012, { achse: '-z' }).ring(0.031, 0.004, { ort: [0, 0, 0] })],
    [GUMMI, () => f.kapsel(0.018, 0.04, { achse: 'y', radius2: 0.011 })],
    [KUPFER, () => f.ring(0.024, 0.008)],

    [GUMMI, () => f.rohr(kurve([[-0.035, -0.02, 0], [-0.01, 0.02, -0.01], [0.012, -0.018, 0.01], [0.035, 0.02, 0]], 10), (t) => 0.0025 + 0.002 * Math.cos(t * 19) ** 2)],
    [STAHL, () => f.rohr(bogenzug([[-0.03, -0.025, 0], [-0.03, 0.022, 0], [0.03, 0.022, 0], [0.03, -0.025, 0]], 0.014), 0.006, 0, { enden: 'flach' })],
    [KUPFER, () => f.spule(0.02, 0.0028, 7, 0.05, { achse: 'y' })],
    [GRAPHIT, () => f.rohr(kurve([[-0.03, 0, 0.012], [0, 0.026, -0.012], [0.03, 0, 0.012], [0, -0.026, -0.012]], 12, true), 0.006, 0, { geschlossen: true, querschnitt: rechteck(2, 0.7, 0.2, 2) })],
    [WARNUNG, () => f.huelle([{ bei: -0.03, umriss: oval(0.018, 0.012) }, { bei: -0.012, umriss: oval(0.014, 0.011) }, { bei: 0.01, umriss: oval(0.02, 0.014, 24, 3) }, { bei: 0.028, umriss: oval(0.014, 0.012), versatz: [0.006, 0] }], { achse: 'y', zwischen: 3, kappe: [0.004, 0.008] })],
    [STAHL, () => f.huelle([{ bei: -0.02, umriss: abgetastet(rechteck(0.06, 0.044), 32) }, { bei: 0.004, umriss: kreis(0.02, 32) }, { bei: 0.022, umriss: kreis(0.016, 32) }], { achse: '-z', zwischen: 4, fase: 0.0015 })],
    [KERAMIK, () => f.haube(rechteck(0.066, 0.05, 0.012), 0.55, 0.03, { achse: '-z' }).haube(kreis(0.012), 0, 0.012, { achse: '-z', ort: [0, 0, -0.029], anstrich: TEAM })],
    [GRAPHIT, () => f.verforme((x, y, z) => [x, y + 0.02 * Math.cos(x * 45) - 0.012, z], 0.006, () => f.quader(0.07, 0.014, 0.04, 0.002).raster(4, 1, 0.016, 0, () => f.quader(0.006, 0.004, 0.03, 0.001, { ort: [0, 0.008, 0], anstrich: KUPFER }), '-z'))],
  ];
  const [spalten, breit, hoch] = [8, 0.09, 0.085];
  felder.forEach(([farbe, bau], i) => {
    // Von vorn gesehen läuft x nach links.
    const [s, z] = [i % spalten, Math.floor(i / spalten)];
    f.gruppe(() => {
      f.schiebe(((spalten - 1) / 2 - s) * breit, (1 - z) * hoch, 0);
      f.anstrich({ farbe: '#33506f', rau: 0.7, kante: 1.4 }).quader(breit - 0.004, hoch - 0.004, 0.006, 0.0015, { ort: [0, 0, 0.034] });
      f.anstrich(farbe);
      bau();
      const antrieb = (['sechskant', 'schlitz', 'kreuz', 'keiner'] as const)[i % 4]!;
      f.anstrich(STAHL).raster(2, 2, breit - 0.014, hoch - 0.014, () => f.schraube(0.0028, 0.0018, { antrieb, achse: '-z', ort: [0, 0, 0.031] }), '-z');
    });
  });
  return f;
}

/** Handgerät aus benannten Teilen mit eigener Lage, wie es ein Spielmodell auch liefert. */
export function pruefgeraet(): Record<string, Form | { netz: Form; lage: readonly number[] }> {
  const gehaeuse = new Form().anstrich(GRAPHIT);
  const seite: Punkt2[] = rund([[-0.07, 0], [0.06, 0], [0.07, 0.012], [0.07, 0.034], [0.05, 0.046], [-0.055, 0.046], [-0.07, 0.03]], 0.004, 3);
  const felder = [
    { umriss: verschoben(rechteck(0.05, 0.02, 0.003), 0.012, 0.024), hoehe: -0.0025, relief: [{ umriss: reihe(langloch(0.014, 0.0026), 4, 0, 0.0046).map((l) => verschoben(l, 0.024, 0.024)), hoehe: -0.003, anstrich: GUMMI }] },
    { umriss: verschoben(kreis(0.009), -0.045, 0.024), hoehe: 0.0015, anstrich: STAHL },
  ];
  gehaeuse.prisma(seite, 0.036, { achse: 'x', fase: 0.003, relief: { beide: felder }, fugen: [{ bei: 0, breite: 0.0014, tief: 0.0012 }] });
  gehaeuse.beidseitig('x', () => gehaeuse.schraube(0.003, 0.0016, { achse: 'x', ort: [0.018, 0.0085, 0.052], anstrich: STAHL }));
  gehaeuse.anstrich(TEAM).beidseitig('x', () => gehaeuse.quader(0.0016, 0.0024, 0.07, 0.0006, { ort: [0.0182, 0.0395, -0.006] }));

  const griff = new Form().anstrich(GUMMI);
  const quer = (rx: number, rz: number): readonly Punkt2[] => oval(rx, rz, 24, 2.6);
  griff.huelle([{ bei: 0, umriss: quer(0.014, 0.02) }, { bei: 0.02, umriss: quer(0.0145, 0.018) }, { bei: 0.05, umriss: quer(0.0155, 0.021), versatz: [0, -0.006] }, { bei: 0.085, umriss: quer(0.0165, 0.024), versatz: [0, -0.014] }], { achse: '-y', zwischen: 3, fase: 0.003 });
  griff.anstrich({ ...GUMMI, farbe: '#2b3038' }).wiederhole(6, [0, -0.009, 0.0016], () => griff.beidseitig('x', () => griff.rohr(bogenzug([[0.0145, 0, -0.011], [0.0168, 0, 0], [0.0145, 0, 0.013]], 0.02), 0.0012, 6, { ort: [0, -0.045, 0.004] })));

  const kopf = new Form().anstrich(STAHL);
  kopf.zylinder(0.017, 0.03, 0.002, { achse: '-z', von: 0, innen: 0.012, tiefe: 0.02, innenAnstrich: GUMMI, fugen: [{ bei: 0.008, breite: 0.003, tief: 0.002, anstrich: KUPFER }] });
  kopf.anstrich(KERAMIK).drehkoerper([[0.009, 0], [0.0115, 0.002], [0.0085, 0.005], [0.011, 0.008], [0.008, 0.011], [0.0105, 0.014], [0.0075, 0.017], [0.006, 0.03]], 24, 360, { achse: '-z', fase: 0.0006, ort: [0, 0, -0.012] });
  kopf.anstrich(KUPFER).zylinder(0.0035, 0.03, 0.0008, { achse: '-z', von: 0.03, radius2: 0.002 }).kugel(0.0042, { ort: [0, 0, -0.061] });

  const spule = new Form().anstrich(GRAPHIT);
  spule.zylinder(0.008, 0.06, 0.001).anstrich(KUPFER).spule(0.0098, 0.0017, 12, 0.044);
  spule.anstrich(KERAMIK).beidseitig('z', () => spule.zylinder(0.0135, 0.006, 0.0012, { ort: [0, 0, 0.028] }));
  spule.anstrich(GUMMI).rohr(kurve([[0, 0, 0.03], [0.004, 0, 0.044], [0.01, -0.012, 0.05], [0.008, -0.02, 0.036]]), 0.0022);

  const buegel = new Form().anstrich(WARNUNG);
  const profil = symmetrisch([[0, -0.0015], [0.004, -0.0015], [0.004, 0.0015], [0, 0.0015]]);
  buegel.rohr(bogenzug([[0, 0, 0.016], [0, -0.03, 0.014], [0, -0.03, -0.022], [0, 0, -0.026]], 0.012), 1, 0, { querschnitt: profil, enden: 'flach', oben: [0, 0, 1] });

  return {
    gehaeuse,
    griff: { netz: griff, lage: [1, 0, 0, 0, 0, 0.97, 0.24, 0, 0, -0.24, 0.97, 0, 0, 0.004, 0.034, 1] },
    kopf: { netz: kopf, lage: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0.024, -0.066, 1] },
    spule: { netz: spule, lage: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0.059, 0.004, 1] },
    buegel: { netz: buegel, lage: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0.002, 0, 1] },
  };
}
