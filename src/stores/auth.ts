import * as LocalAuthentication from 'expo-local-authentication';
import { create } from 'zustand';

import { ErrorDeRed } from '@/lib/api/cliente';
import { authApi } from '@/lib/api/endpoints';
import type { Rol } from '@/lib/api/tipos';
import { capacidadesDe, type Capacidades } from '@/lib/auth/permisos';
import {
  alExpirarSesion,
  borrarSesion,
  cargarSesion,
  guardarSesion,
  refreshVencido,
  sesionDesdeLogin,
  type Sesion,
} from '@/lib/auth/sesion';
import { vaciarCache } from '@/lib/db/repositorio';
import { cancelarSyncEnSegundoPlano } from '@/lib/sync/segundo-plano';

import { usePreferencias } from './preferencias';

type Estado = 'cargando' | 'anonimo' | 'bloqueado' | 'autenticado';

interface AuthState {
  estado: Estado;
  sesion: Sesion | null;
  capacidades: Capacidades;
  iniciar: () => Promise<void>;
  ingresar: (email: string, password: string) => Promise<void>;
  desbloquear: () => Promise<boolean>;
  salir: () => Promise<void>;
}

const establecerSesion = (sesion: Sesion | null) => ({
  sesion,
  capacidades: capacidadesDe(sesion?.rol as Rol | undefined),
});

export const useAuth = create<AuthState>()((set, get) => ({
  estado: 'cargando',
  ...establecerSesion(null),

  /** Restaura la sesión guardada: funciona sin conexión mientras el refresh token esté vigente. */
  iniciar: async () => {
    const sesion = await cargarSesion();
    if (!sesion || refreshVencido(sesion)) {
      if (sesion) await borrarSesion();
      set({ estado: 'anonimo', ...establecerSesion(null) });
      return;
    }
    const bloquear = usePreferencias.getState().biometria && (await LocalAuthentication.hasHardwareAsync());
    set({ estado: bloquear ? 'bloqueado' : 'autenticado', ...establecerSesion(sesion) });
  },

  ingresar: async (email, password) => {
    const respuesta = await authApi.login(email.trim().toLowerCase(), password);
    const sesion = sesionDesdeLogin(respuesta);
    const prefs = usePreferencias.getState();
    // Otro usuario en el mismo teléfono: no debe ver datos del anterior (aislamiento multi-tenant).
    if (prefs.ultimoUsuario && prefs.ultimoUsuario !== sesion.idUsuario) await vaciarCache();
    prefs.establecer({ ultimoUsuario: sesion.idUsuario });
    await guardarSesion(sesion);
    set({ estado: 'autenticado', ...establecerSesion(sesion) });
  },

  desbloquear: async () => {
    const r = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Desbloquear SIGA',
      cancelLabel: 'Cancelar',
      fallbackLabel: 'Usar código',
    });
    if (r.success) set({ estado: 'autenticado' });
    return r.success;
  },

  salir: async () => {
    const sesion = get().sesion;
    if (sesion) {
      try {
        await authApi.logout(sesion.refreshToken); // revoca el refresh token en el servidor
      } catch (e) {
        if (!(e instanceof ErrorDeRed)) console.warn('No se pudo revocar la sesión en el servidor', e);
      }
    }
    await cancelarSyncEnSegundoPlano().catch(() => undefined);
    await borrarSesion();
    set({ estado: 'anonimo', ...establecerSesion(null) });
  },
}));

// Si el servidor revoca la sesión (usuario desactivado, refresh vencido) se vuelve al login.
alExpirarSesion(() => {
  useAuth.setState({ estado: 'anonimo', ...establecerSesion(null) });
});
