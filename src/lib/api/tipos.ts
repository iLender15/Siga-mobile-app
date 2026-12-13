/**
 * Contratos JSON de la API SIGA (ASP.NET Core serializa en camelCase).
 * Espejo de SigaApi/DTOs: mantener sincronizado al cambiar el backend.
 * Fechas: instantes ISO 8601 (UTC) como string; DateOnly como "AAAA-MM-DD".
 */

export type Rol = 'SuperAdmin' | 'AdminEmpresa' | 'Ingeniero' | 'Operario' | 'Contratista';
export type EstadoRegistro = 'Activo' | 'Inactivo' | 'Sustituido';
export type EstadoCampana = 'Planificada' | 'En Curso' | 'Finalizada' | 'Cancelada';
export type EstadoTarea = 'Pendiente' | 'Realizada' | 'Cancelada';
export type EstadoResolucion =
  | 'Pendiente'
  | 'En Tratamiento'
  | 'Resuelto'
  | 'Parcialmente Resuelto'
  | 'No Resuelto';
export type Severidad = 'Baja' | 'Media' | 'Alta' | 'Critica';
export type ResultadoEvaluacion = 'Totalmente' | 'Parcialmente' | 'No';
export type CategoriaEvento = 'Biologico' | 'Climatico';

export const SEVERIDADES: Severidad[] = ['Baja', 'Media', 'Alta', 'Critica'];
export const RESULTADOS_EVALUACION: ResultadoEvaluacion[] = ['Totalmente', 'Parcialmente', 'No'];

export interface Pagina<T> {
  items: T[];
  pagina: number;
  tamano: number;
  totalItems: number;
  totalPaginas: number;
}

export interface Coordenada {
  latitud: number;
  longitud: number;
}

export interface PoligonoGeoJson {
  type: 'Polygon';
  /** Anillos [[[longitud, latitud], ...]] */
  coordinates: number[][][];
}

// ---------- Auth ----------
export interface LoginResponse {
  accessToken: string;
  expiraEnUtc: string;
  refreshToken: string;
  refreshExpiraEnUtc: string;
  idUsuario: string;
  nombre: string;
  rol: Rol;
  idEmpresa: string | null;
}

export interface Perfil {
  idUsuario: string;
  nombreCompleto: string;
  email: string;
  rol: Rol;
  esExterno: boolean;
  idEmpresa: string | null;
  nombreEmpresa: string | null;
  establecimientosPermitidos: string[] | null;
}

// ---------- Catálogos ----------
export interface Catalogo {
  id: string;
  nombre: string;
  descripcion: string | null;
  estado: string;
}

export interface TipoEvento extends Catalogo {
  categoria: CategoriaEvento;
}

export interface Insumo extends Catalogo {
  idEmpresa: string | null;
  esGlobal: boolean;
  tipo: string;
  principioActivo: string | null;
  unidadMedida: string;
  precioReferencia: number | null;
}

export interface Maquinaria extends Catalogo {
  idEmpresa: string | null;
  esGlobal: boolean;
  tipo: string;
  marcaModelo: string | null;
  unidadCobro: 'Hora' | 'Hectarea';
  costoReferencia: number | null;
}

// ---------- Estructura ----------
export interface Establecimiento {
  idEstablecimiento: string;
  idEmpresa: string;
  nombreEmpresa: string;
  nombre: string;
  ubicacionDescripcion: string | null;
  coordenadasCentroide: Coordenada | null;
  superficieTotalHa: number | null;
  estado: string;
  cantidadPotrerosActivos: number;
  cantidadResponsablesVigentes: number;
}

export interface CampanaResumen {
  idCampana: string;
  nombreCampana: string;
  cultivo: string;
  estadoCampana: EstadoCampana;
  fechaInicioPreparacion: string;
  fechaFinCierre: string | null;
}

