import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { LADO_MAXIMO_FOTO } from '@/lib/config';
import type { NuevaFoto } from '@/lib/db/repositorio';
import { isoConZona } from '@/lib/util/formato';
import { aHex, uuidV7 } from '@/lib/util/uuid';

/**
 * Evidencia fotográfica (RF-12, RF-13, RN-06): la imagen se normaliza a JPEG, se guarda en el
 * almacenamiento privado de la app y se calcula su SHA-256 sobre los bytes exactos que se subirán.
 * Los metadatos (autor, instante, coordenadas) se fijan aquí y no se pueden editar después.
 */

export const MAX_ANTIGUEDAD_GALERIA_MS = 24 * 60 * 60_000;

export interface Captura {
  uri: string;
  width: number;
  height: number;
  origen: 'camara' | 'galeria';
  exif?: Record<string, unknown> | null;
}

export interface UbicacionCaptura {
  latitud: number;
  longitud: number;
  precisionM: number | null;
}

export class ErrorEvidencia extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ErrorEvidencia';
  }
}

function directorioEvidencias(): Directory {
  const dir = new Directory(Paths.document, 'evidencias');
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
}

/** EXIF "AAAA:MM:DD HH:MM:SS" (hora local de la cámara) → Date. */
export function parsearFechaExif(valor: unknown): Date | null {
  if (typeof valor !== 'string') return null;
  const m = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(valor);
  if (!m) return null;
  const [, a, mes, d, h, min, s] = m.map(Number);
  const fecha = new Date(a, mes - 1, d, h, min, s);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

/** Coordenadas EXIF (iOS y Android usan Ref N/S/E/W y valores positivos). */
export function coordenadasExif(exif: Record<string, unknown> | null | undefined): UbicacionCaptura | null {
  if (!exif) return null;
  const lat = Number(exif.GPSLatitude);
  const lon = Number(exif.GPSLongitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) return null;
  const signoLat = String(exif.GPSLatitudeRef ?? 'N').toUpperCase().startsWith('S') ? -1 : 1;
  const signoLon = String(exif.GPSLongitudeRef ?? 'E').toUpperCase().startsWith('W') ? -1 : 1;
  return { latitud: Math.abs(lat) * signoLat, longitud: Math.abs(lon) * signoLon, precisionM: null };
}

/**
 * Política para fotos de galería (SRS §8.7): se admiten solo si traen fecha de captura EXIF de las
 * últimas 24 h. La fecha y, si existen, las coordenadas EXIF se respetan como metadatos de la evidencia.
 */
export function validarFotoGaleria(
  exif: Record<string, unknown> | null | undefined,
  ahora = Date.now(),
): { fecha: Date; ubicacion: UbicacionCaptura | null } {
  const fecha = parsearFechaExif(exif?.DateTimeOriginal ?? exif?.DateTime);
  if (!fecha) {
    throw new ErrorEvidencia(
      'La foto no tiene fecha de captura (EXIF). Por seguridad de la evidencia, tomala con la cámara de SIGA.',
    );
  }
  if (fecha.getTime() > ahora + 5 * 60_000) {
    throw new ErrorEvidencia('La fecha de la foto es posterior a la hora actual.');
  }
  if (ahora - fecha.getTime() > MAX_ANTIGUEDAD_GALERIA_MS) {
    throw new ErrorEvidencia('Solo se aceptan fotos de galería tomadas en las últimas 24 horas.');
  }
  return { fecha, ubicacion: coordenadasExif(exif) };
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes as Uint8Array<ArrayBuffer>);
  return aHex(new Uint8Array(digest));
}

/** Normaliza, guarda y sella una captura. Devuelve la fila lista para `guardarFoto`. */
export async function procesarCaptura(
  captura: Captura,
  contexto: { idUsuario: string; idEvento?: string | null; idTarea?: string | null; ubicacion: UbicacionCaptura },
): Promise<NuevaFoto> {
  let fechaCaptura = new Date();
  let ubicacion = contexto.ubicacion;
  if (captura.origen === 'galeria') {
    const v = validarFotoGaleria(captura.exif);
    fechaCaptura = v.fecha;
    ubicacion = v.ubicacion ?? contexto.ubicacion;
  }

  const contextoImagen = ImageManipulator.manipulate(captura.uri);
  const mayor = Math.max(captura.width, captura.height);
  if (mayor > LADO_MAXIMO_FOTO) {
    contextoImagen.resize(captura.width >= captura.height ? { width: LADO_MAXIMO_FOTO } : { height: LADO_MAXIMO_FOTO });
  }
  const imagen = await contextoImagen.renderAsync();
  const guardada = await imagen.saveAsync({ compress: 0.72, format: SaveFormat.JPEG });

  const id = uuidV7();
  // Se leen los bytes del archivo temporal antes de tocar nada (mover y releer fallaba a veces con
  // ENOENT), se copia al almacenamiento privado y se verifica que la copia quedó íntegra.
  const origen = new File(guardada.uri);
  const bytes = await origen.bytes();
  if (bytes.length === 0) throw new ErrorEvidencia('La foto quedó vacía. Volvé a tomarla.');
  const hashSha256 = await sha256Hex(bytes);

  const destino = new File(directorioEvidencias(), `${id}.jpg`);
  await origen.copy(destino);
  if (!destino.exists || destino.size !== bytes.length) {
    throw new ErrorEvidencia('No se pudo guardar la foto en el teléfono. Volvé a tomarla.');
  }
  try {
    origen.delete();
  } catch {
    // El temporal lo limpia el sistema; no afecta la evidencia.
  }

  return {
    id,
    idEvento: contexto.idEvento ?? null,
    idTarea: contexto.idTarea ?? null,
    idUsuario: contexto.idUsuario,
    ruta: destino.uri,
    hashSha256,
    mime: 'image/jpeg',
    fechaCaptura: isoConZona(fechaCaptura),
    latitud: ubicacion.latitud,
    longitud: ubicacion.longitud,
    precisionM: ubicacion.precisionM,
    origen: captura.origen,
  };
}

/** Lee la foto en base64 (para el diagnóstico con IA). */
export async function base64DeFoto(ruta: string): Promise<string> {
  return new File(ruta).base64();
}
