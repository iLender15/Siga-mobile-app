import type {
  Campana,
  Catalogo,
  Establecimiento,
  Evento,
  Insumo,
  Maquinaria,
  PaqueteOffline,
  Potrero,
  Tarea,
  TipoEvento,
} from '@/lib/api/tipos';

import { obtenerDb } from './basedatos';

// ---------------------------------------------------------------------------------------------------
// Caché de datos de referencia
// ---------------------------------------------------------------------------------------------------

export interface TiposCache {
  cultivo: Catalogo;
  tipoEvento: TipoEvento;
  tipoTarea: Catalogo;
  insumo: Insumo;
  maquinaria: Maquinaria;
  establecimiento: Establecimiento;
  potrero: Potrero;
  campana: Campana;
  tarea: Tarea;
  evento: Evento;
}
export type TipoCache = keyof TiposCache;

type Fila = { id: string; padre: string | null; datos: unknown };

/** Extrae id y padre de cada entidad del paquete para indexarlas. */
function filasDelPaquete(p: PaqueteOffline): [TipoCache, Fila[]][] {
  return [
    ['cultivo', p.cultivos.map((x) => ({ id: x.id, padre: null, datos: x }))],
    ['tipoEvento', p.tiposEvento.map((x) => ({ id: x.id, padre: null, datos: x }))],
    ['tipoTarea', p.tiposTarea.map((x) => ({ id: x.id, padre: null, datos: x }))],
    ['insumo', p.insumos.map((x) => ({ id: x.id, padre: null, datos: x }))],
    ['maquinaria', p.maquinarias.map((x) => ({ id: x.id, padre: null, datos: x }))],
    ['establecimiento', p.establecimientos.map((x) => ({ id: x.idEstablecimiento, padre: null, datos: x }))],
    ['potrero', p.potreros.map((x) => ({ id: x.idPotrero, padre: x.idEstablecimiento, datos: x }))],
    ['campana', p.campanasAbiertas.map((x) => ({ id: x.idCampana, padre: x.idPotrero, datos: x }))],
    ['tarea', p.tareasPendientes.map((x) => ({ id: x.idTarea, padre: x.idCampana, datos: x }))],
    ['evento', p.eventosRecientes.map((x) => ({ id: x.idEvento, padre: x.idCampana, datos: x }))],
  ];
}

/**
 * Reemplaza la caché con un paquete nuevo en una transacción. Conserva las filas de registros locales
 * que aún no llegaron al servidor, para que no "desaparezcan" de las listas antes de sincronizarse.
 */
export async function guardarPaquete(paquete: PaqueteOffline): Promise<void> {
  const db = await obtenerDb();
  await db.withTransactionAsync(async () => {
    for (const [tipo, filas] of filasDelPaquete(paquete)) {
      await db.runAsync(
        `DELETE FROM cache WHERE tipo = ? AND id NOT IN
           (SELECT id FROM outbox WHERE estado <> 'SINCRONIZADO')`,
        tipo,
      );
      const sentencia = await db.prepareAsync(
        'INSERT OR REPLACE INTO cache (tipo, id, id_padre, datos) VALUES ($tipo, $id, $padre, $datos)',
      );
      try {
        for (const f of filas) {
          await sentencia.executeAsync({ $tipo: tipo, $id: f.id, $padre: f.padre, $datos: JSON.stringify(f.datos) });
        }
      } finally {
        await sentencia.finalizeAsync();
      }
    }
    await db.runAsync(
      'INSERT OR REPLACE INTO meta (clave, valor) VALUES (?, ?)',
      'paquete.generadoEn',
      paquete.generadoEnUtc,
    );
  });
}

export async function listarCache<T extends TipoCache>(tipo: T, idPadre?: string): Promise<TiposCache[T][]> {
  const db = await obtenerDb();
  const filas = idPadre
    ? await db.getAllAsync<{ datos: string }>('SELECT datos FROM cache WHERE tipo = ? AND id_padre = ?', tipo, idPadre)
    : await db.getAllAsync<{ datos: string }>('SELECT datos FROM cache WHERE tipo = ?', tipo);
  return filas.map((f) => JSON.parse(f.datos) as TiposCache[T]);
}