export interface Potrero {
  idPotrero: string;
  idEstablecimiento: string;
  nombreEstablecimiento: string;
  nombreCodigo: string;
  poligonoLimites: PoligonoGeoJson | null;
  superficieHa: number;
  superficieCalculadaHa: number | null;
  estado: string;
  situacion: string;
  campanaEnCurso: CampanaResumen | null;
  cantidadCampanas: number;
}

export interface Campana {
  idCampana: string;
  idPotrero: string;
  nombrePotrero: string;
  idEstablecimiento: string;
  nombreEstablecimiento: string;
  idCultivo: string;
  nombreCultivo: string;
  nombreCampana: string;
  fechaInicioPreparacion: string;
  fechaFinCierre: string | null;
  estadoCampana: EstadoCampana;
  estadoRegistro: EstadoRegistro;
  idRegistroSustituto: string | null;
  cantidadEventos: number;
  cantidadTareas: number;
  tareasRealizadas: number;
  costoAcumulado: number;
}

// ---------- Eventos ----------
export interface Evento {
  idEvento: string;
  idCampana: string;
  nombreCampana: string;
  idPotrero: string;
  nombrePotrero: string;
  idEstablecimiento: string;
  nombreEstablecimiento: string;
  idTipoEvento: string;
  tipoEvento: string;
  categoriaEvento: CategoriaEvento;
  subtipoAgente: string | null;
  severidad: Severidad;
  fechaHoraOcurrencia: string;
  fechaHoraSincronizacion: string;
  ubicacion: Coordenada | null;
  descripcion: string | null;
  idUsuarioRegistro: string;
  nombreUsuarioRegistro: string;
  estadoResolucion: EstadoResolucion;
  estadoRegistro: EstadoRegistro;
  idRegistroSustituto: string | null;
  cantidadFotografias: number;
  cantidadTareas: number;
}

export interface Fotografia {
  idFotografia: string;
  idEvento: string | null;
  idTarea: string | null;
  urlArchivo: string;
  hashSha256: string;
  idUsuarioAutor: string;
  nombreAutor: string;
  fechaHoraCaptura: string;
  ubicacion: Coordenada | null;
  estadoRegistro: EstadoRegistro;
}

export interface TareaVinculada {
  idTarea: string;
  tipoTarea: string;
  estadoTarea: EstadoTarea;
  estadoRegistro: EstadoRegistro;
  fechaProgramada: string;
  fechaHoraRealizacion: string | null;
  nombreEjecutor: string | null;
  solucionoProblema: ResultadoEvaluacion | null;
  fechaHoraComprobacion: string | null;
  tiempoTranscurridoHoras: number | null;
}

export interface EventoDetalle {
  evento: Evento;
  fotografias: Fotografia[];
  tareas: TareaVinculada[];
  versionesAnteriores: string[];
}

export interface CrearEventoRequest {
  idEvento: string;
  idCampana: string;
  idPotrero: string;
  idTipoEvento: string;
  subtipoAgente?: string | null;
  severidad: Severidad;
  fechaHoraOcurrencia: string;
  ubicacion: Coordenada;
  descripcion?: string | null;
}

// ---------- Tareas ----------
export interface Tarea {
  idTarea: string;
  idCampana: string;
  nombreCampana: string;
  idPotrero: string;
  nombrePotrero: string;
  idEstablecimiento: string;
  nombreEstablecimiento: string;
  idTipoTarea: string;
  tipoTarea: string;
  descripcion: string | null;
  idUsuarioCreador: string;
  nombreUsuarioCreador: string;
  idUsuarioEjecutor: string | null;
  nombreUsuarioEjecutor: string | null;
  esContratista: boolean;
  fechaProgramada: string;
  fechaHoraInicio: string | null;
  fechaHoraRealizacion: string | null;
  costoManoObraServicio: number;
  costoInsumos: number;
  costoMaquinaria: number;
  costoTotalCalculado: number;
  estadoTarea: EstadoTarea;
  estadoRegistro: EstadoRegistro;
  idRegistroSustituto: string | null;
  cantidadEventosOrigen: number;
}

