import type { Rol } from '@/lib/api/tipos';

/**
 * Capacidades por rol (RBAC, RF-03). Reflejan los [Authorize(Roles = ...)] de la API:
 * la UI oculta lo que el servidor rechazaría, pero la autorización real siempre es del servidor.
 */
export interface Capacidades {
  verEstructura: boolean; // establecimientos, potreros, mapa
  registrarEventos: boolean;
  crearTareas: boolean;
  asignarTareas: boolean;
  ejecutarTareas: boolean;
  evaluarTareas: boolean;
  verReportes: boolean;
  verCostos: boolean;
  usarDiagnosticoIA: boolean;
}

const NADA: Capacidades = {
  verEstructura: false,
  registrarEventos: false,
  crearTareas: false,
  asignarTareas: false,
  ejecutarTareas: false,
  evaluarTareas: false,
  verReportes: false,
  verCostos: false,
  usarDiagnosticoIA: false,
};

const POR_ROL: Record<Rol, Capacidades> = {
  SuperAdmin: { ...NADA, verEstructura: true, verReportes: true, verCostos: true },
  AdminEmpresa: {
    verEstructura: true,
    registrarEventos: true,
    crearTareas: true,
    asignarTareas: true,
    ejecutarTareas: false,
    evaluarTareas: true,
    verReportes: true,
    verCostos: true,
    usarDiagnosticoIA: true,
  },
  Ingeniero: {
    verEstructura: true,
    registrarEventos: true,
    crearTareas: true,
    asignarTareas: true,
    ejecutarTareas: true,
    evaluarTareas: true,
    verReportes: true,
    verCostos: true,
    usarDiagnosticoIA: true,
  },
  Operario: {
    ...NADA,
    verEstructura: true,
    registrarEventos: true,
    // RN-05 / SRS §8.5: el operario puede dejar constancia de una labor espontánea hecha en campo.
    crearTareas: true,
    ejecutarTareas: true,
    usarDiagnosticoIA: true,
  },
  // HU-06b: el contratista solo ve y completa sus tareas; nada de eventos, potreros ni costos globales.
  Contratista: { ...NADA, ejecutarTareas: true },
};

export function capacidadesDe(rol: Rol | null | undefined): Capacidades {
  return rol ? POR_ROL[rol] : NADA;
}

export const NOMBRE_ROL: Record<Rol, string> = {
  SuperAdmin: 'Administrador general',
  AdminEmpresa: 'Administrador de empresa',
  Ingeniero: 'Ingeniero agrónomo',
  Operario: 'Operario de campo',
  Contratista: 'Contratista externo',
};
