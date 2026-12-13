import * as SecureStore from 'expo-secure-store';

import type { LoginResponse, Rol } from '@/lib/api/tipos';

/**
 * Credenciales de sesión en el llavero/Keystore del dispositivo (RNF-05).
 * El access token también se mantiene en memoria para no leer SecureStore en cada petición.
 */
const CLAVE_SESION = 'siga.sesion';

const OPCIONES: SecureStore.SecureStoreOptions = {
  // Disponible tras el primer desbloqueo: la sincronización en segundo plano necesita leer el token.
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

export interface Sesion {
  accessToken: string;
  expiraEnUtc: string;
  refreshToken: string;
  refreshExpiraEnUtc: string;
  idUsuario: string;
  nombre: string;
  rol: Rol;
  idEmpresa: string | null;
}

let enMemoria: Sesion | null = null;
const oyentesExpiracion = new Set<() => void>();

export function sesionDesdeLogin(r: LoginResponse): Sesion {
  return {
    accessToken: r.accessToken,
    expiraEnUtc: r.expiraEnUtc,
    refreshToken: r.refreshToken,
    refreshExpiraEnUtc: r.refreshExpiraEnUtc,
    idUsuario: r.idUsuario,
    nombre: r.nombre,
    rol: r.rol,
    idEmpresa: r.idEmpresa,
  };
}

export async function cargarSesion(): Promise<Sesion | null> {
  if (enMemoria) return enMemoria;
  const crudo = await SecureStore.getItemAsync(CLAVE_SESION, OPCIONES);
  if (!crudo) return null;
  try {
    enMemoria = JSON.parse(crudo) as Sesion;
    return enMemoria;
  } catch {
    await SecureStore.deleteItemAsync(CLAVE_SESION, OPCIONES);
    return null;
  }
}

export function sesionActual(): Sesion | null {
  return enMemoria;
}

export async function guardarSesion(sesion: Sesion): Promise<void> {
  enMemoria = sesion;
  await SecureStore.setItemAsync(CLAVE_SESION, JSON.stringify(sesion), OPCIONES);
}

export async function borrarSesion(): Promise<void> {
  enMemoria = null;
  await SecureStore.deleteItemAsync(CLAVE_SESION, OPCIONES);
}

export function refreshVencido(sesion: Sesion, ahora = Date.now()): boolean {
  return Date.parse(sesion.refreshExpiraEnUtc) <= ahora;
}

/** El access token se considera vencido 60 s antes para evitar carreras con el reloj del servidor. */
export function accessVencido(sesion: Sesion, ahora = Date.now()): boolean {
  return Date.parse(sesion.expiraEnUtc) - 60_000 <= ahora;
}

/** Notifica que la sesión ya no puede renovarse (refresh revocado o vencido). */
export function alExpirarSesion(oyente: () => void): () => void {
  oyentesExpiracion.add(oyente);
  return () => oyentesExpiracion.delete(oyente);
}

export function notificarSesionExpirada(): void {
  oyentesExpiracion.forEach((o) => o());
}
