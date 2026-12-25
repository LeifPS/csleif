import { PROTOKOLL } from '../shared/netz/nachrichten.ts';
import { RAUMCODE, SCHLUSS } from './codes.ts';
import type { SpielRaum } from './spielraum.ts';

// Hier nur Klassen und den Handler exportieren. Schon eine exportierte Konstante verhindert, dass der Worker startet.
export { SpielRaum } from './spielraum.ts';

export interface Env {
  RAUM: DurableObjectNamespace<SpielRaum>;
}

export default {
  async fetch(anfrage, env): Promise<Response> {
    const url = new URL(anfrage.url);
    if (url.pathname === '/api/gesund') return Response.json({ ok: true, protokoll: PROTOKOLL }, { headers: { 'Cache-Control': 'no-store' } });
    if (url.pathname.startsWith('/ws/')) return verbinde(anfrage, url, env);
    // Dateien aus dist/ liefert Cloudflare aus, ohne den Worker zu fragen. Was hier ankommt, gibt es nicht.
    return antwort(404, 'Das gibt es hier nicht.');
  },
} satisfies ExportedHandler<Env>;

async function verbinde(anfrage: Request, url: URL, env: Env): Promise<Response> {
  const code = url.pathname.slice('/ws/'.length);
  if (!RAUMCODE.test(code)) return antwort(400, 'Ein Raumcode hat 4 bis 8 Zeichen aus A bis Z und 2 bis 9.');
  if (anfrage.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return antwort(426, 'Hier geht es nur mit einem WebSocket weiter.');
  if (!darfVerbinden(anfrage.headers.get('Origin'), url)) return antwort(403, 'Von dieser Seite aus geht das nicht.');
  try {
    // Der Ort zählt nur beim ersten Aufruf für einen Code, danach bleibt das Objekt, wo es ist.
    return await env.RAUM.getByName(code, { locationHint: 'weur' }).fetch(anfrage);
  } catch (f) {
    console.error('Raum nicht erreichbar', f);
    // Warum ein Verbindungsaufbau scheitert, erfährt eine Seite nie. Deshalb annehmen und mit Grund schließen.
    const { 0: aussen, 1: innen } = new WebSocketPair();
    innen.accept();
    innen.close(SCHLUSS.unerreichbar, 'Der Spielserver ist gerade nicht erreichbar.');
    return new Response(null, { status: 101, webSocket: aussen });
  }
}

/** Andere Webseiten dürfen den Server nicht benutzen. localhost gehört zur Entwicklung mit Vite. */
function darfVerbinden(herkunft: string | null, ziel: URL): boolean {
  if (herkunft === null || !URL.canParse(herkunft)) return false;
  const von = new URL(herkunft);
  return von.host === ziel.host || von.hostname === 'localhost';
}

/** no-store, damit sich kein Browser merkt, dass eine Datei gerade fehlt. Für assets/ gälte das sonst ein Jahr lang. */
function antwort(status: number, text: string): Response {
  return new Response(text, { status, headers: { 'Cache-Control': 'no-store' } });
}
