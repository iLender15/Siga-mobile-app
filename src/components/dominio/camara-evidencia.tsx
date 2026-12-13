import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { desfaseServidorMs, verificarReloj } from '@/lib/geo/reloj';
import { asegurarPermisoUbicacion, describirPrecision, precisionSuficiente } from '@/lib/geo/ubicacion';
import type { Captura, UbicacionCaptura } from '@/lib/media/evidencia';

import { Boton, Icono } from '../ui';

/**
 * Cámara propia de SIGA para evidencia: muestra en vivo la precisión GPS y solo dispara con una posición
 * real del hardware (no simulada) y un reloj confiable. Así la foto queda sellada con quién, cuándo y dónde.
 */
export function CamaraEvidencia({
  visible,
  onCerrar,
  onCapturar,
}: {
  visible: boolean;
  onCerrar: () => void;
  onCapturar: (captura: Captura, ubicacion: UbicacionCaptura) => Promise<void>;
}) {
  const [permiso, pedirPermiso] = useCameraPermissions();
  const camara = useRef<CameraView>(null);
  const [posicion, setPosicion] = useState<Location.LocationObject | null>(null);
  const [errorGps, setErrorGps] = useState<string | null>(null);
  const [disparando, setDisparando] = useState(false);
  const [linterna, setLinterna] = useState(false);

  useEffect(() => {
    if (!visible) return;
    let sub: Location.LocationSubscription | null = null;
    let activo = true;
    (async () => {
      try {
        await asegurarPermisoUbicacion();
        sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, timeInterval: 2000, distanceInterval: 1 },
          (p) => {
            if (!activo) return;
            if (p.mocked) {
              setErrorGps('Ubicación simulada detectada: no se puede registrar evidencia.');
              setPosicion(null);
              return;
            }
            const reloj = verificarReloj(p.timestamp, desfaseServidorMs());
            setErrorGps(reloj.confiable ? null : reloj.motivo!);
            setPosicion(reloj.confiable ? p : null);
          },
          () => activo && setErrorGps('No se pudo leer el GPS.'),
        );
      } catch (e) {
        if (activo) setErrorGps(e instanceof Error ? e.message : 'Sin acceso al GPS.');
      }
    })();
    return () => {
      activo = false;
      sub?.remove();
      setPosicion(null);
    };
  }, [visible]);

  const disparar = async () => {
    if (!camara.current || !posicion) return;
    setDisparando(true);
    try {
      const foto = await camara.current.takePictureAsync({ quality: 0.85, exif: false, skipProcessing: false });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await onCapturar(
        { uri: foto.uri, width: foto.width, height: foto.height, origen: 'camara' },
        {
          latitud: posicion.coords.latitude,
          longitud: posicion.coords.longitude,
          precisionM: posicion.coords.accuracy ?? null,
        },
      );
    } finally {
      setDisparando(false);
    }
  };

  const precision = posicion?.coords.accuracy ?? null;
  const buena = posicion ? precisionSuficiente({ precisionM: precision }) : false;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onCerrar} presentationStyle="fullScreen">
      <View className="flex-1 bg-black">
        {!permiso ? null : !permiso.granted ? (
          <SafeAreaView className="flex-1 items-center justify-center gap-4 p-6">
            <Icono nombre="camera-off" tamano={56} color="#fff" />
            <Text className="text-center text-lg text-white">
              SIGA necesita la cámara para registrar fotografías de evidencia.
            </Text>
            <Boton titulo="Permitir cámara" icono="camera" onPress={pedirPermiso} />
            <Boton titulo="Cancelar" variante="fantasma" onPress={onCerrar} />
          </SafeAreaView>
        ) : (
          <>
            {visible ? (
              <CameraView ref={camara} style={{ flex: 1 }} facing="back" enableTorch={linterna} animateShutter />
            ) : null}
            <SafeAreaView className="absolute inset-0 justify-between" pointerEvents="box-none">
              <View className="flex-row items-center justify-between p-3">
                <Pressable
                  accessibilityLabel="Cerrar cámara"
                  onPress={onCerrar}
                  className="h-14 w-14 items-center justify-center rounded-full bg-black/60"
                >
                  <Icono nombre="close" color="#fff" tamano={30} />
                </Pressable>
                <View className="flex-1 mx-3 rounded-xl bg-black/70 px-3 py-2">
                  <Text className={`text-sm font-bold ${errorGps ? 'text-red-300' : buena ? 'text-green-300' : 'text-amber-300'}`}>
                    {errorGps ?? (posicion ? `GPS ${describirPrecision(precision)}` : 'Buscando señal GPS…')}
                  </Text>
                  {posicion ? (
                    <Text className="text-xs text-white">
                      {posicion.coords.latitude.toFixed(6)}, {posicion.coords.longitude.toFixed(6)} ·{' '}
                      {new Date().toLocaleTimeString('es-UY')}
                    </Text>
                  ) : null}
                </View>
                <Pressable
                  accessibilityLabel={linterna ? 'Apagar linterna' : 'Encender linterna'}
                  onPress={() => setLinterna((v) => !v)}
                  className="h-14 w-14 items-center justify-center rounded-full bg-black/60"
                >
                  <Icono nombre={linterna ? 'flashlight-off' : 'flashlight'} color="#fff" tamano={28} />
                </Pressable>
              </View>
              <View className="items-center gap-2 pb-6">
                {!buena && posicion ? (
                  <Text className="rounded-lg bg-black/70 px-3 py-1 text-sm text-amber-300">
                    Precisión baja: si podés, esperá unos segundos a cielo abierto.
                  </Text>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Tomar fotografía"
                  accessibilityState={{ disabled: !posicion || disparando }}
                  disabled={!posicion || disparando}
                  onPress={disparar}
                  className={`h-20 w-20 items-center justify-center rounded-full border-4 border-white ${
                    posicion ? 'bg-white/30' : 'bg-stone-600/60'
                  }`}
                >
                  {disparando ? <ActivityIndicator color="#fff" size="large" /> : <Icono nombre="camera-iris" color="#fff" tamano={40} />}
                </Pressable>
              </View>
            </SafeAreaView>
          </>
        )}
      </View>
    </Modal>
  );
}
