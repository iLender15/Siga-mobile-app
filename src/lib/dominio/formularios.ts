import { z } from 'zod';

import type { RegistrarEjecucionRequest } from '@/lib/api/tipos';
import { isoConZona, parsearNumero } from '@/lib/util/formato';
import { uuidV7 } from '@/lib/util/uuid';

/** Número escrito por el usuario ("12,5"); vacío permitido si `opcional`. */
const numero = (opcional: boolean, minimo = 0) =>
  z.string().refine(
    (v) => {
      if (!v.trim()) return opcional;
      const n = parsearNumero(v);
      return n !== null && n >= minimo;
    },
    { message: opcional ? 'Número inválido.' : 'Ingresá un número.' },
  );

export const esquemaEjecucion = z
  .object({
    /** Instante exacto (ms) o null = sin dato. */
    inicio: z.number().nullable(),
    /** Instante exacto (ms) o null = la hora al guardar. */
    fin: z.number().nullable(),
    costoManoObra: numero(true),
    insumos: z.array(
      z.object({
        idInsumo: z.string().min(1, 'Elegí el insumo.'),
        cantidad: numero(false, 0.000001),
        costoUnitario: numero(true),
      }),
    ),
    maquinarias: z.array(
      z.object({
        idMaquinaria: z.string().min(1, 'Elegí la máquina.'),
        cantidad: numero(false, 0.000001),
        costo: numero(true),
      }),
    ),
  })
  .refine((v) => v.inicio == null || v.inicio <= (v.fin ?? Date.now()), {
    path: ['inicio'],
    message: 'El inicio no puede ser posterior al fin.',
  });

export type ValoresEjecucion = z.infer<typeof esquemaEjecucion>;

export const EJECUCION_VACIA: ValoresEjecucion = {
  inicio: null,
  fin: null,
  costoManoObra: '',
  insumos: [],
  maquinarias: [],
};

export function aRequestEjecucion(v: ValoresEjecucion, ahora = Date.now()): RegistrarEjecucionRequest {
  return {
    fechaHoraInicio: v.inicio != null ? isoConZona(new Date(v.inicio)) : null,
    fechaHoraRealizacion: isoConZona(new Date(v.fin ?? ahora)),
    costoManoObraServicio: parsearNumero(v.costoManoObra) ?? 0,
    insumos: v.insumos.map((i) => ({
      idTareaInsumo: uuidV7(),
      idInsumo: i.idInsumo,
      cantidadUtilizada: parsearNumero(i.cantidad)!,
      costoUnitario: parsearNumero(i.costoUnitario),
    })),
    maquinarias: v.maquinarias.map((m) => ({
      idTareaMaquinaria: uuidV7(),
      idMaquinaria: m.idMaquinaria,
      horasHectareasTrabajadas: parsearNumero(m.cantidad)!,
      costoAsociado: parsearNumero(m.costo),
    })),
  };
}
