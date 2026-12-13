/** Celda CSV (RFC 4180) con defensa contra inyección de fórmulas al abrir en Excel/Sheets. */
export function celdaCsv(valor: unknown): string {
  if (valor == null) return '';
  let t = String(valor);
  if (typeof valor !== 'number' && /^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return /[",;\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

export function aCsv<T extends object>(filas: T[], columnas: Partial<Record<keyof T, string>>): string {
  const claves = Object.keys(columnas) as (keyof T)[];
  const encabezado = claves.map((k) => celdaCsv(columnas[k])).join(',');
  const cuerpo = filas.map((f) => claves.map((k) => celdaCsv(f[k])).join(','));
  return [encabezado, ...cuerpo].join('\r\n');
}
