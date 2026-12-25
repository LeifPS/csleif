/** Freundlicher Hinweis für Handy und Tablet. */
export function Unterwegs() {
  return (
    <main class="start unterwegs">
      <div class="block">
        <h1 class="titel">
          <span>Kurz</span>
          <svg viewBox="0 0 24 40" aria-hidden="true">
            <path d="M16 1 4 22h8L8 39 20 16h-8z" />
          </svg>
          <span>schluss</span>
        </h1>
        <p class="vorspann">Dieses Spiel braucht Maus und Tastatur. Öffne die Seite an einem Computer, dann geht es los.</p>
        <p class="adresse">{location.host}</p>
      </div>
    </main>
  );
}
