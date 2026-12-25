import { entpacke, type Paket } from '../../../shared/paket.ts';
import { entglaetteBild, type KartenKopf } from '../../../shared/karten/paket.ts';
import type { KartenId } from '../../../shared/karten/index.ts';
import schiessstand from '../../erzeugt/karten/schiessstand.bin?url';
import talsperre from '../../erzeugt/karten/talsperre.bin?url';

const ADRESSEN: Record<KartenId, string> = { schiessstand, talsperre };

/** Lädt ein gzip-Paket und packt es aus. */
export async function ladePaket<K extends object>(adresse: string): Promise<Paket<K>> {
  const antwort = await fetch(adresse);
  if (!antwort.ok || antwort.body === null) throw new Error(`${adresse}: ${antwort.status}`);
  const roh = await new Response(antwort.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return entpacke<K>(new Uint8Array(roh));
}

export interface KartenPaket {
  kopf: KartenKopf;
  teil(name: string): Uint8Array<ArrayBuffer>;
  bild1: Uint8Array<ArrayBuffer>;
  bild2: Uint8Array<ArrayBuffer>;
}

export async function ladeKartenPaket(id: KartenId): Promise<KartenPaket> {
  const p = await ladePaket<KartenKopf>(ADRESSEN[id]);
  const bild1 = p.teil('bild1');
  const bild2 = p.teil('bild2');
  entglaetteBild(bild1, p.kopf.lichtBreite, 4);
  entglaetteBild(bild2, p.kopf.lichtBreite, 4);
  return { kopf: p.kopf, teil: (name) => p.teil(name), bild1, bild2 };
}
