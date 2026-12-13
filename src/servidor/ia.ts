/**
 * SOLO SERVIDOR. Lo importan las rutas src/app/api/ia/*+api.ts, que se ejecutan en el servidor de
 * Expo Router (EAS Hosting / Node) y nunca en el teléfono. Aquí vive ANTHROPIC_API_KEY.
 */
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';

export const MODELO = 'claude-opus-5-5';

let cliente: Anthropic | null = null;
function anthropic(): Anthropic {
  cliente ??= new Anthropic(); // toma ANTHROPIC_API_KEY del entorno del servidor
  return cliente;
}

// ---------------------------------------------------------------------------------------------------
// Autenticación: solo usuarios con sesión válida en SIGA pueden usar la IA.
// ---------------------------------------------------------------------------------------------------

export interface UsuarioSiga {
  idUsuario: string;
  rol: string;
}

const URL_SIGA = (process.env.SIGA_API_URL ?? process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '');
const ROLES_PERMITIDOS = new Set(['AdminEmpresa', 'Ingeniero', 'Operario']);

export async function autenticar(request: Request): Promise<UsuarioSiga | Response> {
  const auth = request.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) return json({ title: 'Falta el token de sesión.' }, 401);
  // El propio API SIGA valida firma, expiración y estado del usuario.
  const r = await fetch(`${URL_SIGA}/api/auth/yo`, { headers: { Authorization: auth, Accept: 'application/json' } });
  if (r.status === 401) return json({ title: 'Sesión inválida o vencida.' }, 401);
  if (!r.ok) return json({ title: 'No se pudo validar la sesión con SIGA.' }, 502);
  const perfil = (await r.json()) as UsuarioSiga;
  if (!ROLES_PERMITIDOS.has(perfil.rol)) return json({ title: 'Tu rol no tiene acceso al asistente.' }, 403);
  return perfil;
}

// Límite simple por usuario (por instancia de servidor) para acotar costos.
const usos = new Map<string, number[]>();
export function dentroDelLimite(idUsuario: string, maximoPorHora = 30, ahora = Date.now()): boolean {
  const recientes = (usos.get(idUsuario) ?? []).filter((t) => ahora - t < 3_600_000);
  if (recientes.length >= maximoPorHora) return false;
  recientes.push(ahora);
  usos.set(idUsuario, recientes);
  return true;
}

export function json(cuerpo: unknown, status = 200): Response {
  return Response.json(cuerpo, { status });
}

/** Traduce errores del SDK de Anthropic a respuestas HTTP sin filtrar detalles internos. */
export function errorIA(e: unknown): Response {
  if (e instanceof Anthropic.RateLimitError) return json({ title: 'El asistente está saturado. Reintentá en un minuto.' }, 429);
  if (e instanceof Anthropic.AuthenticationError) return json({ title: 'El asistente no está configurado en el servidor.' }, 503);
  if (e instanceof Anthropic.BadRequestError) return json({ title: 'La solicitud al asistente no es válida (¿imagen demasiado grande?).' }, 400);
  if (e instanceof Anthropic.APIConnectionError) return json({ title: 'No se pudo contactar al servicio de IA.' }, 502);
  if (e instanceof Anthropic.APIError) return json({ title: `Error del servicio de IA (${e.status}).` }, 502);
  console.error('[ia] error inesperado', e);
  return json({ title: 'Error inesperado del asistente.' }, 500);
}

// ---------------------------------------------------------------------------------------------------
// Diagnóstico fitosanitario a partir de una foto de campo
// ---------------------------------------------------------------------------------------------------

export const SolicitudDiagnostico = z.object({
  imagenBase64: z.string().min(100).max(7_000_000),
  mime: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  descripcion: z.string().max(2000).optional(),
  cultivo: z.string().max(100).optional(),
  tiposEvento: z
    .array(z.object({ id: z.string(), nombre: z.string(), categoria: z.string() }))
    .max(60),
});

