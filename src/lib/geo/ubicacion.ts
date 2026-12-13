import * as Location from 'expo-location';

import type { Coordenada } from '@/lib/api/tipos';
import { PRECISION_GPS_MAXIMA_M } from '@/lib/config';

import { desfaseServidorMs, verificarReloj } from './reloj';

/**
 * Posición tomada del hardware del teléfono (RNF-06). Nunca se acepta una coordenada escrita a mano.
 */
export interface Lectura extends Coordenada {
  precisionM: number | null;
  /** Instante del fix (ms). */
  marca: number;
  /** Lectura reciente reutilizada porque no se obtuvo un fix nuevo a tiempo. */
  reutilizada: boolean;
}

export class ErrorUbicacion extends Error {
  constructor(
    message: string,
    readonly codigo: 'sin-permiso' | 'gps-apagado' | 'simulada' | 'sin-senal' | 'reloj',
  ) {
    super(message);
    this.name = 'ErrorUbicacion';
  }
}

async function conTiempoLimite<T>(promesa: Promise<T>, ms: number): Promise<T | null> {
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<null>((resolver) => {
    temporizador = setTimeout(() => resolver(null), ms);
  });
  try {
    return await Promise.race([promesa, limite]);
  } finally {
    clearTimeout(temporizador);
  }
}

export async function asegurarPermisoUbicacion(): Promise<void> {
  const actual = await Location.getForegroundPermissionsAsync();
  if (actual.granted) return;
  const respuesta = await Location.requestForegroundPermissionsAsync();
  if (!respuesta.granted) {
    throw new ErrorUbicacion(
      'SIGA necesita la ubicación para registrar evidencia georreferenciada. Habilitala en Ajustes.',
      'sin-permiso',
    );
  }
}

/**
 * Obtiene la posición actual con alta precisión. Rechaza ubicaciones simuladas (apps de "fake GPS")
 * y un reloj del dispositivo adulterado, porque invalidarían la evidencia.
 */
export async function leerUbicacion(tiempoMaximoMs = 15_000): Promise<Lectura> {
  await asegurarPermisoUbicacion();
  if (!(await Location.hasServicesEnabledAsync())) {
    throw new ErrorUbicacion('El GPS está apagado. Activá la ubicación del teléfono.', 'gps-apagado');
  }

  let posicion = await conTiempoLimite(
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
    tiempoMaximoMs,
  );
  let reutilizada = false;
  if (!posicion) {
    // Sin fix a tiempo (bajo techo, arboleda): se admite una lectura de los últimos 2 minutos.
    posicion = await Location.getLastKnownPositionAsync({ maxAge: 120_000, requiredAccuracy: 200 });
    reutilizada = true;
  }
  if (!posicion) {
    throw new ErrorUbicacion('No se obtuvo señal GPS. Probá a cielo abierto y reintentá.', 'sin-senal');
  }
  if (posicion.mocked) {
    throw new ErrorUbicacion(
      'Se detectó una ubicación simulada. Desactivá las apps de GPS falso para registrar evidencia.',
      'simulada',
    );
  }

  const reloj = verificarReloj(reutilizada ? null : posicion.timestamp, desfaseServidorMs());
  if (!reloj.confiable) throw new ErrorUbicacion(reloj.motivo!, 'reloj');

  return {
    latitud: posicion.coords.latitude,
    longitud: posicion.coords.longitude,
    precisionM: posicion.coords.accuracy ?? null,
    marca: posicion.timestamp,
    reutilizada,
  };
}

export const precisionSuficiente = (l: Pick<Lectura, 'precisionM'>) =>
  l.precisionM != null && l.precisionM <= PRECISION_GPS_MAXIMA_M;

export function describirPrecision(precisionM: number | null): string {
  if (precisionM == null) return 'precisión desconocida';
  if (precisionM <= 10) return `excelente (±${Math.round(precisionM)} m)`;
  if (precisionM <= PRECISION_GPS_MAXIMA_M) return `buena (±${Math.round(precisionM)} m)`;
  return `baja (±${Math.round(precisionM)} m)`;
}
