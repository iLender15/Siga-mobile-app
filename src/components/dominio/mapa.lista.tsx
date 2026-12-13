import { Pressable, Text, View } from 'react-native';

import type { PropsMapa } from './mapa.shared';

/** Sin mapa nativo (web, o Android sin clave de Google Maps): se listan los potreros con su situación. */
export function ListaPotreros(p: PropsMapa & { motivo?: string }) {
  return (
    <View style={{ height: p.alto }} className="gap-2 rounded-2xl border border-stone-300 bg-white p-4">
      <Text className="text-base font-bold text-tinta">{p.motivo ?? 'Mapa disponible en la app móvil'}</Text>
      {p.potreros.map((x) => (
        <Pressable key={x.idPotrero} onPress={() => p.onPotrero?.(x.idPotrero)} className="py-1">
          <Text className="text-base text-campo-800">
            {x.nombreCodigo} · {x.situacion}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
