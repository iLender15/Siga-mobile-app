import * as Crypto from 'expo-crypto';

/**
 * UUID v7 (RFC 9562): 48 bits de timestamp en ms + aleatorio. Se genera en el dispositivo al crear
 * el registro y es su identificador definitivo y clave de idempotencia (RF-19, RN-10). Al ser
 * ordenable por tiempo, mantiene la cola de sincronización en orden de captura.
 */
export function uuidV7(ahora: number = Date.now(), aleatorio: Uint8Array = Crypto.getRandomBytes(10)): string {
  const b = new Uint8Array(16);
  let ts = ahora;
  for (let i = 5; i >= 0; i--) {
    b[i] = ts % 256;
    ts = Math.floor(ts / 256);
  }
  b.set(aleatorio.subarray(0, 10), 6);
  b[6] = (b[6] & 0x0f) | 0x70; // versión 7
  b[8] = (b[8] & 0x3f) | 0x80; // variante RFC
  const hex = aHex(b);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function aHex(bytes: Uint8Array): string {
  let s = '';
  for (const byte of bytes) s += byte.toString(16).padStart(2, '0');
  return s;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const esUuid = (v: string) => UUID.test(v);
