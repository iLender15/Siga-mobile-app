import Storage from 'expo-sqlite/kv-store';

/**
 * Control de manipulación de la hora del dispositivo (RNF-06).
 *
 * Cada respuesta del servidor trae la cabecera Date. Guardamos el desfase servidor−dispositivo: es estable
 * mientras nadie toque el reloj, y persiste sin conexión. Si el usuario adelanta o atrasa la hora del
 * teléfono estando offline, el desfase observado contra la hora del fix GPS (en Android proviene de los
 * satélites) delata el cambio.
 */
const CLAVE = 'reloj.desfaseMs';
export const DESFASE_TOLERADO_MS = 5 * 60_000;

export function registrarHoraServidor(cabeceraDate: string | null, ahora = Date.now()): void {
  if (!cabeceraDate) return;
  const servidor = Date.parse(cabeceraDate);
  if (Number.isNaN(servidor)) return;
  Storage.setItemSync(CLAVE, String(servidor - ahora));
}

export function desfaseServidorMs(): number | null {
  const v = Storage.getItemSync(CLAVE);
  return v == null ? null : Number(v);
}

export interface VerificacionReloj {
  confiable: boolean;
  motivo?: string;
}

/**
 * @param marcaGps instante del fix GPS fresco (ms), si se dispone de uno.
 * @param desfase desfase servidor−dispositivo conocido (ms).
 */
export function verificarReloj(
  marcaGps: number | null,
  desfase: number | null,
  ahora = Date.now(),
): VerificacionReloj {
  if (marcaGps != null && Math.abs(ahora - marcaGps) > DESFASE_TOLERADO_MS) {
    return {
      confiable: false,
      motivo: 'La hora del teléfono no coincide con la del GPS. Activá "fecha y hora automáticas".',
    };
  }
  if (desfase != null && Math.abs(desfase) > DESFASE_TOLERADO_MS) {
    return {
      confiable: false,
      motivo: 'La hora del teléfono difiere de la del servidor SIGA. Activá "fecha y hora automáticas".',
    };
  }
  return { confiable: true };
}
