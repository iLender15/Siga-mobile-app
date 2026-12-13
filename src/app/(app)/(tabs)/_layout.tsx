import { Tabs } from 'expo-router/js-tabs';
import { Text, View, type ColorValue } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BannerSync } from '@/components/dominio/estado';
import { Icono, type NombreIcono } from '@/components/ui';
import { useAuth } from '@/stores/auth';

const icono =
  (nombre: NombreIcono) =>
  function IconoTab({ color }: { color: ColorValue }) {
    return <Icono nombre={nombre} color={typeof color === 'string' ? color : undefined} tamano={28} />;
  };

/** Pestañas visibles según el rol: el contratista solo ve sus tareas (HU-06b). */
export default function LayoutPestanas() {
  const cap = useAuth((s) => s.capacidades);

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: '#1a440b' },
        headerTintColor: '#fff',
        headerTitleStyle: { fontWeight: '700', fontSize: 20 },
        tabBarActiveTintColor: '#1a440b',
        tabBarInactiveTintColor: '#57534e',
        tabBarLabelStyle: { fontSize: 13, fontWeight: '700' },
        tabBarStyle: { height: 72, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#d6d3d1' },
        header: ({ options }) => (
          <SafeAreaView edges={['top']} className="bg-campo-800">
            <View className="px-4 pb-2 pt-1">
              <Text className="text-2xl font-extrabold text-white">{options.title}</Text>
            </View>
            <BannerSync />
          </SafeAreaView>
        ),
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Inicio', tabBarIcon: icono('home-variant') }} />
      <Tabs.Screen
        name="mapa"
        options={{ title: 'Mapa', tabBarIcon: icono('map-search'), href: cap.verEstructura ? undefined : null }}
      />
      <Tabs.Screen
        name="eventos"
        options={{ title: 'Eventos', tabBarIcon: icono('bug'), href: cap.registrarEventos || cap.verReportes ? undefined : null }}
      />
      <Tabs.Screen
        name="tareas"
        options={{ title: 'Tareas', tabBarIcon: icono('clipboard-check'), href: cap.ejecutarTareas || cap.crearTareas ? undefined : null }}
      />
      <Tabs.Screen name="mas" options={{ title: 'Más', tabBarIcon: icono('dots-horizontal-circle') }} />
    </Tabs>
  );
}
