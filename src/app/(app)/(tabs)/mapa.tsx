import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { MapaPotreros } from '@/components/dominio/mapa';
import { Boton, Cargando, Icono, Insignia, Pantalla, Secundario, Subtitulo, Vacio } from '@/components/ui';
import { useCatalogos, useEventos, usePotreros } from '@/hooks/datos';
import { useUbicacion } from '@/hooks/plataforma';
import { detectarPotrero } from '@/lib/geo/geometria';
import { describirPrecision } from '@/lib/geo/ubicacion';
import { formatoNumero } from '@/lib/util/formato';
import { useAuth } from '@/stores/auth';

export default function Mapa() {
  const cap = useAuth((s) => s.capacidades);
  const potreros = usePotreros();
  const eventos = useEventos();
  const { data: catalogos } = useCatalogos();
  const { lectura, estado, actualizar } = useUbicacion();
  const [establecimiento, setEstablecimiento] = useState<string | null>(null);
  const [seleccionado, setSeleccionado] = useState<string | null>(null);

  const visibles = useMemo(
    () => (potreros.data ?? []).filter((p) => !establecimiento || p.idEstablecimiento === establecimiento),
    [potreros.data, establecimiento],
  );
  const aqui = lectura ? detectarPotrero(lectura, visibles) : null;
  const actual = visibles.find((p) => p.idPotrero === seleccionado) ?? null;

  if (potreros.isLoading) return <Cargando />;
  if (!visibles.length && !establecimiento) {
    return (
      <Pantalla>
        <Vacio icono="map-marker-off" titulo="No hay potreros descargados" texto="Sincronizá con conexión para obtener el mapa." />
      </Pantalla>
    );
  }

  return (
    <View className="flex-1 bg-stone-100">
      {(catalogos?.establecimientos.length ?? 0) > 1 ? (
        <ScrollView horizontal className="max-h-16 grow-0" contentContainerClassName="gap-2 p-3">
          {[{ idEstablecimiento: null as string | null, nombre: 'Todos' }, ...(catalogos?.establecimientos ?? [])].map((e) => (
            <Text
              key={e.idEstablecimiento ?? 'todos'}
              onPress={() => setEstablecimiento(e.idEstablecimiento)}
              className={`rounded-full border-2 px-4 py-2 text-base font-bold ${
                establecimiento === e.idEstablecimiento ? 'border-campo-700 bg-campo-700 text-white' : 'border-stone-300 bg-white text-tinta'
              }`}
            >
              {e.nombre}
            </Text>
          ))}
        </ScrollView>
      ) : null}

      <View className="flex-1 px-3 pb-3">
        <MapaPotreros
          potreros={visibles}
          eventos={eventos.data}
          ubicacion={lectura}
          seleccionado={seleccionado}
          onPotrero={setSeleccionado}
          onEvento={(id) => router.push(`/evento/${id}`)}
        />
      </View>

      <View className="gap-2 border-t border-stone-300 bg-white p-4">
        {actual ? (
          <>
            <View className="flex-row items-center justify-between">
              <Subtitulo>{actual.nombreCodigo}</Subtitulo>
              <Insignia texto={actual.campanaEnCurso ? actual.campanaEnCurso.cultivo : 'En descanso'} tono={actual.campanaEnCurso ? 'exito' : 'neutro'} />
            </View>
            <Secundario>
              {actual.nombreEstablecimiento} · {formatoNumero(actual.superficieHa)} ha · {actual.situacion}
            </Secundario>
            <View className="flex-row gap-2">
              <Boton className="flex-1" titulo="Ficha" icono="information-outline" variante="secundario" onPress={() => router.push(`/potrero/${actual.idPotrero}`)} />
              {cap.registrarEventos && actual.campanaEnCurso ? (
                <Boton
                  className="flex-1"
                  titulo="Evento aquí"
                  icono="plus"
                  onPress={() => router.push({ pathname: '/evento/nuevo', params: { idPotrero: actual.idPotrero } })}
                />
              ) : null}
            </View>
          </>
        ) : (
          <View className="flex-row items-center gap-3">
            <Icono nombre="crosshairs-gps" color="#2f7414" tamano={28} />
            <View className="flex-1">
              <Text className="text-base font-bold text-tinta">
                {estado.tipo === 'buscando'
                  ? 'Buscando tu ubicación…'
                  : aqui
                    ? `${aqui.dentro ? 'Estás en' : 'Cerca de'} ${aqui.potrero.nombreCodigo}`
                    : estado.tipo === 'error'
                      ? estado.mensaje
                      : 'Fuera de los potreros registrados'}
              </Text>
              {lectura ? <Secundario>GPS {describirPrecision(lectura.precisionM)} · tocá un potrero para ver su ficha</Secundario> : null}
            </View>
            <Boton titulo="" icono="refresh" variante="fantasma" onPress={() => void actualizar()} accessibilityLabel="Actualizar ubicación" />
          </View>
        )}
      </View>
    </View>
  );
}
