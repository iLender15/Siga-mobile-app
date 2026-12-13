import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ErrorDeRed } from '@/lib/api/cliente';
import { campanasApi, eventosApi, reportesApi, tareasApi, usuariosApi } from '@/lib/api/endpoints';
import type {
  CrearEventoRequest,
  CrearTareaRequest,
  Evento,
  RegistrarEjecucionRequest,
  RegistrarEvaluacionRequest,
  Tarea,
} from '@/lib/api/tipos';
import { estadosSync, listarCache, listarFotos, obtenerCache, type EstadoSync, type NuevaFoto } from '@/lib/db/repositorio';
import { crearTarea, registrarEjecucion, registrarEvento } from '@/lib/dominio/registros';
import { useAuth } from '@/stores/auth';
import { useSync } from '@/stores/sync';

/**
 * Lecturas: primero la base local (funciona sin señal); el detalle se completa con la API si hay red.
 * Todas las claves locales empiezan con 'local' para invalidarlas juntas tras cada sincronización.
 */
export const claves = {
  local: ['local'] as const,
  catalogos: ['local', 'catalogos'] as const,
  potreros: ['local', 'potreros'] as const,
  campanas: ['local', 'campanas'] as const,
  eventos: ['local', 'eventos'] as const,
  tareas: ['local', 'tareas'] as const,
  evento: (id: string) => ['evento', id] as const,
  tarea: (id: string) => ['tarea', id] as const,
  fotos: (f: { idEvento?: string; idTarea?: string }) => ['local', 'fotos', f] as const,
};

function useIdUsuario(): string {
  return useAuth((s) => s.sesion?.idUsuario ?? '');
}

export function useCatalogos() {
  return useQuery({
    queryKey: claves.catalogos,
    queryFn: async () => {
      const [cultivos, tiposEvento, tiposTarea, insumos, maquinarias, establecimientos] = await Promise.all([
        listarCache('cultivo'),
        listarCache('tipoEvento'),
        listarCache('tipoTarea'),
        listarCache('insumo'),
        listarCache('maquinaria'),
        listarCache('establecimiento'),
      ]);
      const porNombre = <T extends { nombre: string }>(a: T, b: T) => a.nombre.localeCompare(b.nombre, 'es');
      return {
        cultivos: cultivos.sort(porNombre),
        tiposEvento: tiposEvento.filter((t) => t.estado === 'Activo').sort(porNombre),
        tiposTarea: tiposTarea.filter((t) => t.estado === 'Activo').sort(porNombre),
        insumos: insumos.filter((t) => t.estado === 'Activo').sort(porNombre),
        maquinarias: maquinarias.filter((t) => t.estado === 'Activo').sort(porNombre),
        establecimientos: establecimientos.sort(porNombre),
      };
    },
  });
}

export function usePotreros() {
  return useQuery({
    queryKey: claves.potreros,
    queryFn: async () =>
      (await listarCache('potrero'))
        .filter((p) => p.estado === 'Activo')
        .sort((a, b) => a.nombreCodigo.localeCompare(b.nombreCodigo, 'es', { numeric: true })),
  });
}

export function usePotrero(id: string) {
  return useQuery({ queryKey: [...claves.potreros, id], queryFn: () => obtenerCache('potrero', id) });
}

/** Campañas abiertas (Planificada / En Curso) disponibles sin conexión. */
export function useCampanasAbiertas() {
  return useQuery({ queryKey: claves.campanas, queryFn: () => listarCache('campana') });
}

/** Historial completo de campañas de un potrero (RF-10): requiere conexión. */
export function useHistorialCampanas(idPotrero: string) {
  const enLinea = useSync((s) => s.enLinea);
  return useQuery({
    queryKey: ['historial', idPotrero],
    queryFn: async () => (await campanasApi.historialPotrero(idPotrero)).items,
    enabled: enLinea,
  });
}

export type ConSync<T> = T & { sync: EstadoSync };

export function useEventos() {
  const idUsuario = useIdUsuario();
  return useQuery({
    queryKey: [...claves.eventos, idUsuario],
    queryFn: async (): Promise<ConSync<Evento>[]> => {
      const [eventos, estados] = await Promise.all([listarCache('evento'), estadosSync(idUsuario)]);
      return eventos
        .filter((e) => e.estadoRegistro === 'Activo')
        .map((e) => ({ ...e, sync: estados.get(e.idEvento) ?? 'SINCRONIZADO' }))
        .sort((a, b) => b.fechaHoraOcurrencia.localeCompare(a.fechaHoraOcurrencia));
    },
    enabled: !!idUsuario,
  });
}

export function useTareas() {
  const idUsuario = useIdUsuario();
  return useQuery({
    queryKey: [...claves.tareas, idUsuario],
    queryFn: async (): Promise<ConSync<Tarea>[]> => {
      const [tareas, estados] = await Promise.all([listarCache('tarea'), estadosSync(idUsuario)]);
      return tareas
        .filter((t) => t.estadoRegistro === 'Activo')
        .map((t) => ({ ...t, sync: estados.get(t.idTarea) ?? 'SINCRONIZADO' }))
        .sort((a, b) => a.fechaProgramada.localeCompare(b.fechaProgramada));
    },
    enabled: !!idUsuario,
  });
}

