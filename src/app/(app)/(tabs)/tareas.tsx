import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { RefreshControl, View } from 'react-native';

import { TarjetaTarea } from '@/components/dominio/tarjetas';
import { Boton, Cargando, Opciones, Vacio } from '@/components/ui';
import { useTareas, useTareasRealizadas } from '@/hooks/datos';
import { useAuth } from '@/stores/auth';
import { useSync } from '@/stores/sync';

type Vista = 'mias' | 'todas' | 'realizadas';

/** Bandeja de tareas (HU-05b). El contratista solo recibe del servidor las tareas que tiene asignadas. */
export default function Tareas() {
  const { capacidades: cap, sesion } = useAuth();
  const { data, isLoading } = useTareas();
  const { sincronizando, sincronizar, enLinea } = useSync();
  const [vista, setVista] = useState<Vista>('mias');
  const realizadas = useTareasRealizadas();

  const lista = useMemo(() => {
    if (vista === 'realizadas') {
      // Lo del servidor más lo realizado en este teléfono (aunque todavía no se haya sincronizado).
      const propias = (data ?? []).filter((t) => t.estadoTarea === 'Realizada' && t.idUsuarioEjecutor === sesion?.idUsuario);
      const ids = new Set(propias.map((t) => t.idTarea));
      return [...propias, ...(realizadas.data ?? []).filter((t) => !ids.has(t.idTarea))].sort((a, b) =>
        (b.fechaHoraRealizacion ?? '').localeCompare(a.fechaHoraRealizacion ?? ''),
      );
    }
    const pendientes = (data ?? []).filter((t) => t.estadoTarea === 'Pendiente' || t.sync !== 'SINCRONIZADO');
    return vista === 'mias' ? pendientes.filter((t) => t.idUsuarioEjecutor === sesion?.idUsuario) : pendientes;
  }, [data, realizadas.data, vista, sesion?.idUsuario]);

  if (isLoading) return <Cargando />;

  const opciones: { valor: Vista; etiqueta: string }[] = [
    { valor: 'mias', etiqueta: 'Asignadas a mí' },
    ...(cap.asignarTareas ? [{ valor: 'todas' as Vista, etiqueta: 'Todas' }] : []),
    { valor: 'realizadas', etiqueta: 'Realizadas' },
  ];

  return (
    <View className="flex-1 bg-stone-100">
      <FlashList
        data={lista}
        keyExtractor={(t) => t.idTarea}
        contentContainerStyle={{ padding: 16, paddingBottom: 120 }}
        ItemSeparatorComponent={() => <View className="h-3" />}
        refreshControl={<RefreshControl refreshing={sincronizando} onRefresh={() => void sincronizar()} />}
        ListHeaderComponent={
          <View className="pb-3">
            <Opciones<Vista> columnas={opciones.length === 3 ? 3 : 2} valor={vista} onCambiar={setVista} opciones={opciones} />
          </View>
        }
        ListEmptyComponent={
          vista === 'realizadas' && !enLinea && lista.length === 0 ? (
            <Vacio icono="cloud-off-outline" titulo="Sin conexión" texto="Conectate para ver el historial completo de tareas realizadas." />
          ) : (
            <Vacio icono="clipboard-check-outline" titulo="Nada pendiente" texto="No tenés tareas en esta bandeja." />
          )
        }
        renderItem={({ item }) => <TarjetaTarea tarea={item} mostrarCosto={cap.verCostos} />}
      />
      {cap.crearTareas ? (
        <View className="absolute bottom-4 left-4 right-4">
          <Boton
            titulo={cap.asignarTareas ? 'Nueva tarea' : 'Registrar labor realizada'}
            icono="plus-circle"
            onPress={() =>
              router.push({ pathname: '/tarea/nueva', params: cap.asignarTareas || !cap.ejecutarTareas ? {} : { espontanea: '1' } })
            }
          />
        </View>
      ) : null}
    </View>
  );
}
