import './stil.css';
import { h, render } from 'preact';
import { istKarte } from '../../shared/karten/index.ts';
import { App } from './app.tsx';
import { Unterwegs } from './oberflaeche/unterwegs.tsx';

/** Ohne Maus und Tastatur lässt sich das Spiel nicht bedienen. Ein Laptop mit Touchscreen hat beides und darf spielen. */
const nurFinger = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;

const ansicht = new URLSearchParams(location.search).get('ansicht');
if (ansicht !== null && istKarte(ansicht)) void import('./ansicht.ts').then((m) => m.starteAnsicht(ansicht));
else render(h(nurFinger ? Unterwegs : App, null), document.getElementById('wurzel')!);
