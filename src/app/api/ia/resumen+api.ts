import { autenticar, dentroDelLimite, errorIA, json, resumirCampana, SolicitudResumen } from '@/servidor/ia';

/** POST /api/ia/resumen — resumen ejecutivo de una campaña (eventos, tareas, eficacia y costos). */
export async function POST(request: Request): Promise<Response> {
  const usuario = await autenticar(request);
  if (usuario instanceof Response) return usuario;
  if (usuario.rol === 'Operario') return json({ title: 'Solo ingenieros y administradores.' }, 403);
  if (!dentroDelLimite(usuario.idUsuario)) return json({ title: 'Límite de uso alcanzado.' }, 429);

  const cuerpo = SolicitudResumen.safeParse(await request.json().catch(() => null));
  if (!cuerpo.success) return json({ title: 'Solicitud inválida.' }, 400);

  try {
    const resumen = await resumirCampana(cuerpo.data);
    if (!resumen) return json({ title: 'El asistente no pudo generar el resumen.' }, 422);
    return json(resumen);
  } catch (e) {
    return errorIA(e);
  }
}
