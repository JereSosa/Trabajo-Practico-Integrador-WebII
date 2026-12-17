// Agrega ?campo= a un aviso de error: la página marca ese campo para corregirlo (ver vistas/_borradores.pug)
const conCampo = (campo) => (campo ? `&campo=${encodeURIComponent(campo)}` : '');

// Vuelve a la ficha de una internación con un aviso (?success= / ?error=).
// Si el pedido venía del modo "cargar datos", vuelve a ese modo para seguir cargando.
const volverAFicha = (res, id, tipo, mensaje, campo) => {
  const modo = res.req && res.req.query && res.req.query.modo === 'cargar' ? 'modo=cargar&' : '';
  res.redirect(`/internaciones/${id}?${modo}${tipo}=${encodeURIComponent(mensaje)}${conCampo(campo)}`);
};

module.exports = { volverAFicha, conCampo };