/** Tareas realizadas recientemente (historial en línea). */
export function useTareasRealizadas() {
  const enLinea = useSync((s) => s.enLinea);
  return useQuery({
    queryKey: [...claves.local, 'tareas-realizadas'],
    queryFn: async () => (await tareasApi.listar({ asignadasAMi: true, estadoTarea: 'Realizada', tamano: 30 })).items,
    enabled: enLinea,
  });
}

export function useFotosLocales(filtro: { idEvento?: string; idTarea?: string }) {
  return useQuery({ queryKey: claves.fotos(filtro), queryFn: () => listarFotos(filtro) });
}

/** Detalle de evento: API si hay conexión (fotos del servidor y tareas de respuesta), si no la copia local. */
export function useEventoDetalle(id: string) {
  return useQuery({
    queryKey: claves.evento(id),
    queryFn: async () => {
      const local = await obtenerCache('evento', id);
      try {
        return { remoto: await eventosApi.detalle(id), local };
      } catch (e) {
        if (local && (e instanceof ErrorDeRed || (e as { status?: number }).status === 404)) {
          return { remoto: null, local };
        }
        throw e;
      }
    },
  });
}

export function useTareaDetalle(id: string) {
  return useQuery({
    queryKey: claves.tarea(id),
    queryFn: async () => {
      const local = await obtenerCache('tarea', id);
      try {
        return { remoto: await tareasApi.detalle(id), local };
      } catch (e) {
        if (local && (e instanceof ErrorDeRed || (e as { status?: number }).status === 404)) {
          return { remoto: null, local };
        }
        throw e;
      }
    },
  });
}

export function useUsuariosAsignables(habilitado: boolean) {
  const enLinea = useSync((s) => s.enLinea);
  return useQuery({
    queryKey: ['usuarios-asignables'],
    queryFn: async () =>
      (await usuariosApi.asignables()).items.filter((u) => ['Operario', 'Ingeniero', 'Contratista'].includes(u.rol)),
    enabled: habilitado && enLinea,
    staleTime: 10 * 60_000,
  });
}

// ---------------------------------------------------------------------------------------------------
// Escrituras
// ---------------------------------------------------------------------------------------------------

function useTrasEscribir() {
  const qc = useQueryClient();
  return async () => {
    await qc.invalidateQueries({ queryKey: claves.local });
    await useSync.getState().refrescarCola();
    void useSync.getState().sincronizar(); // si hay señal se envía enseguida
  };
}

export function useRegistrarEvento() {
  const trasEscribir = useTrasEscribir();
  return useMutation({
    mutationFn: async (v: { datos: CrearEventoRequest; fotos: NuevaFoto[] }) => {
      const sesion = useAuth.getState().sesion;
      if (!sesion) throw new Error('Sesión no disponible.');
      return registrarEvento(sesion, v.datos, v.fotos);
    },
    onSuccess: trasEscribir,
  });
}

export function useCrearTarea() {
  const trasEscribir = useTrasEscribir();
  return useMutation({
    mutationFn: async (v: { datos: CrearTareaRequest; ejecucion?: RegistrarEjecucionRequest; fotos?: NuevaFoto[] }) => {
      const sesion = useAuth.getState().sesion;
      if (!sesion) throw new Error('Sesión no disponible.');
      const tarea = await crearTarea(sesion, v.datos);
      return v.ejecucion ? registrarEjecucion(sesion, tarea.idTarea, v.ejecucion, v.fotos ?? []) : tarea;
    },
    onSuccess: trasEscribir,
  });
}

export function useRegistrarEjecucion() {
  const trasEscribir = useTrasEscribir();
  return useMutation({
    mutationFn: async (v: { idTarea: string; ejecucion: RegistrarEjecucionRequest; fotos: NuevaFoto[] }) => {
      const sesion = useAuth.getState().sesion;
      if (!sesion) throw new Error('Sesión no disponible.');
      return registrarEjecucion(sesion, v.idTarea, v.ejecucion, v.fotos);
    },
    onSuccess: trasEscribir,
  });
}

/** Evaluación de eficacia (HU-07): acción de gestión en línea, la API calcula el tiempo transcurrido. */
export function useEvaluarTarea(idTarea: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (e: RegistrarEvaluacionRequest) => tareasApi.evaluar(idTarea, e),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: claves.tarea(idTarea) });
      await qc.invalidateQueries({ queryKey: claves.evento(r.idEvento) });
    },
  });
}

export function useAsignarTarea(idTarea: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { idUsuarioEjecutor: string }) => tareasApi.asignar(idTarea, v.idUsuarioEjecutor),
    onSuccess: () => qc.invalidateQueries({ queryKey: claves.tarea(idTarea) }),
  });
}

// ---------------------------------------------------------------------------------------------------
// Reportes (en línea)
// ---------------------------------------------------------------------------------------------------

export function useLineaTiempo(idCampana: string) {
  return useQuery({ queryKey: ['linea-tiempo', idCampana], queryFn: () => reportesApi.lineaTiempo(idCampana) });
}

export function useCostosCampana(idCampana: string, habilitado = true) {
  return useQuery({
    queryKey: ['costos', idCampana],
    queryFn: () => reportesApi.costosCampana(idCampana),
    enabled: habilitado,
  });
}