export async function obtenerCache<T extends TipoCache>(tipo: T, id: string): Promise<TiposCache[T] | null> {
  const db = await obtenerDb();
  const fila = await db.getFirstAsync<{ datos: string }>('SELECT datos FROM cache WHERE tipo = ? AND id = ?', tipo, id);
  return fila ? (JSON.parse(fila.datos) as TiposCache[T]) : null;
}

export async function guardarEnCache<T extends TipoCache>(
  tipo: T,
  id: string,
  datos: TiposCache[T],
  idPadre: string | null = null,
): Promise<void> {
  const db = await obtenerDb();
  await db.runAsync(
    'INSERT OR REPLACE INTO cache (tipo, id, id_padre, datos) VALUES (?, ?, ?, ?)',
    tipo,
    id,
    idPadre,
    JSON.stringify(datos),
  );
}

export async function leerMeta(clave: string): Promise<string | null> {
  const db = await obtenerDb();
  const fila = await db.getFirstAsync<{ valor: string | null }>('SELECT valor FROM meta WHERE clave = ?', clave);
  return fila?.valor ?? null;
}

export async function escribirMeta(clave: string, valor: string): Promise<void> {
  const db = await obtenerDb();
  await db.runAsync('INSERT OR REPLACE INTO meta (clave, valor) VALUES (?, ?)', clave, valor);
}

/** Al cambiar de usuario en el dispositivo se descarta la caché del anterior (aislamiento multi-tenant). */
export async function vaciarCache(): Promise<void> {
  const db = await obtenerDb();
  await db.execAsync("DELETE FROM cache; DELETE FROM meta WHERE clave LIKE 'paquete.%';");
}

// ---------------------------------------------------------------------------------------------------
// Outbox
// ---------------------------------------------------------------------------------------------------

export type EstadoSync = 'PENDIENTE_SYNC' | 'SINCRONIZADO' | 'ERROR';
export type TipoOutbox = 'Evento' | 'Tarea' | 'Ejecucion';

export interface ItemOutbox {
  id: string;
  tipo: TipoOutbox;
  idUsuario: string;
  payload: unknown;
  resumen: string | null;
  estado: EstadoSync;
  intentos: number;
  ultimoError: string | null;
  creadoEn: string;
  sincronizadoEn: string | null;
}

interface FilaOutbox {
  id: string;
  tipo: TipoOutbox;
  id_usuario: string;
  payload: string;
  resumen: string | null;
  estado: EstadoSync;
  intentos: number;
  ultimo_error: string | null;
  creado_en: string;
  sincronizado_en: string | null;
}

const deFilaOutbox = (f: FilaOutbox): ItemOutbox => ({
  id: f.id,
  tipo: f.tipo,
  idUsuario: f.id_usuario,
  payload: JSON.parse(f.payload),
  resumen: f.resumen,
  estado: f.estado,
  intentos: f.intentos,
  ultimoError: f.ultimo_error,
  creadoEn: f.creado_en,
  sincronizadoEn: f.sincronizado_en,
});

export async function encolar(item: {
  id: string;
  tipo: TipoOutbox;
  idUsuario: string;
  payload: unknown;
  resumen?: string;
}): Promise<void> {
  const db = await obtenerDb();
  // INSERT OR IGNORE: encolar dos veces el mismo UUID (doble toque) no duplica el registro.
  await db.runAsync(
    `INSERT OR IGNORE INTO outbox (id, tipo, id_usuario, payload, resumen, creado_en)
     VALUES (?, ?, ?, ?, ?, ?)`,
    item.id,
    item.tipo,
    item.idUsuario,
    JSON.stringify(item.payload),
    item.resumen ?? null,
    new Date().toISOString(),
  );
}

export async function listarOutbox(idUsuario: string, estados?: EstadoSync[]): Promise<ItemOutbox[]> {
  const db = await obtenerDb();
  const filtro = estados?.length ? `AND estado IN (${estados.map(() => '?').join(',')})` : '';
  const filas = await db.getAllAsync<FilaOutbox>(
    `SELECT * FROM outbox WHERE id_usuario = ? ${filtro} ORDER BY creado_en`,
    idUsuario,
    ...(estados ?? []),
  );
  return filas.map(deFilaOutbox);
}

