import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Boton, Icono, Vacio } from '@/components/ui';
import { listarCache, obtenerCache } from '@/lib/db/repositorio';
import { normalizar } from '@/lib/ia/asistente';
import { interpretarCodigo } from '@/lib/util/codigos';
import { usePuente } from '@/stores/puente';

type Modo = 'potrero' | 'insumo' | 'libre';

/**
 * Lector de códigos QR y de barras (cartel del potrero, envase del insumo). Según desde dónde se abrió:
 *  - modo=potrero: completa el potrero del formulario y vuelve.
 *  - modo=insumo: agrega el insumo a la ejecución y vuelve.
 *  - libre: abre la ficha del potrero escaneado.
 */
export default function Escaner() {
  const { modo = 'libre' } = useLocalSearchParams<{ modo?: Modo }>();
  const [permiso, pedirPermiso] = useCameraPermissions();
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [linterna, setLinterna] = useState(false);
  const ocupado = useRef(false);
  const ultimo = useRef<string | null>(null);

  const leer = async ({ data }: BarcodeScanningResult) => {
    if (ocupado.current || data === ultimo.current) return;
    ocupado.current = true;
    ultimo.current = data;
    try {
      const destino = await resolver(data, modo);
      if (!destino) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        setMensaje(modo === 'insumo' ? 'El código no corresponde a un insumo del catálogo.' : 'El código no corresponde a un potrero de tu empresa.');
        return;
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (destino.tipo === 'potrero') {
        if (modo === 'potrero') {
          usePuente.getState().establecer({ potreroEscaneado: destino.id });
          router.back();
        } else {
          router.replace(`/potrero/${destino.id}`);
        }
      } else {
        usePuente.getState().establecer({ insumoEscaneado: destino.id });
        router.back();
      }
    } finally {
      ocupado.current = false;
    }
  };

  if (!permiso) return <View className="flex-1 bg-black" />;
  if (!permiso.granted) {
    return (
      <SafeAreaView className="flex-1 bg-stone-100">
        <Vacio icono="camera-off" titulo="Permiso de cámara" texto="SIGA usa la cámara para leer los códigos QR de los potreros y de los envases.">
          <Boton
            titulo={permiso.canAskAgain ? 'Permitir cámara' : 'Abrir Ajustes'}
            icono="camera"
            onPress={() => (permiso.canAskAgain ? void pedirPermiso() : void Linking.openSettings())}
          />
          <Boton titulo="Volver" variante="fantasma" onPress={() => router.back()} />
        </Vacio>
      </SafeAreaView>
    );
  }

  return (
    <View className="flex-1 bg-black">
      <CameraView
        style={{ flex: 1 }}
        facing="back"
        enableTorch={linterna}
        barcodeScannerSettings={{ barcodeTypes: ['qr', 'datamatrix', 'ean13', 'ean8', 'code128', 'upc_a'] }}
        onBarcodeScanned={(r) => void leer(r)}
      />
      <SafeAreaView className="absolute inset-0" pointerEvents="box-none">
        <View className="flex-row items-center justify-between p-4">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cerrar"
            onPress={() => router.back()}
            className="h-14 w-14 items-center justify-center rounded-full bg-black/60"
          >
            <Icono nombre="close" color="#fff" tamano={28} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={linterna ? 'Apagar linterna' : 'Encender linterna'}
            onPress={() => setLinterna((v) => !v)}
            className="h-14 w-14 items-center justify-center rounded-full bg-black/60"
          >
            <Icono nombre={linterna ? 'flashlight-off' : 'flashlight'} color="#fff" tamano={28} />
          </Pressable>
        </View>
        <View className="flex-1 items-center justify-center" pointerEvents="none">
          <View className="h-64 w-64 rounded-3xl border-4 border-white/90" />
        </View>
        <View className="gap-2 bg-black/70 p-5">
          <Text className="text-center text-lg font-bold text-white">
            {modo === 'insumo' ? 'Apuntá al código del envase' : 'Apuntá al código QR del potrero'}
          </Text>
          {mensaje ? (
            <Pressable onPress={() => { setMensaje(null); ultimo.current = null; }}>
              <Text className="text-center text-base text-amber-300">{mensaje} Tocá para reintentar.</Text>
            </Pressable>
          ) : (
            <Text className="text-center text-sm text-stone-300">Funciona sin conexión con los datos descargados.</Text>
          )}
        </View>
      </SafeAreaView>
    </View>
  );
}

async function resolver(datos: string, modo: Modo): Promise<{ tipo: 'potrero' | 'insumo'; id: string } | null> {
  const c = interpretarCodigo(datos);
  const buscarPotrero = async (id: string) => ((await obtenerCache('potrero', id)) ? { tipo: 'potrero' as const, id } : null);
  const buscarInsumo = async (id: string) => ((await obtenerCache('insumo', id)) ? { tipo: 'insumo' as const, id } : null);

  if (c.tipo === 'potrero') return modo === 'insumo' ? null : buscarPotrero(c.id);
  if (c.tipo === 'insumo') return modo === 'potrero' ? null : buscarInsumo(c.id);
  if (c.tipo === 'uuid') return modo === 'insumo' ? buscarInsumo(c.id) : buscarPotrero(c.id);

  // Texto libre: código de potrero impreso ("P-12") o código de barras del envase en el catálogo.
  const q = normalizar(c.valor);
  if (modo !== 'insumo') {
    const p = (await listarCache('potrero')).find((x) => normalizar(x.nombreCodigo) === q);
    if (p) return { tipo: 'potrero', id: p.idPotrero };
  }
  if (modo === 'insumo') {
    const i = (await listarCache('insumo')).find((x) => normalizar(`${x.nombre} ${x.descripcion ?? ''}`).includes(q));
    if (i) return { tipo: 'insumo', id: i.id };
  }
  return null;
}
