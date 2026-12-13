/**
 * Fechas y números para la UI (es-UY) y para la API.
 * La API exige instantes con zona horaria y fechas "AAAA-MM-DD" para DateOnly.
 */

const dos = (n: number) => String(n).padStart(2, '0');

/** ISO 8601 con el desplazamiento local del dispositivo, p. ej. 2026-11-20T10:30:00-03:00. */
export function isoConZona(fecha: Date = new Date()): string {
  const offsetMin = -fecha.getTimezoneOffset();
  const signo = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  return (
    `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}` +
    `T${dos(fecha.getHours())}:${dos(fecha.getMinutes())}:${dos(fecha.getSeconds())}` +
    `${signo}${dos(Math.floor(abs / 60))}:${dos(abs % 60)}`
  );
}

/** Fecha local "AAAA-MM-DD" (DateOnly). */
export function fechaSolo(fecha: Date = new Date()): string {
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
}

/** Interpreta "AAAA-MM-DD" como fecha local (no UTC, que la correría un día hacia atrás). */
export function parsearFechaSolo(valor: string): Date {
  const [a, m, d] = valor.slice(0, 10).split('-').map(Number);
  return new Date(a, m - 1, d);
}

export function formatoFecha(valor: string | null | undefined): string {
  if (!valor) return '—';
  const fecha = valor.length === 10 ? parsearFechaSolo(valor) : new Date(valor);
  return fecha.toLocaleDateString('es-UY', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatoFechaHora(valor: string | null | undefined): string {
  if (!valor) return '—';
  return new Date(valor).toLocaleString('es-UY', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatoRelativo(valor: string, ahora: number = Date.now()): string {
  const min = Math.round((ahora - Date.parse(valor)) / 60_000);
  if (min < 1) return 'recién';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return `hace ${d} ${d === 1 ? 'día' : 'días'}`;
}

/** Duración en horas legible: "36 h" o "4,5 días". */
export function formatoHoras(horas: number | null | undefined): string {
  if (horas == null) return '—';
  if (horas < 48) return `${horas.toLocaleString('es-UY', { maximumFractionDigits: 1 })} h`;
  return `${(horas / 24).toLocaleString('es-UY', { maximumFractionDigits: 1 })} días`;
}

export function formatoMoneda(valor: number | null | undefined): string {
  if (valor == null) return '—';
  return `US$ ${valor.toLocaleString('es-UY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatoNumero(valor: number | null | undefined, decimales = 1): string {
  if (valor == null) return '—';
  return valor.toLocaleString('es-UY', { maximumFractionDigits: decimales });
}

/** Convierte texto de un campo numérico ("1.234,5" o "1234.5") a número. */
export function parsearNumero(texto: string): number | null {
  const limpio = texto.trim().replace(/\s/g, '');
  if (!limpio) return null;
  const normal = limpio.includes(',') ? limpio.replace(/\./g, '').replace(',', '.') : limpio;
  const n = Number(normal);
  return Number.isFinite(n) ? n : null;
}
