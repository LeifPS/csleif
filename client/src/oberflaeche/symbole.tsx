import umrisse from '../../erzeugt/symbole.json';

const UMRISSE = umrisse as Record<string, { b: number; h: number; d: string }>;

/** Umriss einer Waffe, nachgezeichnet aus ihrem Modell. `mm` ist die Breite des Feldes in Millimetern der Waffe. */
export function WaffenZeichen(p: { id: string; klasse?: string }) {
  const u = UMRISSE[p.id];
  if (u === undefined) return null;
  return (
    <svg class={`waffenzeichen ${p.klasse ?? ''}`} viewBox={`-4 -4 ${u.b + 8} ${u.h + 8}`} style={{ '--seiten': u.b / u.h } as Record<string, number>} aria-hidden="true">
      <path d={u.d} fill-rule="evenodd" />
    </svg>
  );
}

const FORMEN = {
  blitz: 'M13 2 5 13.500h5.600L9.800 22 19 9.800h-6z',
  weste: 'M6 5h12v3H6zM5 10h14v3H5zM6 15h12v3H6zM9 20h6v2H9z',
  helm: 'M12 2c4.400 0 7 2.700 7 6.400V11H5V8.400C5 4.700 7.600 2 12 2zM6.500 13h11l-1 3h-9zM8.500 18h7l-1 3.500h-5z',
  zange: 'M9.200 2 12 6.500 14.800 2l1.700 1.200-2.700 6.200L19 20.600 16.600 22 12 12.600 7.400 22 5 20.600l5.200-11.200L7.500 3.200z',
  kopf: 'M12 2a7.500 7.500 0 0 1 7.500 7.500V13l-3 3v4.500h-9V16l-3-3V9.500A7.500 7.500 0 0 1 12 2zM7.500 10v2.400h9V10z',
  wand: 'M10.500 2h3v20h-3zM2 10.500h6v3H2zM16.500 9l5.500 3-5.500 3z',
  geschenk: 'M3 8h18v4H3zM5 13.500h6V21H5zM13 13.500h6V21h-6zM11 3l1 4-5-1.500zM13 3l-1 4 5-1.500z',
  kreislauf: 'M12 4a8 8 0 0 1 7.700 5.800l2.100-1L20.500 15 15 12.200l2.200-1.100A5.300 5.300 0 0 0 7.500 9.300L5 7.900A8 8 0 0 1 12 4zM3.500 9 9 11.800l-2.200 1.100a5.300 5.300 0 0 0 9.700 1.800l2.500 1.400A8 8 0 0 1 4.300 14.200l-2.100 1z',
} as const;
export type ZeichenArt = keyof typeof FORMEN;

export function Zeichen(p: { art: ZeichenArt }) {
  return (
    <svg class="zeichen" viewBox="0 0 24 24" aria-hidden="true">
      <path d={FORMEN[p.art]} fill-rule="evenodd" />
    </svg>
  );
}

export const watt = (n: number): string => `${n.toLocaleString('de-DE').replace('.', '\u202f')}\u202fW`;
