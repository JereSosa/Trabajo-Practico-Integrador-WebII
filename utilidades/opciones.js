// Valores frecuentes para cargar rápido la ficha clínica. Son atajos: los campos siguen aceptando
// cualquier otro valor escrito a mano, y lo que se guarda es siempre el dato exacto.

const SIGNOS = {
  presion: ['90/60', '100/70', '110/70', '120/80', '130/85', '140/90', '160/100'],
  frecuencia_cardiaca: [60, 70, 80, 90, 100, 110],
  frecuencia_respiratoria: [12, 14, 16, 18, 20, 24],
  temperatura: ['36.0', '36.5', '37.0', '37.5', '38.0', '38.5', '39.0'],
  saturacion_oxigeno: [90, 92, 94, 96, 98, 100]
};

const ENFERMERIA = {
  aspecto: ['Lúcido y orientado', 'Somnoliento', 'Desorientado', 'Piel normocoloreada', 'Pálido', 'Sudoroso', 'Hidratado', 'Deshidratado', 'Colaborador'],
  sintomas: ['Sin síntomas', 'Dolor', 'Fiebre', 'Náuseas', 'Vómitos', 'Mareos', 'Cefalea', 'Falta de aire', 'Tos', 'Diarrea'],
  plan: ['Control de signos vitales cada 4 horas', 'Control de diuresis', 'Cambios de posición cada 2 horas', 'Curación de herida', 'Hidratación oral', 'Reposo en cama', 'Dieta según indicación médica']
};

const MEDICA = {
  diagnosticos: ['Hipertensión arterial', 'Neumonía', 'Infección urinaria', 'Gastroenteritis', 'Insuficiencia cardíaca', 'Diabetes descompensada', 'Fractura', 'Apendicitis', 'EPOC reagudizado', 'Deshidratación', 'Dolor abdominal en estudio', 'Síndrome febril'],
  planes: ['Hidratación endovenosa', 'Antibioticoterapia', 'Analgesia', 'Reposo', 'Control de signos vitales', 'Dieta blanda', 'Interconsulta con especialista', 'Estudios complementarios'],
  observaciones: ['Dolor controlado', 'Buena evolución', 'Evolución estable', 'Requiere ajuste de analgesia', 'Sin cambios desde la última evaluación']
};

// Al elegir un medicamento se completan dosis, vía y frecuencia habituales (se pueden cambiar)
const MEDICAMENTOS = [
  { nombre: 'Paracetamol', dosis: '500 mg', via: 'oral', frecuencia: 'Cada 8 horas' },
  { nombre: 'Ibuprofeno', dosis: '400 mg', via: 'oral', frecuencia: 'Cada 8 horas' },
  { nombre: 'Dipirona', dosis: '1 g', via: 'intravenosa', frecuencia: 'Cada 8 horas' },
  { nombre: 'Amoxicilina', dosis: '500 mg', via: 'oral', frecuencia: 'Cada 8 horas' },
  { nombre: 'Ceftriaxona', dosis: '1 g', via: 'intravenosa', frecuencia: 'Cada 24 horas' },
  { nombre: 'Omeprazol', dosis: '20 mg', via: 'oral', frecuencia: 'Cada 24 horas' },
  { nombre: 'Enalapril', dosis: '10 mg', via: 'oral', frecuencia: 'Cada 12 horas' },
  { nombre: 'Metformina', dosis: '850 mg', via: 'oral', frecuencia: 'Cada 12 horas' },
  { nombre: 'Insulina corriente', dosis: 'Según glucemia', via: 'subcutanea', frecuencia: 'Antes de cada comida' },
  { nombre: 'Salbutamol', dosis: '2 disparos', via: 'inhalatoria', frecuencia: 'Cada 6 horas' },
  { nombre: 'Ondansetrón', dosis: '4 mg', via: 'intravenosa', frecuencia: 'Cada 8 horas' },
  { nombre: 'Enoxaparina', dosis: '40 mg', via: 'subcutanea', frecuencia: 'Cada 24 horas' }
];
const FRECUENCIAS = ['Cada 4 horas', 'Cada 6 horas', 'Cada 8 horas', 'Cada 12 horas', 'Cada 24 horas', 'Dosis única', 'Si hay dolor'];

// Estudios habituales según el tipo elegido
const ESTUDIOS = {
  laboratorio: ['Hemograma completo', 'Glucemia', 'Urea y creatinina', 'Ionograma', 'Hepatograma', 'Orina completa', 'Coagulograma'],
  radiografia: ['Tórax frente', 'Tórax frente y perfil', 'Abdomen de pie', 'Zona afectada'],
  tomografia: ['Cerebro sin contraste', 'Tórax', 'Abdomen y pelvis con contraste'],
  resonancia: ['Cerebro', 'Columna lumbar', 'Rodilla'],
  ecografia: ['Abdominal', 'Renal y vesical', 'Partes blandas'],
  electrocardiograma: ['Electrocardiograma de 12 derivaciones']
};
const RESULTADOS = ['Dentro de parámetros normales', 'Sin hallazgos patológicos', 'Valores alterados: ver detalle'];

const ALTA = {
  indicaciones: ['Reposo relativo', 'Dieta habitual', 'Dieta blanda', 'Continuar con la medicación indicada', 'Hidratación abundante'],
  seguimiento: ['Control por consultorio en 7 días', 'Control con su médico de cabecera', 'Volver ante fiebre o dolor intenso', 'Retirar puntos en 10 días']
};

module.exports = { SIGNOS, ENFERMERIA, MEDICA, MEDICAMENTOS, FRECUENCIAS, ESTUDIOS, RESULTADOS, ALTA };
