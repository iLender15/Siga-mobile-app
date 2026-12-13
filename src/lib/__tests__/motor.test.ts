import { ApiError, ErrorDeRed } from '@/lib/api/cliente';
import type { LoteSincronizacionRequest } from '@/lib/api/tipos';
import type { EstadoSync, FotoLocal, ItemOutbox, TipoOutbox } from '@/lib/db/repositorio';
import { sincronizar, trocear, type DependenciasSync } from '@/lib/sync/motor';

const item = (tipo: TipoOutbox, id: string, payload: object = {}): ItemOutbox => ({
  id,
  tipo,
  idUsuario: 'u1',
  payload: { ...payload, id },
  resumen: null,
  estado: 'PENDIENTE_SYNC',
  intentos: 0,
  ultimoError: null,
  creadoEn: '2026-12-01T10:00:00Z',
  sincronizadoEn: null,
});

const foto = (id: string, archivoSubido = false): FotoLocal => ({
  id,
  idEvento: 'e1',
  idTarea: null,
  idUsuario: 'u1',
  ruta: `file:///${id}.jpg`,
  hashSha256: 'ab'.repeat(32),
  mime: 'image/jpeg',
  fechaCaptura: '2026-12-01T10:00:00-03:00',
  latitud: -32,
  longitud: -56,
  precisionM: 5,
  origen: 'camara',
  archivoSubido,
  estado: 'PENDIENTE_SYNC',
  intentos: 0,
  ultimoError: null,
});

function crearDeps(cola: ItemOutbox[], fotos: FotoLocal[] = [], enviarLote?: DependenciasSync['enviarLote']) {
  const marcas: { clave: string; estado: EstadoSync; error?: string | null }[] = [];
  const lotes: LoteSincronizacionRequest[] = [];
  const deps: DependenciasSync = {
    listarOutbox: async () => cola,
    listarFotos: async () => fotos,
    marcarOutbox: async (claves, estado, error) => {
      claves.forEach((c) => marcas.push({ clave: `${c.tipo}:${c.id}`, estado, error }));
    },
    marcarFotos: async (ids, estado, error) => {
      ids.forEach((id) => marcas.push({ clave: `Fotografia:${id}`, estado, error }));
    },
    marcarArchivoSubido: jest.fn(async () => {}),
    subirArchivo: jest.fn(async () => {}),
    enviarLote: async (lote) => {
      lotes.push(lote);
      if (enviarLote) return enviarLote(lote);
      const n = lote.eventos.length + lote.tareas.length + lote.ejecuciones.length + lote.fotografias.length;
      return { resultados: [], creados: n, duplicados: 0, fechaHoraServidor: '' };
    },
  };
  return { deps, marcas, lotes };
}

const cuenta = (l: LoteSincronizacionRequest) => l.eventos.length + l.tareas.length + l.ejecuciones.length + l.fotografias.length;

