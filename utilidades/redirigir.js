// Vuelve a la ficha de una internación con un aviso (?success= / ?error=).
// Si el pedido venía del modo "cargar datos", vuelve a ese modo para seguir cargando.
const volverAFicha = (res, id, tipo, mensaje) => {
  const modo = res.req && res.req.query && res.req.query.modo === 'cargar' ? 'modo=cargar&' : '';
  res.redirect(`/internaciones/${id}?${modo}${tipo}=${encodeURIComponent(mensaje)}`);
};

module.exports = { volverAFicha };
