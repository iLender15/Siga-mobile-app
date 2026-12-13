import { Stack } from 'expo-router';

import { useEnlacesDeNotificaciones, useSincronizacionAutomatica } from '@/hooks/plataforma';

export default function LayoutAutenticado() {
  useSincronizacionAutomatica();
  useEnlacesDeNotificaciones(true);

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: '#1a440b' },
        headerTintColor: '#ffffff',
        headerTitleStyle: { fontWeight: '700' },
        headerBackTitle: 'Volver',
        contentStyle: { backgroundColor: '#f5f5f4' },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="evento/nuevo" options={{ title: 'Nuevo evento', presentation: 'fullScreenModal' }} />
      <Stack.Screen name="evento/[id]" options={{ title: 'Evento' }} />
      <Stack.Screen name="tarea/[id]" options={{ title: 'Tarea' }} />
      <Stack.Screen name="tarea/nueva" options={{ title: 'Nueva tarea', presentation: 'fullScreenModal' }} />
      <Stack.Screen name="tarea/ejecutar/[id]" options={{ title: 'Registrar ejecución', presentation: 'fullScreenModal' }} />
      <Stack.Screen name="tarea/evaluar/[id]" options={{ title: 'Evaluar resultado', presentation: 'modal' }} />
      <Stack.Screen name="potrero/[id]" options={{ title: 'Potrero' }} />
      <Stack.Screen name="campana/[id]" options={{ title: 'Campaña' }} />
      <Stack.Screen name="reportes" options={{ title: 'Informes' }} />
      <Stack.Screen name="asistente" options={{ title: 'Asistente IA' }} />
      <Stack.Screen name="escaner" options={{ title: 'Escanear código', presentation: 'fullScreenModal', headerShown: false }} />
      <Stack.Screen name="sincronizacion" options={{ title: 'Sincronización' }} />
    </Stack>
  );
}
