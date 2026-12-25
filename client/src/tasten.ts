import { signal } from '@preact/signals';

const NAMEN: Record<string, string> = {
  Space: 'Leertaste',
  ShiftLeft: 'Umschalt',
  ShiftRight: 'Umschalt rechts',
  ControlLeft: 'Strg',
  ControlRight: 'Strg rechts',
  AltLeft: 'Alt',
  AltRight: 'Alt Gr',
  CapsLock: 'Feststelltaste',
  Tab: 'Tab',
  Enter: 'Eingabe',
  Backspace: 'Rücktaste',
  ArrowUp: 'Pfeil hoch',
  ArrowDown: 'Pfeil runter',
  ArrowLeft: 'Pfeil links',
  ArrowRight: 'Pfeil rechts',
  Maus0: 'Linke Maustaste',
  Maus1: 'Mausrad drücken',
  Maus2: 'Rechte Maustaste',
  Maus3: 'Daumentaste hinten',
  Maus4: 'Daumentaste vorn',
  RadHoch: 'Mausrad hoch',
  RadRunter: 'Mausrad runter',
};

/** Aufdruck der Tasten auf der angeschlossenen Tastatur, soweit der Browser ihn verrät. */
const aufdruck = signal<Map<string, string> | null>(null);

interface MitTastatur {
  keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> };
}
void (navigator as MitTastatur).keyboard
  ?.getLayoutMap?.()
  .then((m) => {
    aufdruck.value = m;
  })
  .catch(() => undefined);

export function tastenName(code: string): string {
  return NAMEN[code] ?? aufdruck.value?.get(code)?.toUpperCase() ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Ziffernblock ');
}
