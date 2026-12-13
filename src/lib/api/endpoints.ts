import { TIEMPO_ESPERA_LOGIN_MS } from '@/lib/config';

import { api } from './cliente';
import type {
  Campana,
  CostoCampanaFila,
  CostosCampana,
  CrearTareaRequest,
  EficaciaFila,
  EvaluacionResponse,
  EventoDetalle,
  Evento,
  LineaTiempo,
  LoginResponse,
  LoteSincronizacionRequest,
  LoteSincronizacionResponse,
  Pagina,
  PaqueteOffline,
  Perfil,
  RegistrarEjecucionRequest,
  RegistrarEvaluacionRequest,
  ReporteEventos,
  Tarea,
  TareaDetalle,
  Usuario,
  ZonasProblematicas,
} from './tipos';

export const authApi = {
  login: (email: string, password: string) =>
    api<LoginResponse>('/api/auth/login', {
      method: 'POST',
      body: { email, password },
      autenticada: false,
      timeoutMs: TIEMPO_ESPERA_LOGIN_MS,
    }),
  logout: (refreshToken: string) =>
    api<void>('/api/auth/logout', { method: 'POST', body: { refreshToken } }),
  perfil: () => api<Perfil>('/api/auth/yo'),
  cambiarPassword: (passwordActual: string, passwordNueva: string) =>
    api<void>('/api/auth/password', { method: 'PUT', body: { passwordActual, passwordNueva } }),
};

export const syncApi = {
  paqueteOffline: (diasEventos = 30) =>
    api<PaqueteOffline>('/api/sync/paquete-offline', { query: { diasEventos }, timeoutMs: 60_000 }),
  lote: (lote: LoteSincronizacionRequest) =>
    api<LoteSincronizacionResponse>('/api/sync/lote', {
      method: 'POST',
      body: lote,
      timeoutMs: 60_000,
    }),
};

export const eventosApi = {
  listar: (q: { idPotrero?: string; idCampana?: string; pagina?: number; tamano?: number }) =>
    api<Pagina<Evento>>('/api/eventos', { query: q }),
  detalle: (id: string) => api<EventoDetalle>(`/api/eventos/${id}`),
};

export const tareasApi = {
  listar: (q: {
    asignadasAMi?: boolean;
    estadoTarea?: string;
    idCampana?: string;
    pagina?: number;
    tamano?: number;
  }) => api<Pagina<Tarea>>('/api/tareas', { query: q }),
  detalle: (id: string) => api<TareaDetalle>(`/api/tareas/${id}`),
  crear: (t: CrearTareaRequest) => api<Tarea>('/api/tareas', { method: 'POST', body: t }),
  asignar: (id: string, idUsuarioEjecutor: string, fechaProgramada?: string) =>
    api<Tarea>(`/api/tareas/${id}/asignacion`, {
      method: 'PUT',
      body: { idUsuarioEjecutor, fechaProgramada },
    }),
  ejecutar: (id: string, e: RegistrarEjecucionRequest) =>
    api<TareaDetalle>(`/api/tareas/${id}/ejecucion`, { method: 'POST', body: e }),
  evaluar: (id: string, e: RegistrarEvaluacionRequest) =>
    api<EvaluacionResponse>(`/api/tareas/${id}/evaluaciones`, { method: 'POST', body: e }),
  cancelar: (id: string) => api<Tarea>(`/api/tareas/${id}/cancelar`, { method: 'POST' }),
};

export const campanasApi = {
  detalle: (id: string) => api<Campana>(`/api/campanas/${id}`),
  historialPotrero: (idPotrero: string) =>
    api<Pagina<Campana>>(`/api/potreros/${idPotrero}/campanas`, { query: { tamano: 50 } }),
};

export const usuariosApi = {
  /** Operarios, ingenieros y contratistas asignables (requiere rol de gestión). */
  asignables: () =>
    api<Pagina<Usuario>>('/api/usuarios', { query: { estado: 'Activo', tamano: 100 } }),
};

export const reportesApi = {
  lineaTiempo: (idCampana: string) =>
    api<LineaTiempo>(`/api/reportes/campanas/${idCampana}/linea-tiempo`, { query: { tamano: 100 } }),
  costosCampana: (idCampana: string) => api<CostosCampana>(`/api/reportes/campanas/${idCampana}/costos`),
  costos: () => api<Pagina<CostoCampanaFila>>('/api/reportes/costos', { query: { tamano: 50 } }),
  eventos: (idCampana?: string) =>
    api<ReporteEventos>('/api/reportes/eventos', { query: { idCampana, tamano: 50 } }),
  eficacia: () =>
    api<Pagina<EficaciaFila>>('/api/reportes/eficacia-tratamientos', { query: { tamano: 50 } }),
  zonas: (agrupacion: 'potrero' | 'celda' = 'potrero') =>
    api<ZonasProblematicas>('/api/reportes/zonas-problematicas', {
      query: { agrupacion, tamano: 50, tamanoCeldaMetros: 100 },
    }),
};
