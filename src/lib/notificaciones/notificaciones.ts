import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import Storage from 'expo-sqlite/kv-store';
import { Platform } from 'react-native';

import { api, ApiError } from '@/lib/api/cliente';
import type { Tarea } from '@/lib/api/tipos';

/**
 * Notificaciones (HU-05b: "el usuario asignado puede visualizar la tarea en su bandeja").
 *
 *  - Push remoto: se obtiene el token Expo y se registra en la API (`POST /api/dispositivos`).
 *    Si el backend aún no expone ese endpoint, se ignora el 404 y la app sigue funcionando.
 *  - Locales: al sincronizar, la app detecta tareas nuevas asignadas al usuario y avisa aunque el servidor
 *    no envíe push. También programa un recordatorio para las tareas del día.
 */

export const CANAL_TAREAS = 'tareas';
export const CANAL_SYNC = 'sincronizacion';
const CLAVE_TAREAS_VISTAS = 'notif.tareasVistas';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

async function crearCanales(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CANAL_TAREAS, {
    name: 'Tareas asignadas',
    importance: AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
  });
  await Notifications.setNotificationChannelAsync(CANAL_SYNC, {
    name: 'Sincronización',
    importance: AndroidImportance.DEFAULT,
  });
}

export async function pedirPermisoNotificaciones(): Promise<boolean> {
  await crearCanales();
  const actual = await Notifications.getPermissionsAsync();
  if (actual.granted) return true;
  const r = await Notifications.requestPermissionsAsync();
  return r.granted;
}

/** Obtiene el token de push y lo registra en la API. Devuelve el token o null si no aplica. */
export async function registrarPush(): Promise<string | null> {
  if (!Device.isDevice) return null; // los simuladores no reciben push
  if (!(await pedirPermisoNotificaciones())) return null;

  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) {
    console.warn('Push deshabilitado: falta extra.eas.projectId (ejecutá `npx eas-cli init`).');
    return null;
  }
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  try {
    await api('/api/dispositivos', {
      method: 'POST',
      body: { tokenPush: token, plataforma: Platform.OS, modelo: Device.modelName ?? null },
    });
  } catch (e) {
    if (!(e instanceof ApiError && (e.status === 404 || e.status === 405))) throw e;
  }
  return token;
}

/**
 * Compara las tareas pendientes asignadas al usuario con las ya notificadas y avisa de las nuevas.
 * La primera vez solo memoriza (para no notificar todo el historial al instalar).
 */
export async function notificarTareasNuevas(tareas: Tarea[], idUsuario: string): Promise<number> {
  const mias = tareas.filter((t) => t.idUsuarioEjecutor === idUsuario && t.estadoTarea === 'Pendiente');
  const crudo = Storage.getItemSync(`${CLAVE_TAREAS_VISTAS}.${idUsuario}`);
  const vistas = new Set<string>(crudo ? JSON.parse(crudo) : []);
  const nuevas = crudo ? mias.filter((t) => !vistas.has(t.idTarea)) : [];

  for (const t of nuevas.slice(0, 5)) {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `Nueva tarea: ${t.tipoTarea}`,
        body: `${t.nombrePotrero} · ${t.nombreEstablecimiento}. Programada para ${t.fechaProgramada}.`,
        data: { url: `/tarea/${t.idTarea}` },
      },
      trigger: Platform.OS === 'android' ? { channelId: CANAL_TAREAS } : null,
    });
  }
  if (nuevas.length > 5) {
    await Notifications.scheduleNotificationAsync({
      content: { title: 'Tareas asignadas', body: `Tenés ${nuevas.length} tareas nuevas.`, data: { url: '/tareas' } },
      trigger: null,
    });
  }

  Storage.setItemSync(`${CLAVE_TAREAS_VISTAS}.${idUsuario}`, JSON.stringify(mias.map((t) => t.idTarea)));
  return nuevas.length;
}

/** Recordatorio diario a las 7:00 si hay tareas programadas para hoy o atrasadas. */
export async function programarRecordatorioDiario(pendientesHoy: number): Promise<void> {
  const id = 'recordatorio-diario';
  await Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined);
  if (pendientesHoy === 0) return;
  await Notifications.scheduleNotificationAsync({
    identifier: id,
    content: {
      title: 'Tareas de hoy',
      body: `Tenés ${pendientesHoy} tarea(s) para hoy o atrasadas. Revisalas antes de salir al campo.`,
      data: { url: '/tareas' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour: 7,
      minute: 0,
      channelId: CANAL_TAREAS,
    },
  });
}

export async function notificarErroresSync(errores: number): Promise<void> {
  if (errores === 0) return;
  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Registros sin sincronizar',
      body: `${errores} registro(s) fueron rechazados por el servidor. Tocá para revisarlos.`,
      data: { url: '/sincronizacion' },
    },
    trigger: Platform.OS === 'android' ? { channelId: CANAL_SYNC } : null,
  });
}

/** Ruta interna a abrir cuando el usuario toca una notificación. */
export function rutaDeNotificacion(n: Notifications.Notification): string | null {
  const url = n.request.content.data?.url;
  return typeof url === 'string' && url.startsWith('/') ? url : null;
}
