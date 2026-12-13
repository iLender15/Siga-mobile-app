import { create } from 'zustand';

import type { Severidad } from '@/lib/api/tipos';
import type { NuevaFoto } from '@/lib/db/repositorio';

/**
 * Datos efímeros que una pantalla deja para otra (no persisten): el código escaneado o un borrador
 * de evento prellenado por el asistente de IA.
 */
export interface BorradorEvento {
  idEvento: string;
  idTipoEvento?: string | null;
  subtipoAgente?: string | null;
  severidad?: Severidad;
  descripcion?: string;
  fotos: NuevaFoto[];
}

interface Puente {
  potreroEscaneado: string | null;
  insumoEscaneado: string | null;
  borradorEvento: BorradorEvento | null;
  establecer: (c: Partial<Omit<Puente, 'establecer' | 'consumir'>>) => void;
  consumir: <K extends 'potreroEscaneado' | 'insumoEscaneado' | 'borradorEvento'>(k: K) => Puente[K];
}

export const usePuente = create<Puente>()((set, get) => ({
  potreroEscaneado: null,
  insumoEscaneado: null,
  borradorEvento: null,
  establecer: (c) => set(c),
  consumir: (k) => {
    const v = get()[k];
    set({ [k]: null } as Partial<Puente>);
    return v;
  },
}));
