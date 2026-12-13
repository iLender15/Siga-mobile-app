import { useQueryClient } from '@tanstack/react-query';
import * as Network from 'expo-network';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { listarCache } from '@/lib/db/repositorio';
import { ErrorUbicacion, leerUbicacion, type Lectura } from '@/lib/geo/ubicacion';
import {
  notificarErroresSync,
  notificarTareasNuevas,
  programarRecordatorioDiario,
  registrarPush,
  rutaDeNotificacion,
} from '@/lib/notificaciones/notificaciones';
import { registrarSyncEnSegundoPlano } from '@/lib/sync/segundo-plano';
import { fechaSolo } from '@/lib/util/formato';
import { useAuth } from '@/stores/auth';
import { usePreferencias } from '@/stores/preferencias';
import { alTerminarSync, useSync } from '@/stores/sync';

/** Traduce el estado de red del sistema al store de sincronización. */
export function useConectividad(): void {
  const red = Network.useNetworkState();
  const soloWifi = !usePreferencias((s) => s.usarDatosMoviles);

  useEffect(() => {
    const alcanzable = red.isInternetReachable ?? red.isConnected;
    if (alcanzable === undefined) return; // estado aún desconocido al arrancar
    const permitido = !soloWifi || red.type === Network.NetworkStateType.WIFI;
    useSync.getState().establecerConexion(Boolean(alcanzable) && permitido);
  }, [red.isConnected, red.isInternetReachable, red.type, soloWifi]);
}

/**
 * Orquesta la sincronización de una sesión autenticada: al abrir, al volver a primer plano, cada 5 minutos
 * y en segundo plano. Tras cada ciclo refresca las vistas y emite las notificaciones locales.
 */
export function useSincronizacionAutomatica(): void {
  const qc = useQueryClient();
  const idUsuario = useAuth((s) => s.sesion?.idUsuario);

  useEffect(() => {
    if (!idUsuario) return;
    const sync = useSync.getState();
    void sync.refrescarCola();
    void sync.sincronizar();
    void registrarSyncEnSegundoPlano().catch((e) => console.warn('Sync en segundo plano no disponible', e));
    void registrarPush().catch((e) => console.warn('No se pudo registrar push', e));

    const quitarOyente = alTerminarSync(async (r) => {
      await qc.invalidateQueries({ queryKey: ['local'] });
      const tareas = await listarCache('tarea');
      await notificarTareasNuevas(tareas, idUsuario);
      const hoy = fechaSolo();
      await programarRecordatorioDiario(
        tareas.filter((t) => t.idUsuarioEjecutor === idUsuario && t.estadoTarea === 'Pendiente' && t.fechaProgramada <= hoy)
          .length,
      );
      if (r.errores > 0 && AppState.currentState !== 'active') await notificarErroresSync(r.errores);
    });

    const subAppState = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') void useSync.getState().sincronizar();
    });
    const intervalo = setInterval(() => void useSync.getState().sincronizar(), 5 * 60_000);

    return () => {
      quitarOyente();
      subAppState.remove();
      clearInterval(intervalo);
    };
  }, [idUsuario, qc]);
}

/** Abre la pantalla indicada en `data.url` al tocar una notificación (también con la app cerrada). */
export function useEnlacesDeNotificaciones(habilitado: boolean): void {
  useEffect(() => {
    if (!habilitado) return;
    let activo = true;
    const abrir = (n: Notifications.Notification) => {
      const ruta = rutaDeNotificacion(n);
      if (ruta) router.push(ruta as never);
    };
    void Notifications.getLastNotificationResponseAsync().then((r) => {
      if (activo && r) abrir(r.notification);
    });
    const sub = Notifications.addNotificationResponseReceivedListener((r) => abrir(r.notification));
    return () => {
      activo = false;
      sub.remove();
    };
  }, [habilitado]);
}

type EstadoUbicacion =
  | { tipo: 'inactivo' }
  | { tipo: 'buscando' }
  | { tipo: 'ok'; lectura: Lectura }
  | { tipo: 'error'; mensaje: string; codigo?: ErrorUbicacion['codigo'] };

/** Lectura GPS para formularios: se toma al abrir y puede refrescarse a demanda. */
function estadoDeError(e: unknown): EstadoUbicacion {
  return {
    tipo: 'error',
    mensaje: e instanceof Error ? e.message : 'No se pudo obtener la ubicación.',
    codigo: e instanceof ErrorUbicacion ? e.codigo : undefined,
  };
}

export function useUbicacion(automatica = true) {
  const [estado, setEstado] = useState<EstadoUbicacion>(automatica ? { tipo: 'buscando' } : { tipo: 'inactivo' });

  const actualizar = useCallback(async (): Promise<Lectura | null> => {
    setEstado({ tipo: 'buscando' });
    try {
      const lectura = await leerUbicacion();
      setEstado({ tipo: 'ok', lectura });
      return lectura;
    } catch (e) {
      setEstado(estadoDeError(e));
      return null;
    }
  }, []);

  // Lectura inicial: el estado se actualiza solo en el callback de la promesa (y no tras desmontar).
  useEffect(() => {
    if (!automatica) return;
    let activo = true;
    leerUbicacion().then(
      (lectura) => activo && setEstado({ tipo: 'ok', lectura }),
      (e: unknown) => activo && setEstado(estadoDeError(e)),
    );
    return () => {
      activo = false;
    };
  }, [automatica]);

  return { estado, actualizar, lectura: estado.tipo === 'ok' ? estado.lectura : null };
}
