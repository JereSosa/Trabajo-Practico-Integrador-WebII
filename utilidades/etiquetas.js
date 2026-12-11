// Nombres que se muestran en las vistas para los valores guardados en la base

const TIPOS_ALTA = {
  medica: 'Alta médica',
  voluntaria: 'Alta voluntaria',
  derivacion_externa: 'Derivación a otro centro',
  fallecimiento: 'Fallecimiento'
};

const ORIGENES = {
  turno: 'Turno',
  derivacion: 'Derivación médica',
  emergencia: 'Emergencia',
  admision: 'Admisión'
};

const ESTADOS_INTERNACION = { activa: 'Internado', alta: 'Alta', cancelada: 'Cancelada' };

module.exports = { TIPOS_ALTA, ORIGENES, ESTADOS_INTERNACION };