export const EsquemaDiagnostico = z.object({
  esImagenDeCampo: z.boolean().describe('false si la foto no muestra un cultivo, suelo o potrero'),
  idTipoEvento: z
    .string()
    .nullable()
    .describe('id EXACTO de uno de los tipos de evento provistos, o null si ninguno aplica'),
  categoria: z.enum(['Biologico', 'Climatico', 'Indeterminado']),
  agente: z.string().nullable().describe('especie o agente probable (nombre científico si aplica)'),
  nombreComun: z.string().nullable(),
  confianza: z.enum(['Alta', 'Media', 'Baja']),
  severidad: z.enum(['Baja', 'Media', 'Alta', 'Critica']),
  sintomas: z.array(z.string()).describe('síntomas o señales visibles en la imagen'),
  descripcionSugerida: z.string().describe('descripción breve y objetiva para el registro del evento'),
  recomendaciones: z.array(z.string()).describe('acciones de manejo sugeridas, sin dosis'),
  tareaSugerida: z.string().nullable().describe('tipo de labor sugerida, p. ej. "Fumigación" o "Muestreo"'),
  advertencias: z.array(z.string()),
});
export type Diagnostico = z.infer<typeof EsquemaDiagnostico>;

const SISTEMA_DIAGNOSTICO = `Sos un asistente de ingeniería agronómica para productores de Uruguay y la región pampeana.
Analizás fotos tomadas en potreros para ayudar a un operario a registrar un evento (maleza, plaga, enfermedad o daño climático).

Reglas:
- Describí solo lo que se ve en la imagen. Si no es concluyente, decilo y bajá la confianza.
- Elegí idTipoEvento únicamente entre los tipos provistos; copiá el id exacto. Si ninguno corresponde, devolvé null.
- La severidad refleja la proporción de plantas o superficie afectada visible y el riesgo para el cultivo.
- Las recomendaciones son orientativas: no indiques dosis ni marcas comerciales; sugerí confirmar con el ingeniero agrónomo
  y respetar la etiqueta del producto y la normativa vigente.
- Escribí en español rioplatense, claro y breve: lo va a leer alguien en el campo desde el celular.`;

export async function diagnosticar(s: z.infer<typeof SolicitudDiagnostico>): Promise<Diagnostico | null> {
  const tipos = s.tiposEvento.map((t) => `- ${t.id}: ${t.nombre} (${t.categoria})`).join('\n');
  const contexto = [
    s.cultivo ? `Cultivo: ${s.cultivo}.` : null,
    s.descripcion ? `Observación del operario: ${s.descripcion}` : null,
    `Tipos de evento disponibles:\n${tipos || '(sin catálogo)'}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const respuesta = await anthropic().beta.messages.parse({
    model: MODELO,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: zodOutputFormat(EsquemaDiagnostico) },
    system: SISTEMA_DIAGNOSTICO,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: s.mime, data: s.imagenBase64 } },
          { type: 'text', text: `${contexto}\n\nDiagnosticá la imagen.` },
        ],
      },
    ],
  });

  if (respuesta.stop_reason === 'refusal') return null;
  const d = respuesta.parsed_output;
  if (!d) return null;
  // Defensa: nunca devolver un id que no esté en el catálogo enviado.
  if (d.idTipoEvento && !s.tiposEvento.some((t) => t.id === d.idTipoEvento)) d.idTipoEvento = null;
  return d;
}

// ---------------------------------------------------------------------------------------------------
// Resumen ejecutivo de una campaña a partir de su línea de tiempo y costos
// ---------------------------------------------------------------------------------------------------

export const SolicitudResumen = z.object({
  campana: z.record(z.string(), z.unknown()),
  lineaTiempo: z.array(z.record(z.string(), z.unknown())).max(300),
  costos: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const EsquemaResumen = z.object({
  resumen: z.string().describe('2 a 4 oraciones con lo más importante de la campaña'),
  problemasPrincipales: z.array(z.string()),
  intervencionesEficaces: z.array(z.string()),
  alertas: z.array(z.string()).describe('riesgos o pendientes que requieren atención'),
  proximosPasos: z.array(z.string()),
});
export type Resumen = z.infer<typeof EsquemaResumen>;

export async function resumirCampana(s: z.infer<typeof SolicitudResumen>): Promise<Resumen | null> {
  const respuesta = await anthropic().beta.messages.parse({
    model: MODELO,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: zodOutputFormat(EsquemaResumen) },
    system:
      'Sos un ingeniero agrónomo que resume campañas agrícolas para la gerencia. Basate solo en los datos ' +
      'provistos (eventos, tareas, evaluaciones y costos); no inventes cifras. Español rioplatense, conciso.',
    messages: [
      {
        role: 'user',
        content:
          `Campaña:\n${JSON.stringify(s.campana)}\n\nCostos:\n${JSON.stringify(s.costos ?? null)}\n\n` +
          `Línea de tiempo (más reciente primero):\n${JSON.stringify(s.lineaTiempo)}`,
      },
    ],
  });
  if (respuesta.stop_reason === 'refusal') return null;
  return respuesta.parsed_output ?? null;
}
