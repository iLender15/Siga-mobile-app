/* Mocks de módulos nativos para las pruebas unitarias de la lógica de dominio (src/lib). */
const mockNodeCrypto = require('crypto');

jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  getRandomBytes: (n) => new Uint8Array(mockNodeCrypto.randomBytes(n)),
  digest: async (_alg, bytes) => {
    const h = mockNodeCrypto.createHash('sha256').update(Buffer.from(bytes)).digest();
    return h.buffer.slice(h.byteOffset, h.byteOffset + h.byteLength);
  },
}));

jest.mock('expo-sqlite/kv-store', () => {
  const datos = new Map();
  return {
    __esModule: true,
    default: {
      getItemSync: (k) => (datos.has(k) ? datos.get(k) : null),
      setItemSync: (k, v) => void datos.set(k, v),
      removeItemSync: (k) => void datos.delete(k),
      getItem: async (k) => (datos.has(k) ? datos.get(k) : null),
      setItem: async (k, v) => void datos.set(k, v),
      removeItem: async (k) => void datos.delete(k),
    },
  };
});

jest.mock('expo-secure-store', () => {
  const datos = new Map();
  return {
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY',
    getItemAsync: async (k) => (datos.has(k) ? datos.get(k) : null),
    setItemAsync: async (k, v) => void datos.set(k, v),
    deleteItemAsync: async (k) => void datos.delete(k),
  };
});

jest.mock('expo-file-system', () => ({
  File: class {},
  Directory: class {},
  Paths: { document: 'file:///doc', cache: 'file:///cache' },
}));

jest.mock('expo-image-manipulator', () => ({ ImageManipulator: { manipulate: jest.fn() }, SaveFormat: { JPEG: 'jpeg' } }));
