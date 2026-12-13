import { ApiError, ErrorDeRed, mensajeDeError } from '@/lib/api/cliente';
import type {
  CrearEventoRequest,
  CrearTareaRequest,
  EjecucionSincronizadaRequest,
  LoteSincronizacionRequest,
  LoteSincronizacionResponse,
  MetadatosFotografiaRequest,
} from '@/lib/api/tipos';
import type { EstadoSync, FotoLocal, ItemOutbox, TipoOutbox } from '@/lib/db/repositorio';

/**
 * Sincronización offline → servidor (§10.2, RF-19, RN-10, HU-04).
 *
 *  Fase A: sube cada binario pendiente (PUT idempotente verificado por SHA-256).
 *  Fase B: envía los registros en lotes transaccionales, en orden de dependencias
 *          (eventos → tareas → ejecuciones → fotografías).
 *
 * Todos los registros llevan UUID generado en el dispositivo, así que reintentar tras un corte es seguro:
 * el servidor responde "Duplicado" en lugar de crear otra fila. Un lote rechazado por validación se divide
 * en mitades hasta aislar el registro problemático, que queda en ERROR sin bloquear al resto.
 */

export interface DependenciasSync {
  listarOutbox(estados: EstadoSync[]): Promise<ItemOutbox[]>;
  listarFotos(estados: EstadoSync[]): Promise<FotoLocal[]>;
  marcarOutbox(claves: { tipo: TipoOutbox; id: string }[], estado: EstadoSync, error?: string | null): Promise<void>;
  marcarFotos(ids: string[], estado: EstadoSync, error?: string | null): Promise<void>;
  marcarArchivoSubido(id: string): Promise<void>;
  /** Sube el binario. Lanza ErrorDeRed si no hay conexión y ApiError ante respuestas de error. */
  subirArchivo(foto: FotoLocal): Promise<void>;
  enviarLote(lote: LoteSincronizacionRequest): Promise<LoteSincronizacionResponse>;
  idDispositivo?: string;
}

export interface ResultadoSync {
  sincronizados: number;
  duplicados: number;
  errores: number;
  /** El proceso se detuvo por falta de conexión o sesión; lo no enviado sigue en cola. */
  interrumpido: boolean;
  mensaje: string;
}

export const TAMANO_LOTE = 100;

type Pieza =
  | { tipo: 'Evento'; id: string; datos: CrearEventoRequest }
  | { tipo: 'Tarea'; id: string; datos: CrearTareaRequest }
  | { tipo: 'Ejecucion'; id: string; datos: EjecucionSincronizadaRequest }
  | { tipo: 'Fotografia'; id: string; datos: MetadatosFotografiaRequest };

class Interrupcion extends Error {}

export function metadatosDeFoto(f: FotoLocal): MetadatosFotografiaRequest {
  return {
    idFotografia: f.id,
    idEvento: f.idEvento,
    idTarea: f.idTarea,
    hashSha256: f.hashSha256,
    fechaHoraCaptura: f.fechaCaptura,
    ubicacion: { latitud: f.latitud, longitud: f.longitud },
  };
}

export function armarLote(piezas: Pieza[], idDispositivo?: string): LoteSincronizacionRequest {
  const lote: LoteSincronizacionRequest = { idDispositivo, eventos: [], tareas: [], ejecuciones: [], fotografias: [] };
  for (const p of piezas) {
    if (p.tipo === 'Evento') lote.eventos.push(p.datos);
    else if (p.tipo === 'Tarea') lote.tareas.push(p.datos);
    else if (p.tipo === 'Ejecucion') lote.ejecuciones.push(p.datos);
    else lote.fotografias.push(p.datos);
  }
  return lote;
}

export function trocear<T>(lista: T[], tamano: number): T[][] {
  const trozos: T[][] = [];
  for (let i = 0; i < lista.length; i += tamano) trozos.push(lista.slice(i, i + tamano));
  return trozos;
}

/** Errores que no se resuelven reintentando (detienen la sincronización sin marcar registros). */
function esInterrupcion(e: unknown): boolean {
  return e instanceof ErrorDeRed || (e instanceof ApiError && !e.esDefinitivo);
}

function dependeDeRechazado(p: Pieza, rechazados: Set<string>): boolean {
  if (p.tipo === 'Ejecucion') return rechazados.has(`Tarea:${p.id}`);
  if (p.tipo === 'Fotografia') {
    const { idEvento, idTarea } = p.datos;
    return (!!idEvento && rechazados.has(`Evento:${idEvento}`)) || (!!idTarea && rechazados.has(`Tarea:${idTarea}`));
  }
  return false;
}