export interface InsumoAplicado {
  idTareaInsumo: string;
  idInsumo: string;
  insumo: string;
  tipoInsumo: string;
  cantidadUtilizada: number;
  unidadMedida: string;
  dosisPorHa: number;
  costoUnitarioMomento: number;
  costoSubtotalInsumo: number;
}

export interface MaquinariaUtilizada {
  idTareaMaquinaria: string;
  idMaquinaria: string;
  maquinaria: string;
  tipoMaquinaria: string;
  unidadCobro: string;
  horasHectareasTrabajadas: number;
  costoAsociadoMaquinaria: number;
}

export interface EventoOrigen {
  idEventoTarea: string;
  idEvento: string;
  tipoEvento: string;
  subtipoAgente: string | null;
  severidad: Severidad;
  fechaHoraOcurrencia: string;
  estadoResolucion: EstadoResolucion;
  solucionoProblema: ResultadoEvaluacion | null;
  fechaHoraComprobacion: string | null;
  tiempoTranscurridoHoras: number | null;
  nombreEvaluador: string | null;
  observacionesResultado: string | null;
}

export interface TareaDetalle {
  tarea: Tarea;
  insumos: InsumoAplicado[];
  maquinarias: MaquinariaUtilizada[];
  eventosOrigen: EventoOrigen[];
  fotografias: Fotografia[];
  versionesAnteriores: string[];
}

export interface CrearTareaRequest {
  idTarea: string;
  idCampana: string;
  idTipoTarea: string;
  descripcion?: string | null;
  idUsuarioEjecutor?: string | null;
  fechaProgramada: string;
  idEventosOrigen?: string[];
}

export interface InsumoEjecucionRequest {
  idTareaInsumo?: string;
  idInsumo: string;
  cantidadUtilizada: number;
  unidadMedida?: string | null;
  dosisPorHa?: number | null;
  costoUnitario?: number | null;
}

export interface MaquinariaEjecucionRequest {
  idTareaMaquinaria?: string;
  idMaquinaria: string;
  horasHectareasTrabajadas: number;
  costoAsociado?: number | null;
}

export interface RegistrarEjecucionRequest {
  fechaHoraInicio?: string | null;
  fechaHoraRealizacion: string;
  costoManoObraServicio: number;
  insumos: InsumoEjecucionRequest[];
  maquinarias: MaquinariaEjecucionRequest[];
}

export interface EjecucionSincronizadaRequest extends RegistrarEjecucionRequest {
  idTarea: string;
}

export interface RegistrarEvaluacionRequest {
  idEvento: string;
  solucionoProblema: ResultadoEvaluacion;
  fechaHoraComprobacion: string;
  observaciones?: string | null;
}

export interface EvaluacionResponse {
  idEventoTarea: string;
  idEvento: string;
  idTarea: string;
  solucionoProblema: ResultadoEvaluacion;
  fechaHoraComprobacion: string;
  tiempoTranscurridoHoras: number;
  horasDesdeDeteccion: number;
  idUsuarioEvaluador: string;
  observaciones: string | null;
  estadoResolucionEvento: EstadoResolucion;
}

export interface Usuario {
  idUsuario: string;
  idEmpresa: string | null;
  nombreEmpresa: string | null;
  nombreCompleto: string;
  email: string;
  telefono: string | null;
  rol: Rol;
  esExterno: boolean;
  estado: string;
}

// ---------- Sincronización ----------
export interface MetadatosFotografiaRequest {
  idFotografia: string;
  idEvento?: string | null;
  idTarea?: string | null;
  hashSha256: string;
  fechaHoraCaptura: string;
  ubicacion: Coordenada;
}

export interface LoteSincronizacionRequest {
  idDispositivo?: string;
  eventos: CrearEventoRequest[];
  tareas: CrearTareaRequest[];
  ejecuciones: EjecucionSincronizadaRequest[];
  fotografias: MetadatosFotografiaRequest[];
}

export interface ResultadoItemSincronizacion {
  tipo: 'Evento' | 'Tarea' | 'Ejecucion' | 'Fotografia';
  id: string;
  estado: 'Creado' | 'Duplicado';
}

