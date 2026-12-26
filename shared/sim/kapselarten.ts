/** Nummern der Kapseln, wie sie in `kapseln.json` stehen. */
export const KAPSEL_NEBEL = 0;
export const KAPSEL_BLITZ = 1;
export const KAPSEL_SPLITTER = 2;
export const KAPSEL_LICHTBOGEN = 3;
export const KAPSEL_STOERER = 4;

/** Kapseln zählen in Treffern und Abschussliste als Waffe `WAFFE_KAPSEL + Art`. */
export const WAFFE_KAPSEL = 100;

/** Ereignis `kapsel`: Wurf oder Auslösen. Das Abprallen hört jeder selbst, weil jeder die Bahn rechnet. */
export const KAPSEL_WURF = 0;
export const KAPSEL_LOEST_AUS = 1;
