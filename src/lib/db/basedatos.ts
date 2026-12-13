import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';

import { aHex } from '@/lib/util/uuid';

/**
 * Base local del dispositivo (RF-18, RNF-01). Con el plugin `useSQLCipher` el archivo queda cifrado con
 * AES-256; la clave es aleatoria por instalación y vive solo en el llavero/Keystore.
 */
const NOMBRE = 'siga.db';
const CLAVE_CIFRADO = 'siga.db.clave';

const MIGRACIONES: string[] = [
  // v1
  `
  CREATE TABLE IF NOT EXISTS meta (clave TEXT PRIMARY KEY NOT NULL, valor TEXT);

  -- Datos de referencia del paquete offline (catálogos, estructura, campañas, tareas, eventos).
  CREATE TABLE IF NOT EXISTS cache (
    tipo TEXT NOT NULL,
    id TEXT NOT NULL,
    id_padre TEXT,
    datos TEXT NOT NULL,
    PRIMARY KEY (tipo, id)
  );
  CREATE INDEX IF NOT EXISTS ix_cache_padre ON cache (tipo, id_padre);

  -- Outbox: registros creados en el dispositivo pendientes de enviar (patrón Outbox, §10.2).
  CREATE TABLE IF NOT EXISTS outbox (
    id TEXT NOT NULL,
    tipo TEXT NOT NULL CHECK (tipo IN ('Evento', 'Tarea', 'Ejecucion')),
    id_usuario TEXT NOT NULL,
    payload TEXT NOT NULL,
    resumen TEXT,
    estado TEXT NOT NULL DEFAULT 'PENDIENTE_SYNC' CHECK (estado IN ('PENDIENTE_SYNC', 'SINCRONIZADO', 'ERROR')),
    intentos INTEGER NOT NULL DEFAULT 0,
    ultimo_error TEXT,
    creado_en TEXT NOT NULL,
    sincronizado_en TEXT,
    PRIMARY KEY (tipo, id)
  );
  CREATE INDEX IF NOT EXISTS ix_outbox_estado ON outbox (id_usuario, estado);

  -- Fotografías de evidencia: el binario queda en el almacenamiento privado de la app.
  CREATE TABLE IF NOT EXISTS foto (
    id TEXT PRIMARY KEY NOT NULL,
    id_evento TEXT,
    id_tarea TEXT,
    id_usuario TEXT NOT NULL,
    ruta TEXT NOT NULL,
    hash_sha256 TEXT NOT NULL,
    mime TEXT NOT NULL,
    fecha_captura TEXT NOT NULL,
    latitud REAL NOT NULL,
    longitud REAL NOT NULL,
    precision_m REAL,
    origen TEXT NOT NULL CHECK (origen IN ('camara', 'galeria')),
    archivo_subido INTEGER NOT NULL DEFAULT 0,
    estado TEXT NOT NULL DEFAULT 'PENDIENTE_SYNC' CHECK (estado IN ('PENDIENTE_SYNC', 'SINCRONIZADO', 'ERROR')),
    intentos INTEGER NOT NULL DEFAULT 0,
    ultimo_error TEXT,
    creado_en TEXT NOT NULL,
    CHECK ((id_evento IS NULL) <> (id_tarea IS NULL))
  );
  CREATE INDEX IF NOT EXISTS ix_foto_evento ON foto (id_evento);
  CREATE INDEX IF NOT EXISTS ix_foto_tarea ON foto (id_tarea);
  CREATE INDEX IF NOT EXISTS ix_foto_estado ON foto (id_usuario, estado);
  `,
];

let apertura: Promise<SQLite.SQLiteDatabase> | null = null;

async function claveDeCifrado(): Promise<string> {
  const opciones = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
  let clave = await SecureStore.getItemAsync(CLAVE_CIFRADO, opciones);
  if (!clave) {
    clave = aHex(Crypto.getRandomBytes(32));
    await SecureStore.setItemAsync(CLAVE_CIFRADO, clave, opciones);
  }
  return clave;
}

async function abrir(): Promise<SQLite.SQLiteDatabase> {
  const db = await SQLite.openDatabaseAsync(NOMBRE);

  // PRAGMA key debe ser la primera sentencia. La clave es hex generada por nosotros (sin comillas posibles).
  const version = await db.getFirstAsync<{ cipher_version: string }>('PRAGMA cipher_version');
  if (version?.cipher_version) {
    await db.execAsync(`PRAGMA key = "x'${await claveDeCifrado()}'"`);
  } else if (!__DEV__) {
    throw new Error('La base local no está cifrada: compile la app con el plugin expo-sqlite useSQLCipher.');
  }

  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  await migrar(db);
  return db;
}

async function migrar(db: SQLite.SQLiteDatabase): Promise<void> {
  const fila = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let actual = fila?.user_version ?? 0;
  while (actual < MIGRACIONES.length) {
    const sql = MIGRACIONES[actual];
    await db.withTransactionAsync(async () => {
      await db.execAsync(sql);
    });
    actual += 1;
    await db.execAsync(`PRAGMA user_version = ${actual}`);
  }
}

/** Conexión única compartida (también la usa la tarea de sincronización en segundo plano). */
export function obtenerDb(): Promise<SQLite.SQLiteDatabase> {
  apertura ??= abrir().catch((e) => {
    apertura = null;
    throw e;
  });
  return apertura;
}
