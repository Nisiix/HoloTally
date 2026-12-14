// Applica il tema salvato prima del primo disegno, per evitare il lampo del tema sbagliato.
// File separato (non inline) per rispettare la Content-Security-Policy script-src 'self'.
try {
  var t = localStorage.getItem('ht-tema');
  if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
} catch (e) {}
