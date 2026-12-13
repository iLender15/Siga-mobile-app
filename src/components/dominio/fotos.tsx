import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';

import { construirUrl } from '@/lib/api/cliente';
import type { Fotografia } from '@/lib/api/tipos';
import { sesionActual } from '@/lib/auth/sesion';
import { MAX_FOTOS_POR_REGISTRO } from '@/lib/config';
import type { FotoLocal, NuevaFoto } from '@/lib/db/repositorio';
import { procesarCaptura, type Captura, type UbicacionCaptura } from '@/lib/media/evidencia';
import { formatoFechaHora } from '@/lib/util/formato';

import { Boton, Etiqueta, Icono, Secundario } from '../ui';
import { CamaraEvidencia } from './camara-evidencia';

/**
 * Adjuntar evidencia desde la cámara de SIGA o, con controles de antigüedad y EXIF, desde la galería.
 * Las fotos aún no guardadas se pueden descartar; una vez guardado el registro son inmutables (RF-13).
 */
export function CapturaFotos({
  fotos,
  onAgregar,
  onQuitar,
  idUsuario,
  ubicacionActual,
}: {
  fotos: NuevaFoto[];
  onAgregar: (f: NuevaFoto) => void;
  onQuitar: (id: string) => void;
  idUsuario: string;
  ubicacionActual: UbicacionCaptura | null;
}) {
  const [camaraVisible, setCamaraVisible] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const lleno = fotos.length >= MAX_FOTOS_POR_REGISTRO;

  const procesar = async (captura: Captura, ubicacion: UbicacionCaptura) => {
    setProcesando(true);
    try {
      onAgregar(await procesarCaptura(captura, { idUsuario, ubicacion }));
    } catch (e) {
      Alert.alert('No se pudo adjuntar la foto', e instanceof Error ? e.message : String(e));
    } finally {
      setProcesando(false);
    }
  };

  const desdeGaleria = async () => {
    const permiso = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permiso.granted) {
      Alert.alert('Permiso requerido', 'Habilitá el acceso a fotos en Ajustes para adjuntar desde la galería.');
      return;
    }
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      exif: true, // fecha y GPS originales, necesarios para validar la evidencia
      quality: 1,
      allowsMultipleSelection: true,
      selectionLimit: MAX_FOTOS_POR_REGISTRO - fotos.length,
    });
    if (r.canceled) return;
    for (const a of r.assets) {
      if (!ubicacionActual) {
        Alert.alert('Sin ubicación', 'Esperá a obtener la ubicación GPS antes de adjuntar fotos.');
        return;
      }
      await procesar({ uri: a.uri, width: a.width, height: a.height, origen: 'galeria', exif: a.exif }, ubicacionActual);
    }
  };

  return (
    <View className="gap-2">
      <Etiqueta>Fotografías de evidencia ({fotos.length}/{MAX_FOTOS_POR_REGISTRO})</Etiqueta>
      {fotos.length ? (
        <ScrollView horizontal contentContainerClassName="gap-2" showsHorizontalScrollIndicator={false}>
          {fotos.map((f) => (
            <View key={f.id} className="relative">
              <Image source={{ uri: f.ruta }} style={{ width: 112, height: 112, borderRadius: 12 }} contentFit="cover" />
              {f.origen === 'galeria' ? (
                <View className="absolute bottom-1 left-1 rounded bg-black/70 px-1.5">
                  <Text className="text-xs text-white">Galería</Text>
                </View>
              ) : null}
              <Pressable
                accessibilityLabel="Descartar foto"
                onPress={() => onQuitar(f.id)}
                className="absolute right-1 top-1 h-9 w-9 items-center justify-center rounded-full bg-black/70"
              >
                <Icono nombre="close" color="#fff" tamano={20} />
              </Pressable>
            </View>
          ))}
        </ScrollView>
      ) : (
        <Secundario>Agregá al menos una foto: es la evidencia del registro.</Secundario>
      )}
      <View className="flex-row gap-2">
        <Boton
          className="flex-1"
          titulo="Cámara"
          icono="camera"
          cargando={procesando}
          deshabilitado={lleno}
          onPress={() => setCamaraVisible(true)}
        />
        <Boton className="flex-1" titulo="Galería" icono="image-multiple" variante="secundario" deshabilitado={lleno || procesando} onPress={desdeGaleria} />
      </View>
      <CamaraEvidencia
        visible={camaraVisible}
        onCerrar={() => setCamaraVisible(false)}
        onCapturar={async (c, u) => {
          setCamaraVisible(false);
          await procesar(c, u);
        }}
      />
    </View>
  );
}

/** Galería de evidencia: fotos del servidor (con token) y fotos locales aún no sincronizadas. */
export function GaleriaEvidencia({ remotas = [], locales = [] }: { remotas?: Fotografia[]; locales?: FotoLocal[] }) {
  const [ampliada, setAmpliada] = useState<string | null>(null);
  const idsRemotos = new Set(remotas.map((f) => f.idFotografia));
  const soloLocales = locales.filter((f) => !idsRemotos.has(f.id));
  const token = sesionActual()?.accessToken;

  const items = [
    ...remotas.map((f) => ({
      id: f.idFotografia,
      fuente: { uri: construirUrl(f.urlArchivo), headers: token ? { Authorization: `Bearer ${token}` } : undefined },
      pie: `${f.nombreAutor} · ${formatoFechaHora(f.fechaHoraCaptura)}`,
      local: false,
    })),
    ...soloLocales.map((f) => ({
      id: f.id,
      fuente: { uri: f.ruta },
      pie: `${formatoFechaHora(f.fechaCaptura)} · ${f.estado === 'ERROR' ? 'error de envío' : 'pendiente de envío'}`,
      local: true,
    })),
  ];

  if (!items.length) return <Secundario>Sin fotografías.</Secundario>;
  return (
    <View className="gap-2">
      <ScrollView horizontal contentContainerClassName="gap-2" showsHorizontalScrollIndicator={false}>
        {items.map((i) => (
          <Pressable key={i.id} accessibilityLabel={`Foto ${i.pie}`} onPress={() => setAmpliada(ampliada === i.id ? null : i.id)}>
            <Image source={i.fuente} style={{ width: 140, height: 140, borderRadius: 12 }} contentFit="cover" transition={150} />
            <Text numberOfLines={1} className="w-[140px] text-xs text-stone-600">
              {i.local ? '⏳ ' : ''}
              {i.pie}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      {ampliada ? (
        <Pressable onPress={() => setAmpliada(null)}>
          <Image
            source={items.find((i) => i.id === ampliada)!.fuente}
            style={{ width: '100%', aspectRatio: 3 / 4, borderRadius: 12 }}
            contentFit="contain"
          />
        </Pressable>
      ) : null}
    </View>
  );
}
