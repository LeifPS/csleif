/** Raumcode in der Adresse /ws/<code>. 0 und 1 fehlen, weil man sie mit O und I verwechselt. */
export const RAUMCODE = /^[A-Z2-9]{4,8}$/;

/**
 * Schließcodes der WebSockets. Bei 4000 bis 4499 verbindet sich der Client nicht von selbst neu, bei allen anderen
 * (auch 1006 nach einem Abriss) schon. Der Schließgrund ist immer ein Satz für den Spieler.
 */
export const SCHLUSS = {
  /** Raum voll, Raum mit älterer Spielversion oder unbrauchbare Nachrichten. */
  abgewiesen: 4000,
  /** Der Client ist älter als der Server. Seite neu laden hilft. */
  veraltet: 4001,
  /** Derselbe Platz wird über eine neuere Verbindung gespielt. Neu verbinden würde wiederum die andere verdrängen. */
  ersetzt: 4002,
  /** Lange kam nichts mehr an, etwa weil der Tab im Hintergrund liegt. */
  still: 4003,
  /** Das Objekt wurde neu gestartet, die Partie gibt es nicht mehr. */
  neustart: 4500,
  /** Fehler im Spiel. */
  stoerung: 4501,
  /** Das Objekt antwortet nicht, etwa weil das Tageskontingent verbraucht ist. */
  unerreichbar: 4503,
} as const;
