import type { Potrero, TipoEvento } from '@/lib/api/tipos';
import { capacidadesDe } from '@/lib/auth/permisos';
import { dosisPorHa, estimarCostos } from '@/lib/dominio/costos';
import { aRequestEjecucion, esquemaEjecucion, EJECUCION_VACIA } from '@/lib/dominio/formularios';
import { centroide, detectarPotrero, distanciaMetros, encuadre, puntoEnPoligono } from '@/lib/geo/geometria';
import { DESFASE_TOLERADO_MS, verificarReloj } from '@/lib/geo/reloj';
import { normalizar, sugerirSeveridadPorTexto, sugerirTipoPorTexto } from '@/lib/ia/asistente';
import { parsearFechaExif, validarFotoGaleria } from '@/lib/media/evidencia';

const cuadrado = (lon: number, lat: number, lado = 0.01) => ({
  type: 'Polygon' as const,
  coordinates: [[[lon, lat], [lon + lado, lat], [lon + lado, lat + lado], [lon, lat + lado], [lon, lat]]],
});
const potrero = (id: string, lon: number, lat: number) =>
  ({ idPotrero: id, nombreCodigo: id, poligonoLimites: cuadrado(lon, lat) }) as unknown as Potrero;

describe('geometría', () => {
  it('punto en polígono', () => {
    expect(puntoEnPoligono({ longitud: -56.005, latitud: -32.005 }, cuadrado(-56.01, -32.01))).toBe(true);
    expect(puntoEnPoligono({ longitud: -55.9, latitud: -32.005 }, cuadrado(-56.01, -32.01))).toBe(false);
  });
  it('distancia haversine ~111 km por grado de latitud', () => {
    expect(distanciaMetros({ latitud: 0, longitud: 0 }, { latitud: 1, longitud: 0 })).toBeGreaterThan(110_000);
    expect(distanciaMetros({ latitud: 0, longitud: 0 }, { latitud: 1, longitud: 0 })).toBeLessThan(112_000);
  });
  it('centroide excluye el vértice de cierre', () => {
    expect(centroide(cuadrado(0, 0, 2))).toEqual({ longitud: 1, latitud: 1 });
  });
  it('detecta el potrero que contiene el punto, o el cercano dentro de la tolerancia', () => {
    const ps = [potrero('A', -56.1, -32.1), potrero('B', -56.0, -32.0)];
    expect(detectarPotrero({ longitud: -55.995, latitud: -31.995 }, ps)).toMatchObject({ potrero: { idPotrero: 'B' }, dentro: true });
    expect(detectarPotrero({ longitud: -55.985, latitud: -31.995 }, ps, 2000)).toMatchObject({ potrero: { idPotrero: 'B' }, dentro: false });
    expect(detectarPotrero({ longitud: -50, latitud: -30 }, ps)).toBeNull();
  });
  it('encuadre', () => {
    expect(encuadre([])).toBeNull();
    expect(encuadre([{ latitud: -32, longitud: -56 }])).toEqual({ centro: { latitud: -32, longitud: -56 }, zoom: 15 });
  });
});

describe('permisos por rol', () => {
  it('contratista solo ejecuta', () => {
    const c = capacidadesDe('Contratista');
    expect(c.ejecutarTareas).toBe(true);
    expect(Object.entries(c).filter(([, v]) => v)).toHaveLength(1);
  });
  it('operario registra eventos pero no ve costos ni asigna', () => {
    const c = capacidadesDe('Operario');
    expect(c.registrarEventos && c.ejecutarTareas).toBe(true);
    expect(c.verCostos || c.asignarTareas || c.evaluarTareas).toBe(false);
  });
  it('sin rol no hay capacidades', () => {
    expect(Object.values(capacidadesDe(null)).some(Boolean)).toBe(false);
  });
});

describe('costos', () => {
  const insumos = [{ id: 'i1', precioReferencia: 10 }];
  const maquinas = [{ id: 'm1', costoReferencia: 50 }];
  it('usa costo informado o el de referencia del catálogo', () => {
    const c = estimarCostos(
      {
        costoManoObraServicio: 100,
        insumos: [
          { idInsumo: 'i1', cantidadUtilizada: 3, costoUnitario: null },
          { idInsumo: 'i1', cantidadUtilizada: 2, costoUnitario: 4 },
        ],
        maquinarias: [
          { idMaquinaria: 'm1', horasHectareasTrabajadas: 2 },
          { idMaquinaria: 'm1', horasHectareasTrabajadas: 9, costoAsociado: 25 },
        ],
      },
      insumos,
      maquinas,
    );
    expect(c).toEqual({ insumos: 38, maquinaria: 125, manoObra: 100, total: 263 });
  });
  it('dosis por hectárea', () => {
    expect(dosisPorHa(30, 12)).toBe(2.5);
    expect(dosisPorHa(30, 0)).toBeNull();
  });
});

