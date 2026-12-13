/**
 * Configuración de entorno. Solo las variables EXPO_PUBLIC_* llegan al bundle:
 * nunca poner secretos aquí (la clave de IA vive en el servidor, ver src/app/api/ia).
 */
function sinBarraFinal(url: string): string {
  return url.replace(/\/+$/, '');
}

export const API_URL = sinBarraFinal(process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:5041');

/** Servidor de Expo Router que expone /api/ia/* (proxy hacia Claude). */
export const IA_URL = sinBarraFinal(process.env.EXPO_PUBLIC_IA_URL ?? '');

/** En builds de producción la API debe ir sobre TLS (RNF-05). */
export const API_SEGURA = API_URL.startsWith('https://');

export const TIEMPO_ESPERA_MS = 20_000;

/** Precisión GPS máxima aceptada (metros) para registrar evidencia (RNF-06). */
export const PRECISION_GPS_MAXIMA_M = 50;

/** Tamaño del lado mayor de las fotos guardadas (px). Suficiente para evidencia y para IA. */
export const LADO_MAXIMO_FOTO = 1568;

export const MAX_FOTOS_POR_REGISTRO = 6;

/** Margen GPS que tolera la API respecto del polígono del potrero (Negocio:ToleranciaGpsMetros). */
export const TOLERANCIA_GPS_M = 100;
