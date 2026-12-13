import Constants from 'expo-constants';
import { AppleMaps, GoogleMaps } from 'expo-maps';
import { Platform, View } from 'react-native';

import type { Coordenada } from '@/lib/api/tipos';
import { encuadre } from '@/lib/geo/geometria';

import { ListaPotreros } from './mapa.lista';
import { COLOR_SEVERIDAD, type PropsMapa } from './mapa.shared';

export { COLOR_SEVERIDAD, type PropsMapa };

/**
 * Mapa de potreros y eventos (RF-07, RF-25). Usa Apple Maps en iOS y Google Maps en Android (expo-maps).
 * Vista satelital/híbrida: en campo es más útil reconocer lotes y caminos que calles.
 */

const aCoords = (anillo: number[][]) => anillo.map(([longitude, latitude]) => ({ latitude, longitude }));

export function camaraInicial(p: PropsMapa) {
  const puntos: Coordenada[] = [
    ...p.potreros.flatMap((x) =>
      (x.poligonoLimites?.coordinates[0] ?? []).map(([longitud, latitud]) => ({ latitud, longitud })),
    ),
    ...(p.eventos ?? []).flatMap((e) => (e.ubicacion ? [e.ubicacion] : [])),
  ];
  if (!puntos.length && p.ubicacion) puntos.push(p.ubicacion);
  const e = encuadre(puntos);
  return e
    ? { coordinates: { latitude: e.centro.latitud, longitude: e.centro.longitud }, zoom: e.zoom }
    : { coordinates: { latitude: -32.5, longitude: -56 }, zoom: 6 }; // Uruguay
}

/** Google Maps cierra la app si la compilación no incluye clave (ver app.config.js): se avisa en lugar de caer. */
const MAPA_ANDROID_DISPONIBLE = Constants.expoConfig?.extra?.mapasHabilitados === true;

export function MapaPotreros(p: PropsMapa) {
  if (Platform.OS === 'android' && !MAPA_ANDROID_DISPONIBLE) {
    return <ListaPotreros {...p} motivo="Mapa no disponible: falta la clave de Google Maps en esta compilación" />;
  }
  const polygons = p.potreros
    .filter((x) => x.poligonoLimites)
    .map((x) => {
      const activo = x.idPotrero === p.seleccionado;
      const conCultivo = !!x.campanaEnCurso;
      return {
        id: x.idPotrero,
        coordinates: aCoords(x.poligonoLimites!.coordinates[0]),
        color: activo ? '#facc1566' : conCultivo ? '#3f8f1f55' : '#a8a29e55',
        lineColor: activo ? '#facc15' : conCultivo ? '#1a440b' : '#57534e',
        lineWidth: activo ? 4 : 2,
      };
    });

  const circles = [
    ...(p.calor ?? []).map((c, i) => ({
      id: `calor-${i}`,
      center: { latitude: c.latitud, longitude: c.longitud },
      radius: 40 + 160 * c.intensidad,
      color: `rgba(220, 38, 38, ${0.15 + 0.45 * c.intensidad})`,
      lineColor: '#00000000',
      lineWidth: 0,
    })),
    ...(p.eventos ?? [])
      .filter((e) => e.ubicacion)
      .map((e) => ({
        id: e.idEvento,
        center: { latitude: e.ubicacion!.latitud, longitude: e.ubicacion!.longitud },
        radius: 18,
        color: COLOR_SEVERIDAD[e.severidad],
        lineColor: '#ffffff',
        lineWidth: 2,
      })),
  ];

  const camara = camaraInicial(p);
  const estilo = { flex: 1 };

  const alPoligono = (e: { id?: string }) => e.id && p.onPotrero?.(e.id);
  const alCirculo = (e: { id?: string }) => {
    if (e.id && !e.id.startsWith('calor-')) p.onEvento?.(e.id);
  };

  return (
    <View style={{ height: p.alto ?? undefined, flex: p.alto ? undefined : 1 }} className="overflow-hidden rounded-2xl">
      {Platform.OS === 'ios' ? (
        <AppleMaps.View
          style={estilo}
          cameraPosition={camara}
          polygons={polygons}
          circles={circles}
          properties={{ mapType: AppleMaps.MapType.HYBRID, isMyLocationEnabled: true }}
          uiSettings={{ myLocationButtonEnabled: true, compassEnabled: true, scaleBarEnabled: true }}
          onPolygonClick={alPoligono}
          onCircleClick={alCirculo}
        />
      ) : (
        <GoogleMaps.View
          style={estilo}
          cameraPosition={camara}
          polygons={polygons}
          circles={circles}
          properties={{ mapType: GoogleMaps.MapType.HYBRID, isMyLocationEnabled: true }}
          uiSettings={{ myLocationButtonEnabled: true, compassEnabled: true, mapToolbarEnabled: false }}
          onPolygonClick={alPoligono}
          onCircleClick={alCirculo}
        />
      )}
    </View>
  );
}