describe('formulario de ejecución', () => {
  it('valida que el inicio no sea posterior al fin', () => {
    expect(esquemaEjecucion.safeParse({ ...EJECUCION_VACIA, inicio: 2_000, fin: 1_000 }).success).toBe(false);
    expect(esquemaEjecucion.safeParse({ ...EJECUCION_VACIA, inicio: 1_000, fin: 2_000 }).success).toBe(true);
  });
  it('rechaza cantidades vacías o no positivas', () => {
    const v = { ...EJECUCION_VACIA, insumos: [{ idInsumo: 'i1', cantidad: '0', costoUnitario: '' }] };
    expect(esquemaEjecucion.safeParse(v).success).toBe(false);
  });
  it('convierte al contrato de la API con UUID por línea', () => {
    const ahora = Date.parse('2026-12-01T12:00:00Z');
    const r = aRequestEjecucion(
      { ...EJECUCION_VACIA, costoManoObra: '1.200,5', insumos: [{ idInsumo: 'i1', cantidad: '2,5', costoUnitario: '' }] },
      ahora,
    );
    expect(r.costoManoObraServicio).toBe(1200.5);
    expect(r.fechaHoraInicio).toBeNull();
    expect(Date.parse(r.fechaHoraRealizacion)).toBe(Math.floor(ahora / 1000) * 1000);
    expect(r.insumos[0]).toMatchObject({ idInsumo: 'i1', cantidadUtilizada: 2.5, costoUnitario: null });
    expect(r.insumos[0].idTareaInsumo).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('reloj (RNF-06)', () => {
  const ahora = 1_800_000_000_000;
  it('confía cuando GPS y servidor coinciden', () => {
    expect(verificarReloj(ahora - 1000, 2000, ahora).confiable).toBe(true);
    expect(verificarReloj(null, null, ahora).confiable).toBe(true);
  });
  it('detecta manipulación contra el GPS o el servidor', () => {
    expect(verificarReloj(ahora - DESFASE_TOLERADO_MS - 1, 0, ahora).confiable).toBe(false);
    expect(verificarReloj(null, -DESFASE_TOLERADO_MS - 1, ahora).confiable).toBe(false);
  });
});

describe('evidencia de galería', () => {
  const ahora = new Date(2026, 11, 1, 12, 0, 0).getTime();
  it('parsea fechas EXIF', () => {
    expect(parsearFechaExif('2026:12:01 10:30:00')?.getHours()).toBe(10);
    expect(parsearFechaExif('ayer')).toBeNull();
  });
  it('acepta fotos de las últimas 24 h y respeta GPS EXIF con signo', () => {
    const r = validarFotoGaleria(
      { DateTimeOriginal: '2026:12:01 08:00:00', GPSLatitude: 32.5, GPSLatitudeRef: 'S', GPSLongitude: 56.1, GPSLongitudeRef: 'W' },
      ahora,
    );
    expect(r.ubicacion).toEqual({ latitud: -32.5, longitud: -56.1, precisionM: null });
  });
  it('rechaza fotos sin fecha, viejas o del futuro', () => {
    expect(() => validarFotoGaleria({}, ahora)).toThrow(/EXIF/);
    expect(() => validarFotoGaleria({ DateTimeOriginal: '2026:11:29 12:00:00' }, ahora)).toThrow(/24 horas/);
    expect(() => validarFotoGaleria({ DateTimeOriginal: '2026:12:01 13:00:00' }, ahora)).toThrow(/posterior/);
  });
});

describe('clasificador local sin conexión', () => {
  const tipos = [
    { id: 'p', nombre: 'Plaga', categoria: 'Biologico' },
    { id: 'm', nombre: 'Maleza', categoria: 'Biologico' },
    { id: 'g', nombre: 'Granizo', categoria: 'Climatico' },
  ] as TipoEvento[];
  it('normaliza tildes y mayúsculas', () => {
    expect(normalizar('Sequía FUERTE')).toBe('sequia fuerte');
  });
  it('sugiere el tipo por sinónimos', () => {
    expect(sugerirTipoPorTexto('Hay muchas isocas y chinches', tipos)?.id).toBe('p');
    expect(sugerirTipoPorTexto('Rama negra en la cabecera', tipos)?.id).toBe('m');
    expect(sugerirTipoPorTexto('cayó piedra anoche', tipos)?.id).toBe('g');
    expect(sugerirTipoPorTexto('ok', tipos)).toBeNull();
  });
  it('sugiere severidad por expresiones de daño', () => {
    expect(sugerirSeveridadPorTexto('pérdida total del lote')).toBe('Critica');
    expect(sugerirSeveridadPorTexto('daño grave')).toBe('Alta');
    expect(sugerirSeveridadPorTexto('focos aislados')).toBe('Baja');
    expect(sugerirSeveridadPorTexto('normal')).toBeNull();
  });
});

describe('distancia al potrero', () => {
  // import tardío para no tocar el encabezado del archivo
  const { distanciaAlPoligonoM } = jest.requireActual('@/lib/geo/geometria') as typeof import('@/lib/geo/geometria');
  const lote = cuadrado(-56.01, -32.01); // ~940 m x ~1.1 km
  it('es 0 dentro del polígono', () => {
    expect(distanciaAlPoligonoM({ longitud: -56.005, latitud: -32.005 }, lote)).toBe(0);
  });
  it('mide los metros hasta el borde más cercano', () => {
    // 0.001° de latitud al norte del borde superior (-32.0): ~110 m
    const d = distanciaAlPoligonoM({ longitud: -56.005, latitud: -31.999 }, lote);
    expect(d).toBeGreaterThan(105);
    expect(d).toBeLessThan(115);
  });
  it('lejos es grande', () => {
    expect(distanciaAlPoligonoM({ longitud: -55.5, latitud: -32.005 }, lote)).toBeGreaterThan(40_000);
  });
});
