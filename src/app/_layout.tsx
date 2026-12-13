import '../global.css';
// Define la tarea de sincronización en el ámbito global (requisito de expo-task-manager).
import '@/lib/sync/segundo-plano';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { useConectividad } from '@/hooks/plataforma';
import { ApiError } from '@/lib/api/cliente';
import { obtenerDb } from '@/lib/db/basedatos';
import { useAuth } from '@/stores/auth';

void SplashScreen.preventAutoHideAsync();

const clienteConsultas = new QueryClient({
  defaultOptions: {
    queries: {
      // Los datos locales cambian solo por acciones del usuario o por sincronización (que invalida).
      staleTime: 30_000,
      retry: (intentos, error) => !(error instanceof ApiError && error.esDefinitivo) && intentos < 2,
      networkMode: 'always', // las consultas a SQLite deben correr también sin red
    },
    mutations: { networkMode: 'always' },
  },
});

export default function LayoutRaiz() {
  const estado = useAuth((s) => s.estado);
  const [errorInicio, setErrorInicio] = useState<string | null>(null);
  useConectividad();

  useEffect(() => {
    (async () => {
      try {
        await obtenerDb();
        await useAuth.getState().iniciar();
      } catch (e) {
        setErrorInicio(e instanceof Error ? e.message : String(e));
      } finally {
        await SplashScreen.hideAsync();
      }
    })();
  }, []);

  if (errorInicio) {
    return (
      <View className="flex-1 items-center justify-center gap-3 bg-stone-100 p-6">
        <Text className="text-xl font-bold text-peligro">No se pudo abrir la base local</Text>
        <Text className="text-center text-base text-stone-800">{errorInicio}</Text>
      </View>
    );
  }
  if (estado === 'cargando') return null;

  return (
    <QueryClientProvider client={clienteConsultas}>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={estado === 'autenticado'}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={estado === 'bloqueado'}>
          <Stack.Screen name="desbloqueo" />
        </Stack.Protected>
        <Stack.Protected guard={estado === 'anonimo'}>
          <Stack.Screen name="login" />
        </Stack.Protected>
      </Stack>
    </QueryClientProvider>
  );
}
