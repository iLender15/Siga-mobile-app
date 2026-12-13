import {
  accessVencido,
  borrarSesion,
  cargarSesion,
  guardarSesion,
  notificarSesionExpirada,
  refreshVencido,
  sesionDesdeLogin,
  type Sesion,
} from '@/lib/auth/sesion';
import { API_URL, TIEMPO_ESPERA_MS } from '@/lib/config';
import { registrarHoraServidor } from '@/lib/geo/reloj';

import type { LoginResponse, ProblemDetails } from './tipos';

/** Error HTTP con cuerpo ProblemDetails de la API. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly problema: ProblemDetails | null,
  ) {
    super(mensajeDeProblema(status, problema));
    this.name = 'ApiError';
  }

  /** 4xx distinto de 401/408/429: reintentar el mismo envío no cambiará el resultado. */
  get esDefinitivo(): boolean {
    return this.status >= 400 && this.status < 500 && ![401, 408, 429].includes(this.status);
  }
}

/** Sin conexión, DNS caído o tiempo de espera agotado: el envío puede reintentarse. */
export class ErrorDeRed extends Error {
  constructor(message = 'Sin conexión con el servidor SIGA.') {
    super(message);
    this.name = 'ErrorDeRed';
  }
}

export function mensajeDeProblema(status: number, p: ProblemDetails | null): string {
  if (p?.errors) {
    const primero = Object.values(p.errors).flat()[0];
    if (primero) return primero;
  }
  if (p?.detail) return p.detail;
  if (p?.title) return p.title;
  switch (status) {
    case 401:
      return 'Tu sesión expiró. Ingresá nuevamente.';
    case 403:
      return 'Tu rol no tiene permiso para esta acción.';
    case 404:
      return 'El registro no existe o no tenés acceso.';
    case 409:
      return 'El registro es inmutable o entra en conflicto con otro.';
    default:
      return `Error del servidor (${status}).`;
  }
}

export function mensajeDeError(e: unknown): string {
  if (e instanceof ApiError || e instanceof ErrorDeRed) return e.message;
  if (e instanceof Error) return e.message;
  return 'Ocurrió un error inesperado.';
}

type Consulta = Record<string, string | number | boolean | null | undefined>;

export interface OpcionesPeticion {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Consulta;
  autenticada?: boolean;
  timeoutMs?: number;
  headers?: Record<string, string>;
}

export function construirUrl(ruta: string, query?: Consulta): string {
  const url = `${API_URL}${ruta.startsWith('/') ? ruta : `/${ruta}`}`;
  if (!query) return url;
  const partes = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return partes.length ? `${url}?${partes.join('&')}` : url;
}

async function fetchConTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controlador.signal });
  } catch {
    throw new ErrorDeRed(
      controlador.signal.aborted ? 'El servidor tardó demasiado en responder.' : undefined,
    );
  } finally {
    clearTimeout(temporizador);
  }
}

async function leerProblema(r: Response): Promise<ProblemDetails | null> {
  try {
    const texto = await r.text();
    return texto ? (JSON.parse(texto) as ProblemDetails) : null;
  } catch {
    return null;
  }
}

// ---------- Renovación de token (una sola en vuelo aunque fallen varias peticiones a la vez) ----------
let renovacionEnCurso: Promise<Sesion | null> | null = null;

async function renovar(sesion: Sesion): Promise<Sesion | null> {
  if (refreshVencido(sesion)) return null;
  const r = await fetchConTimeout(
    construirUrl('/api/auth/refresh'),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ refreshToken: sesion.refreshToken }),
    },
    TIEMPO_ESPERA_MS,
  );
  if (r.status === 400 || r.status === 401) return null;
  if (!r.ok) throw new ApiError(r.status, await leerProblema(r));
  const nueva = sesionDesdeLogin((await r.json()) as LoginResponse);
  await guardarSesion(nueva);
  return nueva;
}

export async function renovarSesion(sesion: Sesion): Promise<Sesion | null> {
  renovacionEnCurso ??= renovar(sesion).finally(() => {
    renovacionEnCurso = null;
  });
  return renovacionEnCurso;
}

async function expirar(): Promise<never> {
  await borrarSesion();
  notificarSesionExpirada();
  throw new ApiError(401, null);
}

/** Token vigente, renovándolo si está por vencer. Lanza ApiError(401) si la sesión terminó. */
export async function tokenVigente(): Promise<string> {
  const sesion = await cargarSesion();
  if (!sesion) throw new ApiError(401, null);
  if (!accessVencido(sesion)) return sesion.accessToken;
  const nueva = await renovarSesion(sesion);
  if (!nueva) return expirar();
  return nueva.accessToken;
}

/** Petición JSON a la API SIGA con autenticación Bearer y un reintento tras renovar el token. */
export async function api<T>(ruta: string, opciones: OpcionesPeticion = {}): Promise<T> {
  const { method = 'GET', body, query, autenticada = true, timeoutMs = TIEMPO_ESPERA_MS } = opciones;

  const ejecutar = async (token?: string) => {
    const headers: Record<string, string> = { Accept: 'application/json', ...opciones.headers };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    return fetchConTimeout(
      construirUrl(ruta, query),
      { method, headers, body: body === undefined ? undefined : JSON.stringify(body) },
      timeoutMs,
    );
  };

  let respuesta = await ejecutar(autenticada ? await tokenVigente() : undefined);

  if (respuesta.status === 401 && autenticada) {
    const sesion = await cargarSesion();
    const nueva = sesion ? await renovarSesion(sesion) : null;
    if (!nueva) return expirar();
    respuesta = await ejecutar(nueva.accessToken);
    if (respuesta.status === 401) return expirar();
  }

  registrarHoraServidor(respuesta.headers.get('Date'));
  if (!respuesta.ok) throw new ApiError(respuesta.status, await leerProblema(respuesta));
  if (respuesta.status === 204) return undefined as T;
  const texto = await respuesta.text();
  return (texto ? JSON.parse(texto) : undefined) as T;
}
