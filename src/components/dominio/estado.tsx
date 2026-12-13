import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';

import type { EstadoResolucion, EstadoTarea, Severidad } from '@/lib/api/tipos';
import type { EstadoSync } from '@/lib/db/repositorio';
import { formatoRelativo } from '@/lib/util/formato';
import { useSync } from '@/stores/sync';

import { Icono, Insignia, type Tono } from '../ui';

export const tonoSeveridad = (s: Severidad): Tono =>
  ({ Baja: 'exito', Media: 'alerta', Alta: 'peligro', Critica: 'peligro' })[s] as Tono;

export const tonoResolucion = (e: EstadoResolucion): Tono =>
  (({
    Pendiente: 'alerta',
    'En Tratamiento': 'info',
    Resuelto: 'exito',
    'Parcialmente Resuelto': 'alerta',
    'No Resuelto': 'peligro',
  }) as Record<EstadoResolucion, Tono>)[e];

export const tonoTarea = (e: EstadoTarea): Tono =>
  (({ Pendiente: 'alerta', Realizada: 'exito', Cancelada: 'neutro' }) as Record<EstadoTarea, Tono>)[e];

export function InsigniaSync({ estado }: { estado: EstadoSync }) {
  if (estado === 'SINCRONIZADO') return null;
  return estado === 'ERROR' ? (
    <Insignia texto="Error de envío" tono="peligro" icono="cloud-alert" />
  ) : (
    <Insignia texto="Pendiente de envío" tono="info" icono="cloud-upload-outline" />
  );
}

/** Franja superior con el estado de conectividad y de la cola (HU-04). */
export function BannerSync() {
  const { enLinea, sincronizando, cola, ultimaSync } = useSync();
  let fondo = 'bg-campo-700';
  let icono: 'cloud-check' | 'cloud-off-outline' | 'cloud-sync' | 'cloud-alert' | 'cloud-upload' = 'cloud-check';
  let texto = ultimaSync ? `Sincronizado ${formatoRelativo(ultimaSync)}` : 'En línea';

  if (!enLinea) {
    fondo = 'bg-stone-800';
    icono = 'cloud-off-outline';
    texto = cola.pendientes ? `Sin conexión · ${cola.pendientes} por enviar` : 'Sin conexión · trabajando offline';
  } else if (sincronizando) {
    fondo = 'bg-info';
    icono = 'cloud-sync';
    texto = 'Sincronizando…';
  } else if (cola.errores) {
    fondo = 'bg-peligro';
    icono = 'cloud-alert';
    texto = `${cola.errores} registro(s) con error`;
  } else if (cola.pendientes) {
    fondo = 'bg-alerta';
    icono = 'cloud-upload';
    texto = `${cola.pendientes} por enviar`;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Estado de sincronización: ${texto}`}
      onPress={() => router.push('/sincronizacion')}
      className={`flex-row items-center gap-2 px-4 py-2 ${fondo}`}
    >
      <Icono nombre={icono} color="#fff" tamano={18} />
      <Text className="flex-1 text-sm font-bold text-white">{texto}</Text>
      <Icono nombre="chevron-right" color="#fff" tamano={18} />
    </Pressable>
  );
}

export function Dato({ icono, texto }: { icono: Parameters<typeof Icono>[0]['nombre']; texto: string }) {
  return (
    <View className="flex-row items-center gap-1.5">
      <Icono nombre={icono} tamano={16} color="#57534e" />
      <Text className="text-sm text-stone-700">{texto}</Text>
    </View>
  );
}