export interface LoteSincronizacionResponse {
  resultados: ResultadoItemSincronizacion[];
  creados: number;
  duplicados: number;
  fechaHoraServidor: string;
}

export interface ArchivoFotografiaResponse {
  idFotografia: string;
  hashSha256: string;
  tamanoBytes: number;
  tipoContenido: string;
  creado: boolean;
}

export interface PaqueteOffline {
  generadoEnUtc: string;
  cultivos: Catalogo[];
  tiposEvento: TipoEvento[];
  tiposTarea: Catalogo[];
  insumos: Insumo[];
  maquinarias: Maquinaria[];
  establecimientos: Establecimiento[];
  potreros: Potrero[];
  campanasAbiertas: Campana[];
  tareasPendientes: Tarea[];
  eventosRecientes: Evento[];
}

// ---------- Reportes ----------
export interface ItemLineaTiempo {
  tipo: string;
  id: string;
  fecha: string;
  titulo: string;
  detalle: string | null;
  estado: string | null;
  nombreUsuario: string | null;
  latitud: number | null;
  longitud: number | null;
  costo: number | null;
}

export interface LineaTiempo {
  campana: Campana;
  items: Pagina<ItemLineaTiempo>;
}

export interface CostoConcepto {
  concepto: string;
  cantidadTareas: number;
  costo: number;
}

export interface CostosCampana {
  campana: Campana;
  costoTotal: number;
  costoInsumos: number;
  costoMaquinaria: number;
  costoManoObraInterna: number;
  costoContratistas: number;
  tareasRealizadas: number;
  superficieHa: number;
  costoPorHectarea: number | null;
  porTipoTarea: CostoConcepto[];
  porInsumo: CostoConcepto[];
  porMaquinaria: CostoConcepto[];
}

export interface TotalPorTipoEvento {
  tipoEvento: string;
  categoria: CategoriaEvento;
  cantidad: number;
}

export interface ReporteEventos {
  detalle: Pagina<{
    potrero: string;
    campana: string;
    tipoEvento: string;
    categoria: string;
    cantidad: number;
    cantidadSeveridadAltaOCritica: number;
    ultimaOcurrencia: string;
  }>;
  totalesPorTipo: TotalPorTipoEvento[];
}

export interface EficaciaFila {
  tipoEvento: string;
  categoria: string;
  agente: string;
  tipoTarea: string;
  insumos: string;
  evaluaciones: number;
  totalmente: number;
  parcialmente: number;
  noSoluciono: number;
  porcentajeExito: number;
  indiceEficacia: number;
  promedioHorasResolucion: number | null;
  costoPromedio: number | null;
}

export interface ZonaPotreroFila {
  idPotrero: string;
  potrero: string;
  establecimiento: string;
  superficieHa: number;
  cantidadEventos: number;
  eventosBiologicos: number;
  eventosClimaticos: number;
  eventosPorHectarea: number | null;
  tipoMasFrecuente: string | null;
  ultimoEvento: string;
  latitud: number | null;
  longitud: number | null;
}

export interface ZonaCeldaFila {
  latitud: number;
  longitud: number;
  cantidadEventos: number;
  potrerosAfectados: number;
  tipoMasFrecuente: string | null;
}

export interface ZonasProblematicas {
  agrupacion: 'potrero' | 'celda';
  tamanoCeldaMetros: number | null;
  potreros: Pagina<ZonaPotreroFila> | null;
  celdas: Pagina<ZonaCeldaFila> | null;
}

export interface CostoCampanaFila {
  idCampana: string;
  campana: string;
  cultivo: string;
  estadoCampana: EstadoCampana;
  potrero: string;
  establecimiento: string;
  superficieHa: number;
  tareasRealizadas: number;
  costoInsumos: number;
  costoMaquinaria: number;
  costoManoObraInterna: number;
  costoContratistas: number;
  costoTotal: number;
}

/** Cuerpo RFC 7807 que devuelve la API ante errores. */
export interface ProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  errors?: Record<string, string[]>;
}
