import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

import { cicloCompleto } from './servicio';

/**
 * Sincronización periódica aunque la app esté cerrada (Android WorkManager / iOS BGTaskScheduler).
 * El sistema decide el momento exacto; el intervalo es un mínimo, no una garantía.
 * Debe importarse en el ámbito global (desde el layout raíz) para que la tarea quede definida al arrancar.
 */
export const TAREA_SYNC = 'siga-sincronizacion';

TaskManager.defineTask(TAREA_SYNC, async () => {
  try {
    const r = await cicloCompleto();
    return r.interrumpido ? BackgroundTask.BackgroundTaskResult.Failed : BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

export async function registrarSyncEnSegundoPlano(): Promise<void> {
  const estado = await BackgroundTask.getStatusAsync();
  if (estado !== BackgroundTask.BackgroundTaskStatus.Available) return;
  if (await TaskManager.isTaskRegisteredAsync(TAREA_SYNC)) return;
  await BackgroundTask.registerTaskAsync(TAREA_SYNC, { minimumInterval: 15 });
}

export async function cancelarSyncEnSegundoPlano(): Promise<void> {
  if (await TaskManager.isTaskRegisteredAsync(TAREA_SYNC)) {
    await BackgroundTask.unregisterTaskAsync(TAREA_SYNC);
  }
}
