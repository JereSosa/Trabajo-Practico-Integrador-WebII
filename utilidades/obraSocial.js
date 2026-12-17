// Obra social del paciente: se elige de las más comunes del país o se escribe a mano con "Otra".
// El formulario manda obra_social (la opción elegida) y obra_social_otra (el nombre escrito si eligió "Otra").

const PARTICULAR = 'Particular (sin obra social)';
const OTRA = 'Otra';
const MAXIMO = 100;

const OBRAS_SOCIALES = [
  PARTICULAR,
  'PAMI',
  'DOSEP',
  'IOSFA',
  'Incluir Salud',
  'OSDE',
  'Swiss Medical',
  'Galeno',
  'Medifé',
  'Sancor Salud',
  'Omint',
  'Prevención Salud',
  'Federada Salud',
  'Accord Salud',
  'OSECAC',
  'OSPRERA',
  'OSUOMRA (UOM)',
  'Unión Personal',
  'OSPE'
];

const texto = (v) => (typeof v === 'string' ? v.trim() : '');

// Devuelve { valor } (null si no es obligatoria y quedó vacía) o { error }
function leerObraSocial(body, { obligatoria = true } = {}) {
  const elegida = texto(body.obra_social);
  const valor = elegida === OTRA ? texto(body.obra_social_otra) : elegida;

  if (!valor) {
    if (!obligatoria) return { valor: null };
    return {
      error: elegida === OTRA
        ? 'Escriba el nombre de la obra social.'
        : 'La obra social es obligatoria: elija una de la lista, "Particular" si no tiene u "Otra".',
      campo: elegida === OTRA ? 'obra_social_otra' : 'obra_social'
    };
  }
  if (valor.length > MAXIMO) return { error: `La obra social admite hasta ${MAXIMO} caracteres.`, campo: 'obra_social' };
  return { valor };
}

module.exports = { OBRAS_SOCIALES, OTRA, leerObraSocial };
