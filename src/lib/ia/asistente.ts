import Constants from 'expo-constants';

import { ApiError, ErrorDeRed, mensajeDeProblema, tokenVigente } from '@/lib/api/cliente';
import type { Campana, CostosCampana, ItemLineaTiempo, Severidad, TipoEvento } from '@/lib/api/tipos';
import { IA_URL } from '@/lib/config';
import { base64DeFoto } from '@/lib/media/evidencia';

/**
 * Inteligencia artificial aplicada al campo:
 *  1. Diagnóstico de fotos (Claude, vía la ruta de servidor /api/ia/diagnostico): sugiere tipo de evento,
 *     agente, severidad y descripción, reduciendo la escritura manual (RNF-07).
 *  2. Resumen ejecutivo de campañas para ingenieros.
 *  3. Sin conexión: clasificador local por palabras clave sobre el catálogo precargado.
 */

export interface Diagnostico {
  esImagenDeCampo: boolean;
  idTipoEvento: string | null;
  categoria: 'Biologico' | 'Climatico' | 'Indeterminado';
  agente: string | null;
  nombreComun: string | null;
  confianza: 'Alta' | 'Media' | 'Baja';
  severidad: Severidad;
  sintomas: string[];
  descripcionSugerida: string;
  recomendaciones: string[];
  tareaSugerida: string | null;
  advertencias: string[];
}

export interface ResumenCampana {
  resumen: string;
  problemasPrincipales: string[];
  intervencionesEficaces: string[];
  alertas: string[];
  proximosPasos: string[];
}

/** En desarrollo, las rutas de API las sirve el mismo servidor de Metro que entrega el bundle. */
function baseIA(): string {
  if (IA_URL) return IA_URL;
  const host = Constants.expoConfig?.hostUri;
  if (host) {
    // Túneles (ngrok/exp.direct) sirven HTTPS; en la red local el servidor de Metro es HTTP plano.
    const local = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) || /^[\d.]+(:\d+)?$/.test(host);
    return `${local ? 'http' : 'https'}://${host}`;
  }
  throw new Error('Configurá EXPO_PUBLIC_IA_URL con la URL del servidor de la app.');
}

async function postIA<T>(ruta: string, cuerpo: unknown, timeoutMs = 90_000): Promise<T> {
  const token = await tokenVigente();
  const controlador = new AbortController();
  const t = setTimeout(() => controlador.abort(), timeoutMs);
  let r: Response;
  try {
    r = await fetch(`${baseIA()}${ruta}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(cuerpo),
      signal: controlador.signal,
    });
  } catch {
    throw new ErrorDeRed('El asistente de IA necesita conexión a Internet.');
  } finally {
    clearTimeout(t);
  }
  if (!r.ok) {
    const problema = await r.json().catch(() => null);
    throw new ApiError(r.status, problema ? { ...problema, title: problema.title ?? mensajeDeProblema(r.status, null) } : null);
  }
  return (await r.json()) as T;
}

export async function diagnosticarFoto(args: {
  rutaFoto: string;
  descripcion?: string;
  cultivo?: string;
  tiposEvento: TipoEvento[];
}): Promise<Diagnostico> {
  const imagenBase64 = await base64DeFoto(args.rutaFoto);
  return postIA<Diagnostico>('/api/ia/diagnostico', {
    imagenBase64,
    mime: 'image/jpeg',
    descripcion: args.descripcion || undefined,
    cultivo: args.cultivo,
    tiposEvento: args.tiposEvento.map((t) => ({ id: t.id, nombre: t.nombre, categoria: t.categoria })),
  });
}

export async function resumirCampana(args: {
  campana: Campana;
  lineaTiempo: ItemLineaTiempo[];
  costos: CostosCampana | null;
}): Promise<ResumenCampana> {
  return postIA<ResumenCampana>('/api/ia/resumen', {
    campana: args.campana,
    lineaTiempo: args.lineaTiempo.slice(0, 300),
    costos: args.costos
      ? { ...args.costos, campana: undefined, tareas: undefined }
      : null,
  });
}

// ---------------------------------------------------------------------------------------------------
// Clasificador local (sin conexión)
// ---------------------------------------------------------------------------------------------------

const SINONIMOS: Record<string, string[]> = {
  maleza: ['maleza', 'yuyo', 'rama negra', 'sorgo de alepo', 'capin', 'gramilla', 'raigras', 'malezas', 'enmalezado'],
  plaga: ['plaga', 'oruga', 'isoca', 'chinche', 'pulgon', 'trips', 'gusano', 'lagarta', 'babosa', 'insecto', 'arañuela', 'picudo'],
  enfermedad: ['enfermedad', 'hongo', 'roya', 'mancha', 'podredumbre', 'tizon', 'fusarium', 'virus', 'necrosis', 'clorosis', 'oidio'],
  inundacion: ['inundacion', 'anegado', 'anegamiento', 'encharcado', 'agua estancada', 'inundado'],
  sequia: ['sequia', 'seco', 'estres hidrico', 'falta de agua', 'marchito', 'enrollado'],
  lluvia: ['lluvia', 'temporal', 'tormenta', 'erosion', 'lavado'],
  granizo: ['granizo', 'granizada', 'piedra'],
  helada: ['helada', 'escarcha', 'frio'],
  viento: ['viento', 'vuelco', 'acame', 'quebrado'],
};

export function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

/** Sugiere el tipo de evento del catálogo que mejor coincide con la descripción escrita. */
export function sugerirTipoPorTexto(descripcion: string, tipos: TipoEvento[]): TipoEvento | null {
  const texto = normalizar(descripcion);
  if (texto.trim().length < 3) return null;
  let mejor: { tipo: TipoEvento; puntos: number } | null = null;
  for (const tipo of tipos) {
    const nombre = normalizar(tipo.nombre);
    let puntos = texto.includes(nombre) ? 3 : 0;
    for (const [raiz, palabras] of Object.entries(SINONIMOS)) {
      if (!nombre.includes(raiz)) continue;
      puntos += palabras.filter((p) => texto.includes(p)).length;
    }
    if (puntos > 0 && (!mejor || puntos > mejor.puntos)) mejor = { tipo, puntos };
  }
  return mejor?.tipo ?? null;
}

/** Severidad sugerida a partir de expresiones de cantidad o daño en el texto. */
export function sugerirSeveridadPorTexto(descripcion: string): Severidad | null {
  const t = normalizar(descripcion);
  if (/(total|todo el potrero|perdida|devastad|critic|mas del 50|>\s*50)/.test(t)) return 'Critica';
  if (/(mucho|much[ao]s|alta|grave|generalizad|manchones grandes|30%|40%)/.test(t)) return 'Alta';
  if (/(poco|aislad|focos?|leve|inicial|algunas?)/.test(t)) return 'Baja';
  return null;
}