export async function marcarOutbox(
  claves: { tipo: TipoOutbox; id: string }[],
  estado: EstadoSync,
  error: string | null = null,
): Promise<void> {
  if (!claves.length) return;
  const db = await obtenerDb();
  const ahora = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    for (const c of claves) {
      await db.runAsync(
        `UPDATE outbox SET estado = ?, ultimo_error = ?, intentos = intentos + 1,
           sincronizado_en = CASE WHEN ? = 'SINCRONIZADO' THEN ? ELSE sincronizado_en END
         WHERE tipo = ? AND id = ?`,
        estado,
        error,
        estado,
        ahora,
        c.tipo,
        c.id,
      );
    }
  });
}

/** Devuelve los ERROR a la cola para un nuevo intento manual. */
export async function reintentarErrores(idUsuario: string): Promise<void> {
  const db = await obtenerDb();
  await db.runAsync(
    "UPDATE outbox SET estado = 'PENDIENTE_SYNC', ultimo_error = NULL WHERE id_usuario = ? AND estado = 'ERROR'",
    idUsuario,
  );
  await db.runAsync(
    "UPDATE foto SET estado = 'PENDIENTE_SYNC', ultimo_error = NULL WHERE id_usuario = ? AND estado = 'ERROR'",
    idUsuario,
  );
}

/** Estado de sincronización por id de entidad (para las insignias de las listas). */
export async function estadosSync(idUsuario: string): Promise<Map<string, EstadoSync>> {
  const filas = await (await obtenerDb()).getAllAsync<{ id: string; estado: EstadoSync }>(
    "SELECT id, estado FROM outbox WHERE id_usuario = ? AND estado <> 'SINCRONIZADO'",
    idUsuario,
  );
  return new Map(filas.map((f) => [f.id, f.estado]));
}

/**
 * Descarta un registro que aún no se sincronizó (pendiente o con error): quita la cola, la copia
 * local y sus fotos. Devuelve las rutas de los archivos para que el llamador los elimine del disco.
 * Una tarea y su ejecución comparten id, así que se descartan juntas.
 */
export async function descartarRegistro(id: string, idUsuario: string): Promise<string[]> {
  const db = await obtenerDb();
  let rutas: string[] = [];
  await db.withTransactionAsync(async () => {
    const pendientes = await db.getAllAsync<{ tipo: TipoOutbox; estado: EstadoSync }>(
      'SELECT tipo, estado FROM outbox WHERE id = ? AND id_usuario = ?',
      id,
      idUsuario,
    );
    // Nunca se descarta algo que el servidor ya confirmó.
    if (!pendientes.length || pendientes.some((p) => p.estado === 'SINCRONIZADO')) return;
    const fotos = await db.getAllAsync<{ ruta: string }>(
      'SELECT ruta FROM foto WHERE (id_evento = ? OR id_tarea = ?) AND id_usuario = ?',
      id,
      id,
      idUsuario,
    );
    rutas = fotos.map((f) => f.ruta);
    await db.runAsync('DELETE FROM foto WHERE (id_evento = ? OR id_tarea = ?) AND id_usuario = ?', id, id, idUsuario);
    await db.runAsync('DELETE FROM outbox WHERE id = ? AND id_usuario = ?', id, idUsuario);
    await db.runAsync("DELETE FROM cache WHERE id = ? AND tipo IN ('tarea','evento')", id);
  });
  return rutas;
}

// ---------------------------------------------------------------------------------------------------
// Fotografías
// ---------------------------------------------------------------------------------------------------

export interface FotoLocal {
  id: string;
  idEvento: string | null;
  idTarea: string | null;
  idUsuario: string;
  ruta: string;
  hashSha256: string;
  mime: string;
  fechaCaptura: string;
  latitud: number;
  longitud: number;
  precisionM: number | null;
  origen: 'camara' | 'galeria';
  archivoSubido: boolean;
  estado: EstadoSync;
  intentos: number;
  ultimoError: string | null;
}

interface FilaFoto {
  id: string;
  id_evento: string | null;
  id_tarea: string | null;
  id_usuario: string;
  ruta: string;
  hash_sha256: string;
  mime: string;
  fecha_captura: string;
  latitud: number;
  longitud: number;
  precision_m: number | null;
  origen: 'camara' | 'galeria';
  archivo_subido: number;
  estado: EstadoSync;
  intentos: number;
  ultimo_error: string | null;
}