export async function sincronizar(deps: DependenciasSync): Promise<ResultadoSync> {
  const r: ResultadoSync = { sincronizados: 0, duplicados: 0, errores: 0, interrumpido: false, mensaje: '' };

  /** Registros que el servidor rechazó: lo que depende de ellos no se envía (evita errores en cascada). */
  const rechazados = new Set<string>();

  const marcarPiezas = async (piezas: Pieza[], estado: EstadoSync, error: string | null = null) => {
    const fotos = piezas.filter((p) => p.tipo === 'Fotografia').map((p) => p.id);
    const otras = piezas.filter((p) => p.tipo !== 'Fotografia') as { tipo: TipoOutbox; id: string }[];
    await deps.marcarOutbox(otras.map(({ tipo, id }) => ({ tipo, id })), estado, error);
    await deps.marcarFotos(fotos, estado, error);
  };

  const enviar = async (piezas: Pieza[]): Promise<void> => {
    if (!piezas.length) return;
    try {
      const respuesta = await deps.enviarLote(armarLote(piezas, deps.idDispositivo));
      await marcarPiezas(piezas, 'SINCRONIZADO');
      r.sincronizados += respuesta.creados;
      r.duplicados += respuesta.duplicados;
    } catch (e) {
      if (esInterrupcion(e)) throw new Interrupcion(mensajeDeError(e));
      if (piezas.length === 1) {
        await marcarPiezas(piezas, 'ERROR', mensajeDeError(e));
        rechazados.add(`${piezas[0].tipo}:${piezas[0].id}`);
        r.errores += 1;
        return;
      }
      // Bisección: aísla el registro inválido sin descartar el resto del lote.
      const mitad = Math.ceil(piezas.length / 2);
      await enviar(piezas.slice(0, mitad));
      await enviar(piezas.slice(mitad));
    }
  };

  try {
    // ---- Fase A: binarios ----
    const fotosPendientes = await deps.listarFotos(['PENDIENTE_SYNC']);
    for (const foto of fotosPendientes.filter((f) => !f.archivoSubido)) {
      try {
        await deps.subirArchivo(foto);
        await deps.marcarArchivoSubido(foto.id);
        foto.archivoSubido = true;
      } catch (e) {
        if (esInterrupcion(e)) throw new Interrupcion(mensajeDeError(e));
        // 409: existe otra foto con ese UUID y distinto contenido. Evidencia que no puede subirse tal cual.
        await deps.marcarFotos([foto.id], 'ERROR', mensajeDeError(e));
        r.errores += 1;
      }
    }

    // ---- Fase B: datos estructurados, en orden de dependencias ----
    const cola = await deps.listarOutbox(['PENDIENTE_SYNC']);
    const de = <T extends TipoOutbox>(tipo: T) => cola.filter((i) => i.tipo === tipo);

    const grupos: Pieza[][] = [
      de('Evento').map((i) => ({ tipo: 'Evento', id: i.id, datos: i.payload as CrearEventoRequest })),
      de('Tarea').map((i) => ({ tipo: 'Tarea', id: i.id, datos: i.payload as CrearTareaRequest })),
      de('Ejecucion').map((i) => ({ tipo: 'Ejecucion', id: i.id, datos: i.payload as EjecucionSincronizadaRequest })),
      fotosPendientes
        .filter((f) => f.archivoSubido)
        .map((f) => ({ tipo: 'Fotografia', id: f.id, datos: metadatosDeFoto(f) })),
    ];

    for (const grupo of grupos) {
      // Lo que depende de un registro rechazado (ejecución de una tarea, fotos de un evento/tarea) no se envía.
      const bloqueadas = grupo.filter((p) => dependeDeRechazado(p, rechazados));
      if (bloqueadas.length) {
        await marcarPiezas(bloqueadas, 'ERROR', 'No se envió porque el registro del que depende fue rechazado por el servidor.');
        bloqueadas.forEach((p) => rechazados.add(`${p.tipo}:${p.id}`));
        r.errores += bloqueadas.length;
      }
      const enviables = grupo.filter((p) => !bloqueadas.includes(p));
      for (const trozo of trocear(enviables, TAMANO_LOTE)) await enviar(trozo);
    }
  } catch (e) {
    if (!(e instanceof Interrupcion)) throw e;
    r.interrumpido = true;
    r.mensaje = `Sincronización pausada: ${e.message} Se reintentará automáticamente.`;
    return r;
  }

  const total = r.sincronizados + r.duplicados;
  r.mensaje =
    total === 0 && r.errores === 0
      ? 'No había registros pendientes.'
      : `${total} registro(s) confirmados por el servidor` +
        (r.duplicados ? ` (${r.duplicados} ya estaban recibidos)` : '') +
        (r.errores ? `. ${r.errores} con error: revisalos en Sincronización.` : '.');
  return r;
}
