import { File, UploadType } from 'expo-file-system';

import { ApiError, ErrorDeRed, construirUrl, renovarSesion, tokenVigente } from '@/lib/api/cliente';
import { syncApi } from '@/lib/api/endpoints';
import { cargarSesion } from '@/lib/auth/sesion';
import {
  escribirMeta,
  guardarPaquete,
  listarFotosPorEstado,
  listarOutbox,
  marcarArchivoSubido,
  marcarFotos,
  marcarOutbox,
  type FotoLocal,
} from '@/lib/db/repositorio';

import { sincronizar, type ResultadoSync } from './motor';

/** Fase A: PUT del binario crudo con su hash; el servidor recalcula y verifica el SHA-256. */
async function subirArchivo(foto: FotoLocal): Promise<void> {
  const archivo = new File(foto.ruta);
  if (!archivo.exists) throw new ApiError(410, { title: 'El archivo local de la fotografía no existe.' });

  const subir = async (token: string) => {
    try {
      return await archivo.upload(construirUrl(`/api/sync/fotografias/${foto.id}/archivo`), {
        httpMethod: 'PUT',
        uploadType: UploadType.BINARY_CONTENT,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': foto.mime,
          'X-Hash-Sha256': foto.hashSha256,
        },
      });
    } catch {
      throw new ErrorDeRed();
    }
  };

  let r = await subir(await tokenVigente());
  if (r.status === 401) {
    const sesion = await cargarSesion();
    const nueva = sesion ? await renovarSesion(sesion) : null;
    if (!nueva) throw new ApiError(401, null);
    r = await subir(nueva.accessToken);
  }
  // 201 creado, 200 ya existía (reintento): ambos confirman la subida.
  if (r.status === 200 || r.status === 201) return;
  let problema = null;
  try {
    problema = JSON.parse(r.body);
  } catch {
    /* cuerpo no JSON */
  }
  throw new ApiError(r.status, problema);
}

let enCurso: Promise<ResultadoSync> | null = null;

/** Sincroniza la cola del usuario actual. Llamadas concurrentes comparten la misma ejecución. */
export function sincronizarAhora(): Promise<ResultadoSync> {
  enCurso ??= (async () => {
    const sesion = await cargarSesion();
    if (!sesion) {
      return { sincronizados: 0, duplicados: 0, errores: 0, interrumpido: true, mensaje: 'No hay sesión activa.' };
    }
    const idUsuario = sesion.idUsuario;
    const resultado = await sincronizar({
      listarOutbox: (estados) => listarOutbox(idUsuario, estados),
      listarFotos: (estados) => listarFotosPorEstado(idUsuario, estados),
      marcarOutbox,
      marcarFotos,
      marcarArchivoSubido,
      subirArchivo,
      enviarLote: syncApi.lote,
      idDispositivo: `movil-${idUsuario.slice(0, 8)}`,
    });
    await escribirMeta('sync.ultima', new Date().toISOString());
    return resultado;
  })().finally(() => {
    enCurso = null;
  });
  return enCurso;
}

/** Descarga catálogos, estructura, campañas abiertas y tareas para operar sin conexión (RF-18). */
export async function descargarPaquete(): Promise<void> {
  const paquete = await syncApi.paqueteOffline(30);
  await guardarPaquete(paquete);
}

/** Ciclo completo: enviar lo pendiente y luego refrescar los datos de referencia. */
export async function cicloCompleto(): Promise<ResultadoSync> {
  const resultado = await sincronizarAhora();
  if (!resultado.interrumpido) {
    try {
      await descargarPaquete();
    } catch (e) {
      if (!(e instanceof ErrorDeRed)) throw e;
    }
  }
  return resultado;
}
