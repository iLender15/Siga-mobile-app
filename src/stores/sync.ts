import { create } from 'zustand';

import { cargarSesion } from '@/lib/auth/sesion';
import { leerMeta, resumenCola, type ResumenCola } from '@/lib/db/repositorio';
import { cicloCompleto } from '@/lib/sync/servicio';
import type { ResultadoSync } from '@/lib/sync/motor';

interface SyncState {
  enLinea: boolean;
  sincronizando: boolean;
  cola: ResumenCola;
  ultimaSync: string | null;
  ultimoResultado: ResultadoSync | null;
  ultimoError: string | null;
  establecerConexion: (enLinea: boolean) => void;
  refrescarCola: () => Promise<void>;
  sincronizar: () => Promise<ResultadoSync | null>;
}

const COLA_VACIA: ResumenCola = { pendientes: 0, errores: 0, fotosPendientes: 0 };

/** Oyentes que reaccionan a una sincronización terminada (refrescar consultas, notificar, etc.). */
const oyentes = new Set<(r: ResultadoSync) => void>();
export function alTerminarSync(oyente: (r: ResultadoSync) => void): () => void {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
}

export const useSync = create<SyncState>()((set, get) => ({
  enLinea: true,
  sincronizando: false,
  cola: COLA_VACIA,
  ultimaSync: null,
  ultimoResultado: null,
  ultimoError: null,

  establecerConexion: (enLinea) => {
    const antes = get().enLinea;
    set({ enLinea });
    // Al recuperar conectividad se vacía la cola automáticamente (HU-04a).
    if (enLinea && !antes) void get().sincronizar();
  },

  refrescarCola: async () => {
    const sesion = await cargarSesion();
    if (!sesion) return set({ cola: COLA_VACIA });
    set({ cola: await resumenCola(sesion.idUsuario), ultimaSync: await leerMeta('sync.ultima') });
  },

  sincronizar: async () => {
    if (get().sincronizando || !get().enLinea) return null;
    set({ sincronizando: true, ultimoError: null });
    try {
      const resultado = await cicloCompleto();
      set({ ultimoResultado: resultado });
      oyentes.forEach((o) => o(resultado));
      return resultado;
    } catch (e) {
      set({ ultimoError: e instanceof Error ? e.message : String(e) });
      return null;
    } finally {
      set({ sincronizando: false });
      await get().refrescarCola();
    }
  },
}));
