import type {
  CrearEventoRequest,
  CrearTareaRequest,
  Evento,
  RegistrarEjecucionRequest,
  Tarea,
} from '@/lib/api/tipos';
import type { Sesion } from '@/lib/auth/sesion';
import { obtenerDb } from '@/lib/db/basedatos';
import {
  encolar,
  guardarEnCache,
  guardarFoto,
  listarCache,
  obtenerCache,
  type NuevaFoto,
} from '@/lib/db/repositorio';

import { estimarCostos } from './costos';

/**
 * Altas de campo, siempre locales primero (offline-first): se guardan en la base cifrada y en la cola
 * outbox en una única transacción; el motor de sincronización las envía cuando haya conexión.
 */

export async function registrarEvento(sesion: Sesion, datos: CrearEventoRequest, fotos: NuevaFoto[]): Promise<Evento> {
  const [potrero, campana, tipo] = await Promise.all([
    obtenerCache('potrero', datos.idPotrero),
    obtenerCache('campana', datos.idCampana),
    obtenerCache('tipoEvento', datos.idTipoEvento),
  ]);
  if (!potrero || !campana || !tipo) throw new Error('Faltan datos de referencia. Sincronizá antes de registrar.');
  if (campana.idPotrero !== potrero.idPotrero) throw new Error('La campaña no corresponde al potrero elegido.');

  const evento: Evento = {
    idEvento: datos.idEvento,
    idCampana: campana.idCampana,
    nombreCampana: campana.nombreCampana,
    idPotrero: potrero.idPotrero,
    nombrePotrero: potrero.nombreCodigo,
    idEstablecimiento: potrero.idEstablecimiento,
    nombreEstablecimiento: potrero.nombreEstablecimiento,
    idTipoEvento: tipo.id,
    tipoEvento: tipo.nombre,
    categoriaEvento: tipo.categoria,
    subtipoAgente: datos.subtipoAgente ?? null,
    severidad: datos.severidad,
    fechaHoraOcurrencia: datos.fechaHoraOcurrencia,
    fechaHoraSincronizacion: '',
    ubicacion: datos.ubicacion,
    descripcion: datos.descripcion ?? null,
    idUsuarioRegistro: sesion.idUsuario,
    nombreUsuarioRegistro: sesion.nombre,
    estadoResolucion: 'Pendiente',
    estadoRegistro: 'Activo',
    idRegistroSustituto: null,
    cantidadFotografias: fotos.length,
    cantidadTareas: 0,
  };

  const db = await obtenerDb();
  await db.withTransactionAsync(async () => {
    await encolar({
      id: datos.idEvento,
      tipo: 'Evento',
      idUsuario: sesion.idUsuario,
      payload: datos,
      resumen: `${tipo.nombre} · ${potrero.nombreCodigo}`,
    });
    for (const f of fotos) await guardarFoto({ ...f, idEvento: datos.idEvento, idTarea: null });
    await guardarEnCache('evento', evento.idEvento, evento, evento.idCampana);
  });
  return evento;
}

export async function crearTarea(sesion: Sesion, datos: CrearTareaRequest): Promise<Tarea> {
  const [campana, tipo] = await Promise.all([
    obtenerCache('campana', datos.idCampana),
    obtenerCache('tipoTarea', datos.idTipoTarea),
  ]);
  if (!campana || !tipo) throw new Error('Faltan datos de referencia. Sincronizá antes de crear la tarea.');

  const tarea: Tarea = {
    idTarea: datos.idTarea,
    idCampana: campana.idCampana,
    nombreCampana: campana.nombreCampana,
    idPotrero: campana.idPotrero,
    nombrePotrero: campana.nombrePotrero,
    idEstablecimiento: campana.idEstablecimiento,
    nombreEstablecimiento: campana.nombreEstablecimiento,
    idTipoTarea: tipo.id,
    tipoTarea: tipo.nombre,
    descripcion: datos.descripcion ?? null,
    idUsuarioCreador: sesion.idUsuario,
    nombreUsuarioCreador: sesion.nombre,
    idUsuarioEjecutor: datos.idUsuarioEjecutor ?? null,
    nombreUsuarioEjecutor: datos.idUsuarioEjecutor === sesion.idUsuario ? sesion.nombre : null,
    esContratista: false,
    fechaProgramada: datos.fechaProgramada,
    fechaHoraInicio: null,
    fechaHoraRealizacion: null,
    costoManoObraServicio: 0,
    costoInsumos: 0,
    costoMaquinaria: 0,
    costoTotalCalculado: 0,
    estadoTarea: 'Pendiente',
    estadoRegistro: 'Activo',
    idRegistroSustituto: null,
    cantidadEventosOrigen: datos.idEventosOrigen?.length ?? 0,
  };

  const db = await obtenerDb();
  await db.withTransactionAsync(async () => {
    await encolar({
      id: datos.idTarea,
      tipo: 'Tarea',
      idUsuario: sesion.idUsuario,
      payload: datos,
      resumen: `${tipo.nombre} · ${campana.nombrePotrero}`,
    });
    await guardarEnCache('tarea', tarea.idTarea, tarea, tarea.idCampana);
  });
  return tarea;
}

export async function registrarEjecucion(
  sesion: Sesion,
  idTarea: string,
  ejecucion: RegistrarEjecucionRequest,
  fotos: NuevaFoto[],
): Promise<Tarea> {
  const tarea = await obtenerCache('tarea', idTarea);
  if (!tarea) throw new Error('La tarea no está disponible sin conexión. Sincronizá e intentá de nuevo.');
  if (tarea.estadoTarea !== 'Pendiente') throw new Error('La tarea ya fue realizada o cancelada.');

  const [insumos, maquinarias] = await Promise.all([listarCache('insumo'), listarCache('maquinaria')]);
  const costo = estimarCostos(ejecucion, insumos, maquinarias);
  const actualizada: Tarea = {
    ...tarea,
    estadoTarea: 'Realizada',
    fechaHoraInicio: ejecucion.fechaHoraInicio ?? null,
    fechaHoraRealizacion: ejecucion.fechaHoraRealizacion,
    costoManoObraServicio: costo.manoObra,
    costoInsumos: costo.insumos,
    costoMaquinaria: costo.maquinaria,
    costoTotalCalculado: costo.total,
    nombreUsuarioEjecutor: tarea.nombreUsuarioEjecutor ?? sesion.nombre,
  };

  const db = await obtenerDb();
  await db.withTransactionAsync(async () => {
    await encolar({
      id: idTarea,
      tipo: 'Ejecucion',
      idUsuario: sesion.idUsuario,
      payload: { ...ejecucion, idTarea },
      resumen: `Ejecución: ${tarea.tipoTarea} · ${tarea.nombrePotrero}`,
    });
    for (const f of fotos) await guardarFoto({ ...f, idEvento: null, idTarea });
    await guardarEnCache('tarea', idTarea, actualizada, tarea.idCampana);
  });
  return actualizada;
}