describe('motor de sincronización', () => {
  it('envía en orden de dependencias: eventos → tareas → ejecuciones → fotografías', async () => {
    const { deps, lotes, marcas } = crearDeps(
      [item('Ejecucion', 't1'), item('Tarea', 't1'), item('Evento', 'e1')],
      [foto('f1')],
    );
    const r = await sincronizar(deps);
    expect(lotes.map((l) => [l.eventos.length, l.tareas.length, l.ejecuciones.length, l.fotografias.length])).toEqual([
      [1, 0, 0, 0],
      [0, 1, 0, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 1],
    ]);
    expect(deps.subirArchivo).toHaveBeenCalledTimes(1); // fase A antes que los metadatos
    expect(r.sincronizados).toBe(4);
    expect(marcas.every((m) => m.estado === 'SINCRONIZADO')).toBe(true);
  });

  it('divide en lotes de 100', async () => {
    const cola = Array.from({ length: 250 }, (_, i) => item('Evento', `e${i}`));
    const { deps, lotes } = crearDeps(cola);
    await sincronizar(deps);
    expect(lotes.map(cuenta)).toEqual([100, 100, 50]);
  });

  it('aísla por bisección el registro rechazado sin bloquear al resto', async () => {
    const cola = Array.from({ length: 8 }, (_, i) => item('Evento', `e${i}`));
    const { deps, marcas } = crearDeps(cola, [], async (lote) => {
      if (lote.eventos.some((e) => e.idEvento === undefined && (e as unknown as { id: string }).id === 'e5')) {
        throw new ApiError(400, { title: 'Campaña cerrada' });
      }
      return { resultados: [], creados: cuenta(lote), duplicados: 0, fechaHoraServidor: '' };
    });
    const r = await sincronizar(deps);
    expect(r.errores).toBe(1);
    expect(r.sincronizados).toBe(7);
    expect(marcas.find((m) => m.clave === 'Evento:e5')).toMatchObject({ estado: 'ERROR', error: 'Campaña cerrada' });
    expect(marcas.filter((m) => m.estado === 'SINCRONIZADO')).toHaveLength(7);
  });

  it('se interrumpe sin marcar nada ante un corte de red', async () => {
    const { deps, marcas } = crearDeps([item('Evento', 'e1')], [], async () => {
      throw new ErrorDeRed();
    });
    const r = await sincronizar(deps);
    expect(r.interrumpido).toBe(true);
    expect(marcas).toHaveLength(0);
  });

  it('trata 5xx y 401 como transitorios (interrumpe, no marca ERROR)', async () => {
    for (const status of [500, 503, 401, 429]) {
      const { deps, marcas } = crearDeps([item('Evento', 'e1'), item('Evento', 'e2')], [], async () => {
        throw new ApiError(status, null);
      });
      const r = await sincronizar(deps);
      expect(r.interrumpido).toBe(true);
      expect(marcas).toHaveLength(0);
    }
  });

  it('una foto con conflicto (409) queda en ERROR y no envía sus metadatos', async () => {
    const { deps, marcas, lotes } = crearDeps([], [foto('f1')]);
    (deps.subirArchivo as jest.Mock).mockRejectedValueOnce(new ApiError(409, { title: 'Hash distinto' }));
    const r = await sincronizar(deps);
    expect(r.errores).toBe(1);
    expect(marcas).toEqual([{ clave: 'Fotografia:f1', estado: 'ERROR', error: 'Hash distinto' }]);
    expect(lotes).toHaveLength(0);
  });

  it('si el servidor rechaza una tarea, su ejecución y sus fotos no se envían (sin errores en cascada)', async () => {
    const fotoTarea = { ...foto('f1', true), idEvento: null, idTarea: 't1' };
    const { deps, marcas, lotes } = crearDeps([item('Tarea', 't1'), item('Ejecucion', 't1')], [fotoTarea], async (lote) => {
      if (lote.tareas.length) throw new ApiError(400, { title: 'Un usuario con rol AdminEmpresa no puede ejecutar tareas.' });
      return { resultados: [], creados: cuenta(lote), duplicados: 0, fechaHoraServidor: '' };
    });
    const r = await sincronizar(deps);
    expect(lotes).toHaveLength(1); // solo se intentó la tarea
    expect(r.errores).toBe(3);
    expect(marcas.find((m) => m.clave === 'Tarea:t1')?.error).toMatch(/AdminEmpresa/);
    expect(marcas.find((m) => m.clave === 'Ejecucion:t1')?.error).toMatch(/depende/);
    expect(marcas.find((m) => m.clave === 'Fotografia:f1')?.estado).toBe('ERROR');
  });

  it('informa cuando no hay pendientes', async () => {
    const { deps } = crearDeps([]);
    expect((await sincronizar(deps)).mensaje).toBe('No había registros pendientes.');
  });

  it('trocear respeta el tamaño', () => {
    expect(trocear([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(trocear([], 3)).toEqual([]);
  });
});
