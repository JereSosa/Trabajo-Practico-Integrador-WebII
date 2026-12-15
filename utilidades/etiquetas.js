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

// Una sola lista para el personal y los turnos: así se sabe qué médico puede atender cada turno.
// Clínica médica y "Otra" los puede atender cualquier médico
const ESPECIALIDADES = [
  'Clínica médica', 'Cardiología', 'Traumatología', 'Pediatría', 'Ginecología y obstetricia',
  'Cirugía general', 'Neumonología', 'Urología', 'Otra'
];
const PARA_TODOS = ['Clínica médica', 'Otra'];

module.exports = { TIPOS_ALTA, ORIGENES, ESTADOS_INTERNACION, ESPECIALIDADES, PARA_TODOS };