const deFilaFoto = (f: FilaFoto): FotoLocal => ({
  id: f.id,
  idEvento: f.id_evento,
  idTarea: f.id_tarea,
  idUsuario: f.id_usuario,
  ruta: f.ruta,
  hashSha256: f.hash_sha256,
  mime: f.mime,
  fechaCaptura: f.fecha_captura,
  latitud: f.latitud,
  longitud: f.longitud,
  precisionM: f.precision_m,
  origen: f.origen,
  archivoSubido: f.archivo_subido === 1,
  estado: f.estado,
  intentos: f.intentos,
  ultimoError: f.ultimo_error,
});

export type NuevaFoto = Omit<FotoLocal, 'archivoSubido' | 'estado' | 'intentos' | 'ultimoError'>;

export async function guardarFoto(f: NuevaFoto): Promise<void> {
  const db = await obtenerDb();
  await db.runAsync(
    `INSERT OR IGNORE INTO foto (id, id_evento, id_tarea, id_usuario, ruta, hash_sha256, mime, fecha_captura,
       latitud, longitud, precision_m, origen, creado_en)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    f.id,
    f.idEvento,
    f.idTarea,
    f.idUsuario,
    f.ruta,
    f.hashSha256,
    f.mime,
    f.fechaCaptura,
    f.latitud,
    f.longitud,
    f.precisionM,
    f.origen,
    new Date().toISOString(),
  );
}

export async function listarFotos(filtro: { idEvento?: string; idTarea?: string }): Promise<FotoLocal[]> {
  const db = await obtenerDb();
  const filas = filtro.idEvento
    ? await db.getAllAsync<FilaFoto>('SELECT * FROM foto WHERE id_evento = ? ORDER BY fecha_captura', filtro.idEvento)
    : await db.getAllAsync<FilaFoto>('SELECT * FROM foto WHERE id_tarea = ? ORDER BY fecha_captura', filtro.idTarea ?? '');
  return filas.map(deFilaFoto);
}

export async function listarFotosPorEstado(idUsuario: string, estados: EstadoSync[]): Promise<FotoLocal[]> {
  const db = await obtenerDb();
  const filas = await db.getAllAsync<FilaFoto>(
    `SELECT * FROM foto WHERE id_usuario = ? AND estado IN (${estados.map(() => '?').join(',')}) ORDER BY creado_en`,
    idUsuario,
    ...estados,
  );
  return filas.map(deFilaFoto);
}

export async function marcarArchivoSubido(id: string): Promise<void> {
  await (await obtenerDb()).runAsync('UPDATE foto SET archivo_subido = 1 WHERE id = ?', id);
}

export async function marcarFotos(ids: string[], estado: EstadoSync, error: string | null = null): Promise<void> {
  if (!ids.length) return;
  const db = await obtenerDb();
  await db.withTransactionAsync(async () => {
    for (const id of ids) {
      await db.runAsync(
        'UPDATE foto SET estado = ?, ultimo_error = ?, intentos = intentos + 1 WHERE id = ?',
        estado,
        error,
        id,
      );
    }
  });
}

export interface ResumenCola {
  pendientes: number;
  errores: number;
  fotosPendientes: number;
}

export async function resumenCola(idUsuario: string): Promise<ResumenCola> {
  const db = await obtenerDb();
  const o = await db.getFirstAsync<{ p: number; e: number }>(
    `SELECT SUM(estado = 'PENDIENTE_SYNC') AS p, SUM(estado = 'ERROR') AS e FROM outbox WHERE id_usuario = ?`,
    idUsuario,
  );
  const f = await db.getFirstAsync<{ p: number; e: number }>(
    `SELECT SUM(estado = 'PENDIENTE_SYNC') AS p, SUM(estado = 'ERROR') AS e FROM foto WHERE id_usuario = ?`,
    idUsuario,
  );
  return {
    pendientes: (o?.p ?? 0) + (f?.p ?? 0),
    errores: (o?.e ?? 0) + (f?.e ?? 0),
    fotosPendientes: f?.p ?? 0,
  };
}
