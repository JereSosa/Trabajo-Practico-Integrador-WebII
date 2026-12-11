// Neon exige SSL, pero un PostgreSQL instalado en la propia PC normalmente no lo tiene.
const LOCALES = ['localhost', '127.0.0.1', '[::1]'];

// Opción `ssl` de pg según la cadena de conexión: false si la base es local
module.exports = function opcionSsl(url) {
  try {
    if (LOCALES.includes(new URL(url).hostname)) return false;
  } catch (_) { /* sin URL o con formato no estándar: se usa SSL */ }
  return { rejectUnauthorized: false };
};
