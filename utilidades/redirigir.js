// Vuelve a la ficha de una internación con un aviso (?success= / ?error=)
const volverAFicha = (res, id, tipo, mensaje) =>
  res.redirect(`/internaciones/${id}?${tipo}=${encodeURIComponent(mensaje)}`);

module.exports = { volverAFicha };
