import type { Coordenada, PoligonoGeoJson, Potrero } from '@/lib/api/tipos';

/**
 * Cálculos geográficos locales (sin red): permiten saber en qué potrero está el operario
 * y validar que la evidencia se captura dentro del potrero declarado.
 */

/** Punto dentro de un anillo [[lon, lat], ...] por ray casting. */
export function puntoEnAnillo(lon: number, lat: number, anillo: number[][]): boolean {
  let dentro = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i];
    const [xj, yj] = anillo[j];
    const cruza = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (cruza) dentro = !dentro;
  }
  return dentro;
}

/** Considera los huecos del polígono (anillos interiores). */
export function puntoEnPoligono(p: Coordenada, poligono: PoligonoGeoJson): boolean {
  const [exterior, ...huecos] = poligono.coordinates;
  if (!exterior || !puntoEnAnillo(p.longitud, p.latitud, exterior)) return false;
  return !huecos.some((h) => puntoEnAnillo(p.longitud, p.latitud, h));
}

/**
 * Distancia en metros desde el punto al borde del polígono (0 si está dentro). Usa una proyección plana local,
 * suficientemente exacta para potreros (cientos de metros).
 */
export function distanciaAlPoligonoM(p: Coordenada, poligono: PoligonoGeoJson): number {
  if (puntoEnPoligono(p, poligono)) return 0;
  const anillo = poligono.coordinates[0];
  if (!anillo?.length) return Infinity;
  const mLat = 110_540;
  const mLon = 111_320 * Math.cos((p.latitud * Math.PI) / 180);
  const aXY = ([lon, lat]: number[]) => [(lon - p.longitud) * mLon, (lat - p.latitud) * mLat];
  let mejor = Infinity;
  for (let i = 0; i < anillo.length - 1; i++) {
    const [x1, y1] = aXY(anillo[i]);
    const [x2, y2] = aXY(anillo[i + 1]);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const largo2 = dx * dx + dy * dy;
    const t = largo2 === 0 ? 0 : Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / largo2));
    mejor = Math.min(mejor, Math.hypot(x1 + t * dx, y1 + t * dy));
  }
  return mejor;
}

/** Distancia en metros (haversine). */
export function distanciaMetros(a: Coordenada, b: Coordenada): number {
  const R = 6_371_000;
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(b.latitud - a.latitud);
  const dLon = rad(b.longitud - a.longitud);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitud)) * Math.cos(rad(b.latitud)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function centroide(poligono: PoligonoGeoJson): Coordenada | null {
  const anillo = poligono.coordinates[0];
  if (!anillo?.length) return null;
  // El último vértice repite el primero en GeoJSON: se excluye del promedio.
  const puntos = anillo.length > 1 ? anillo.slice(0, -1) : anillo;
  const suma = puntos.reduce((acc, [lon, lat]) => [acc[0] + lon, acc[1] + lat], [0, 0]);
  return { longitud: suma[0] / puntos.length, latitud: suma[1] / puntos.length };
}

/** Potrero que contiene el punto o, si ninguno lo contiene, el más cercano dentro de `toleranciaM`. */
export function detectarPotrero(
  punto: Coordenada,
  potreros: Potrero[],
  toleranciaM = 300,
): { potrero: Potrero; dentro: boolean } | null {
  const conLimites = potreros.filter((p) => p.poligonoLimites);
  const contenedor = conLimites.find((p) => puntoEnPoligono(punto, p.poligonoLimites!));
  if (contenedor) return { potrero: contenedor, dentro: true };

  let mejor: { potrero: Potrero; d: number } | null = null;
  for (const p of conLimites) {
    const c = centroide(p.poligonoLimites!);
    if (!c) continue;
    const d = distanciaMetros(punto, c);
    if (!mejor || d < mejor.d) mejor = { potrero: p, d };
  }
  return mejor && mejor.d <= toleranciaM ? { potrero: mejor.potrero, dentro: false } : null;
}

/** Región que encuadra un conjunto de coordenadas, para centrar el mapa. */
export function encuadre(puntos: Coordenada[]): { centro: Coordenada; zoom: number } | null {
  if (!puntos.length) return null;
  const lats = puntos.map((p) => p.latitud);
  const lons = puntos.map((p) => p.longitud);
  const centro = {
    latitud: (Math.min(...lats) + Math.max(...lats)) / 2,
    longitud: (Math.min(...lons) + Math.max(...lons)) / 2,
  };
  const extension = Math.max(Math.max(...lats) - Math.min(...lats), Math.max(...lons) - Math.min(...lons));
  // Aproximación: cada nivel de zoom duplica la escala; 360° ≈ zoom 0.
  const zoom = extension > 0 ? Math.min(17, Math.max(3, Math.log2(360 / extension) - 0.5)) : 15;
  return { centro, zoom };
}
