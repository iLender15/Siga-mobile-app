import type { Insumo, Maquinaria, RegistrarEjecucionRequest } from '@/lib/api/tipos';

/**
 * Estimación local del costo de una ejecución (RF-16, RN-09) para mostrarlo sin conexión.
 * Replica la regla del servidor: insumo = cantidad × costo unitario (o precio de referencia del catálogo);
 * maquinaria = costo informado o cantidad × costo de referencia. El valor oficial lo recalcula la API.
 */
export interface CostoEstimado {
  insumos: number;
  maquinaria: number;
  manoObra: number;
  total: number;
}

const redondear = (n: number) => Math.round(n * 100) / 100;

export function estimarCostos(
  e: Pick<RegistrarEjecucionRequest, 'insumos' | 'maquinarias' | 'costoManoObraServicio'>,
  catalogoInsumos: Pick<Insumo, 'id' | 'precioReferencia'>[],
  catalogoMaquinaria: Pick<Maquinaria, 'id' | 'costoReferencia'>[],
): CostoEstimado {
  const precioInsumo = new Map(catalogoInsumos.map((i) => [i.id, i.precioReferencia ?? 0]));
  const costoMaquina = new Map(catalogoMaquinaria.map((m) => [m.id, m.costoReferencia ?? 0]));

  const insumos = e.insumos.reduce(
    (s, i) => s + i.cantidadUtilizada * (i.costoUnitario ?? precioInsumo.get(i.idInsumo) ?? 0),
    0,
  );
  const maquinaria = e.maquinarias.reduce(
    (s, m) => s + (m.costoAsociado ?? m.horasHectareasTrabajadas * (costoMaquina.get(m.idMaquinaria) ?? 0)),
    0,
  );
  const manoObra = e.costoManoObraServicio;
  return {
    insumos: redondear(insumos),
    maquinaria: redondear(maquinaria),
    manoObra: redondear(manoObra),
    total: redondear(insumos + maquinaria + manoObra),
  };
}

/** Dosis por hectárea = cantidad / superficie del potrero (valor por defecto que usa la API). */
export function dosisPorHa(cantidad: number, superficieHa: number | null | undefined): number | null {
  if (!superficieHa || superficieHa <= 0) return null;
  return Math.round((cantidad / superficieHa) * 1000) / 1000;
}
