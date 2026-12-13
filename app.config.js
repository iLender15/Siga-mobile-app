/**
 * Extiende app.json con valores que dependen del entorno.
 * GOOGLE_MAPS_API_KEY: clave de "Maps SDK for Android", restringida por paquete y huella SHA-1 en Google Cloud.
 * Sin clave el mapa se reemplaza por una lista (Google Maps cerraría la app). Definirla en .env para
 * `expo start`/prebuild local, o con `eas env:create` para compilaciones en la nube.
 */
module.exports = ({ config }) => {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  return {
    ...config,
    android: {
      ...config.android,
      config: { ...config.android?.config, ...(apiKey ? { googleMaps: { apiKey } } : {}) },
    },
    extra: { ...config.extra, mapasHabilitados: Boolean(apiKey) },
  };
};
