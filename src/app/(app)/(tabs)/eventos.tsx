import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { RefreshControl, View } from 'react-native';

import { TarjetaEvento } from '@/components/dominio/tarjetas';
import { Boton, Cargando, Opciones, Vacio } from '@/components/ui';
import { useEventos } from '@/hooks/datos';
import { useAuth } from '@/stores/auth';
import { useSync } from '@/stores/sync';

type Filtro = 'todos' | 'pendientes' | 'Biologico' | 'Climatico' | 'mios';

export default function Eventos() {
  const { capacidades: cap, sesion } = useAuth();
  const { data, isLoading } = useEventos();
  const { sincronizando, sincronizar } = useSync();
  const [filtro, setFiltro] = useState<Filtro>('todos');

  const lista = useMemo(() => {
    const todos = data ?? [];
    switch (filtro) {
      case 'pendientes':
        return todos.filter((e) => ['Pendiente', 'En Tratamiento', 'No Resuelto', 'Parcialmente Resuelto'].includes(e.estadoResolucion));
      case 'Biologico':
      case 'Climatico':
        return todos.filter((e) => e.categoriaEvento === filtro);
      case 'mios':
        return todos.filter((e) => e.idUsuarioRegistro === sesion?.idUsuario);
      default:
        return todos;
    }
  }, [data, filtro, sesion?.idUsuario]);

  if (isLoading) return <Cargando />;

  return (
    <View className="flex-1 bg-stone-100">
      <FlashList
        data={lista}
        keyExtractor={(e) => e.idEvento}
        contentContainerStyle={{ padding: 16, paddingBottom: 120 }}
        ItemSeparatorComponent={() => <View className="h-3" />}
        refreshControl={<RefreshControl refreshing={sincronizando} onRefresh={() => void sincronizar()} />}
        ListHeaderComponent={
          <View className="pb-3">
            <Opciones<Filtro>
              columnas={3}
              valor={filtro}
              onCambiar={setFiltro}
              opciones={[
                { valor: 'todos', etiqueta: 'Todos' },
                { valor: 'pendientes', etiqueta: 'Sin resolver' },
                { valor: 'mios', etiqueta: 'Míos' },
                { valor: 'Biologico', etiqueta: 'Biológicos', icono: 'bug' },
                { valor: 'Climatico', etiqueta: 'Climáticos', icono: 'weather-lightning-rainy' },
              ]}
            />
          </View>
        }
        ListEmptyComponent={<Vacio icono="leaf" titulo="Sin eventos" texto="No hay eventos de los últimos 30 días con este filtro." />}
        renderItem={({ item }) => <TarjetaEvento evento={item} />}
      />
      {cap.registrarEventos ? (
        <View className="absolute bottom-4 left-4 right-4">
          <Boton titulo="Registrar evento" icono="plus-circle" onPress={() => router.push('/evento/nuevo')} />
        </View>
      ) : null}
    </View>
  );
}
