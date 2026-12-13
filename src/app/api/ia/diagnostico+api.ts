import { autenticar, dentroDelLimite, diagnosticar, errorIA, json, SolicitudDiagnostico } from '@/servidor/ia';

/** POST /api/ia/diagnostico — diagnóstico fitosanitario de una foto de campo con Claude. */
export async function POST(request: Request): Promise<Response> {
  const usuario = await autenticar(request);
  if (usuario instanceof Response) return usuario;
  if (!dentroDelLimite(usuario.idUsuario)) {
    return json({ title: 'Alcanzaste el límite de diagnósticos por hora.' }, 429);
  }

  const cuerpo = SolicitudDiagnostico.safeParse(await request.json().catch(() => null));
  if (!cuerpo.success) return json({ title: 'Solicitud inválida.', detail: cuerpo.error.message }, 400);

  try {
    const diagnostico = await diagnosticar(cuerpo.data);
    if (!diagnostico) return json({ title: 'El asistente no pudo analizar esta imagen.' }, 422);
    return json(diagnostico);
  } catch (e) {
    return errorIA(e);
  }
}
