import { ApiError, ErrorDeRed, construirUrl, mensajeDeError, mensajeDeProblema } from '@/lib/api/cliente';
import { aCsv, celdaCsv } from '@/lib/util/csv';
import { interpretarCodigo } from '@/lib/util/codigos';
import { fechaSolo, formatoHoras, formatoRelativo, isoConZona, parsearFechaSolo, parsearNumero } from '@/lib/util/formato';
import { esUuid, uuidV7 } from '@/lib/util/uuid';

describe('uuidV7', () => {
  it('genera UUID v7 válidos y ordenables por tiempo', () => {
    const a = uuidV7(1_700_000_000_000);
    const b = uuidV7(1_700_000_000_001);
    expect(esUuid(a)).toBe(true);
    expect(a[14]).toBe('7');
    expect('89ab').toContain(a[19]);
    expect(a < b).toBe(true);
  });
  it('codifica el timestamp en los primeros 48 bits', () => {
    const id = uuidV7(0x0123456789ab, new Uint8Array(10));
    expect(id.startsWith('01234567-89ab-7000-8000')).toBe(true);
  });
  it('no repite', () => {
    expect(new Set(Array.from({ length: 500 }, () => uuidV7())).size).toBe(500);
  });
});

describe('formato', () => {
  it('isoConZona incluye el desplazamiento y conserva el instante', () => {
    const d = new Date('2026-11-20T13:30:00Z');
    const iso = isoConZona(d);
    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
    expect(Date.parse(iso)).toBe(d.getTime());
  });
  it('fechaSolo / parsearFechaSolo usan hora local (sin correrse un día)', () => {
    const d = parsearFechaSolo('2026-03-01');
    expect(d.getDate()).toBe(1);
    expect(fechaSolo(d)).toBe('2026-03-01');
  });
  it('parsearNumero acepta coma decimal y separador de miles', () => {
    expect(parsearNumero('12,5')).toBe(12.5);
    expect(parsearNumero('1.234,5')).toBe(1234.5);
    expect(parsearNumero('1234.5')).toBe(1234.5);
    expect(parsearNumero('')).toBeNull();
    expect(parsearNumero('abc')).toBeNull();
  });
  it('formatoRelativo y formatoHoras', () => {
    const ahora = Date.parse('2026-12-01T12:00:00Z');
    expect(formatoRelativo('2026-12-01T11:59:50Z', ahora)).toBe('recién');
    expect(formatoRelativo('2026-12-01T11:30:00Z', ahora)).toBe('hace 30 min');
    expect(formatoRelativo('2026-11-30T12:00:00Z', ahora)).toBe('hace 1 día');
    expect(formatoHoras(null)).toBe('—');
    expect(formatoHoras(72)).toMatch(/^3 días$/);
  });
});

describe('cliente API', () => {
  it('construirUrl omite parámetros vacíos y codifica', () => {
    expect(construirUrl('/api/x', { a: 1, b: undefined, c: '', d: 'á b' })).toMatch(/\/api\/x\?a=1&d=%C3%A1%20b$/);
    expect(construirUrl('api/x')).toMatch(/\/api\/x$/);
  });
  it('mensajeDeProblema prioriza errores de validación, luego detail y title', () => {
    expect(mensajeDeProblema(400, { errors: { Campo: ['Requerido'] }, title: 'x' })).toBe('Requerido');
    expect(mensajeDeProblema(409, { detail: 'Inmutable' })).toBe('Inmutable');
    expect(mensajeDeProblema(403, null)).toMatch(/permiso/);
  });
  it('clasifica errores definitivos y transitorios', () => {
    expect(new ApiError(400, null).esDefinitivo).toBe(true);
    expect(new ApiError(409, null).esDefinitivo).toBe(true);
    expect(new ApiError(401, null).esDefinitivo).toBe(false);
    expect(new ApiError(429, null).esDefinitivo).toBe(false);
    expect(new ApiError(500, null).esDefinitivo).toBe(false);
    expect(mensajeDeError(new ErrorDeRed())).toMatch(/Sin conexión/);
    expect(mensajeDeError('raro')).toMatch(/inesperado/);
  });
});

describe('CSV', () => {
  it('escapa comillas, separadores y saltos de línea', () => {
    expect(celdaCsv('a,b')).toBe('"a,b"');
    expect(celdaCsv('di "hola"')).toBe('"di ""hola"""');
    expect(celdaCsv(null)).toBe('');
    expect(celdaCsv(-3.5)).toBe('-3.5');
  });
  it('neutraliza fórmulas (inyección CSV)', () => {
    expect(celdaCsv('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(celdaCsv('+1')).toBe("'+1");
  });
  it('arma encabezado y filas en el orden de las columnas', () => {
    expect(aCsv([{ a: 1, b: 'x' }], { b: 'B', a: 'A' })).toBe('B,A\r\nx,1');
  });
});

describe('códigos QR', () => {
  const id = '0190f5a2-7c3e-7d4b-9a1e-2f3c4d5e6f70';
  it('reconoce los formatos de SIGA', () => {
    expect(interpretarCodigo(`siga://potrero/${id}`)).toEqual({ tipo: 'potrero', id });
    expect(interpretarCodigo(`siga:insumo:${id.toUpperCase()}`)).toEqual({ tipo: 'insumo', id });
    expect(interpretarCodigo(`https://siga.example/potrero/${id}?x=1`)).toEqual({ tipo: 'potrero', id });
  });
  it('UUID suelto y texto libre', () => {
    expect(interpretarCodigo(` ${id} `)).toEqual({ tipo: 'uuid', id });
    expect(interpretarCodigo('7791234567890')).toEqual({ tipo: 'texto', valor: '7791234567890' });
  });
});
