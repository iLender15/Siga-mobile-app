import Storage from 'expo-sqlite/kv-store';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

interface Preferencias {
  /** Exigir huella/Face ID al abrir la app con una sesión guardada. */
  biometria: boolean;
  /** Sincronizar también con datos móviles (si es false, solo con Wi-Fi). */
  usarDatosMoviles: boolean;
  /** Pedir sugerencia de IA automáticamente al adjuntar la primera foto. */
  iaAutomatica: boolean;
  ultimoUsuario: string | null;
  establecer: (cambios: Partial<Omit<Preferencias, 'establecer'>>) => void;
}

export const usePreferencias = create<Preferencias>()(
  persist(
    (set) => ({
      biometria: false,
      usarDatosMoviles: true,
      iaAutomatica: true,
      ultimoUsuario: null,
      establecer: (cambios) => set(cambios),
    }),
    { name: 'siga.preferencias', storage: createJSONStorage(() => Storage) },
  ),
);
