import { esUuid } from './uuid';

/**
 * Códigos que imprime SIGA en cartelería de potreros y envases de insumos:
 *   siga://potrero/<uuid>   siga:potrero:<uuid>   https://…/potrero/<uuid>
 *   siga://insumo/<uuid>    siga:insumo:<uuid>
 * Un UUID solo se resuelve contra los datos locales. Cualquier otro texto (p. ej. EAN de un envase) se
 * busca en el catálogo de insumos por coincidencia en nombre o descripción.
 */
export type CodigoInterpretado =
  | { tipo: 'potrero'; id: string }
  | { tipo: 'insumo'; id: string }
  | { tipo: 'uuid'; id: string }
  | { tipo: 'texto'; valor: string };

const PATRON = /(?:^siga:\/\/|^siga:|\/)(potrero|insumo)[/:]([0-9a-f-]{36})(?:[/?#].*)?$/i;

export function interpretarCodigo(datos: string): CodigoInterpretado {
  const texto = datos.trim();
  const m = PATRON.exec(texto);
  if (m && esUuid(m[2])) return { tipo: m[1].toLowerCase() as 'potrero' | 'insumo', id: m[2].toLowerCase() };
  if (esUuid(texto)) return { tipo: 'uuid', id: texto.toLowerCase() };
  return { tipo: 'texto', valor: texto };
}
