import { router, Stack, useLocalSearchParams } from 'expo-router';
import { RefreshControl, Text, View } from 'react-native';

import { Dato, InsigniaSync, tonoResolucion, tonoSeveridad, tonoTarea } from '@/components/dominio/estado';
import { GaleriaEvidencia } from '@/components/dominio/fotos';
import { MapaPotreros } from '@/components/dominio/mapa';
import { Aviso, Boton, Cargando, Fila, Insignia, Pantalla, Secundario, Subtitulo, Tarjeta, TarjetaPresionable, Texto, Vacio } from '@/components/ui';
import { useEventoDetalle, useFotosLocales, usePotrero } from '@/hooks/datos';
import { mensajeDeError } from '@/lib/api/cliente';
import { formatoFechaHora, formatoHoras } from '@/lib/util/formato';
import { useAuth } from '@/stores/auth';

export default function DetalleEvento() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const cap = useAuth((s) => s.capacidades);
  const { data, isLoading, error, refetch, isRefetching } = useEventoDetalle(id);
  const fotosLocales = useFotosLocales({ idEvento: id });
  const evento = data?.remoto?.evento ?? data?.local ?? null;
  const potrero = usePotrero(evento?.idPotrero ?? '');

  if (isLoading) return <Cargando />;
  if (!evento) {
    return (
      <Pantalla>
        <Vacio icono="alert-circle-outline" titulo="Evento no disponible" texto={error ? mensajeDeError(error) : undefined} />
      </Pantalla>
    );
  }

  const tareas = data?.remoto?.tareas ?? [];
  const sync = fotosLocales.data?.some((f) => f.estado === 'ERROR') ? 'ERROR' : data?.remoto ? 'SINCRONIZADO' : 'PENDIENTE_SYNC';

  return (
    <Pantalla refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />}>
      <Stack.Screen options={{ title: evento.tipoEvento }} />
      <View className="flex-row flex-wrap gap-2">
        <Insignia texto={evento.severidad} tono={tonoSeveridad(evento.severidad)} />
        <Insignia texto={evento.estadoResolucion} tono={tonoResolucion(evento.estadoResolucion)} />
        <Insignia texto={evento.categoriaEvento === 'Biologico' ? 'Biológico' : 'Climático'} tono="info" />
        <InsigniaSync estado={sync} />
      </View>
      {!data?.remoto ? (
        <Aviso tono="info">Mostrando la copia guardada en el teléfono. Las tareas de respuesta se ven con conexión.</Aviso>
      ) : null}

      <Tarjeta>
        <Subtitulo>
          {evento.tipoEvento}
          {evento.subtipoAgente ? ` · ${evento.subtipoAgente}` : ''}
        </Subtitulo>
        {evento.descripcion ? <Texto>{evento.descripcion}</Texto> : null}
        <Fila etiqueta="Potrero" valor={evento.nombrePotrero} />
        <Fila etiqueta="Establecimiento" valor={evento.nombreEstablecimiento} />
        <Fila etiqueta="Campaña" valor={evento.nombreCampana} />
        <Fila etiqueta="Ocurrió" valor={formatoFechaHora(evento.fechaHoraOcurrencia)} />
        <Fila etiqueta="Registró" valor={evento.nombreUsuarioRegistro} />
        {evento.ubicacion ? (
          <Fila etiqueta="Coordenadas" valor={`${evento.ubicacion.latitud.toFixed(5)}, ${evento.ubicacion.longitud.toFixed(5)}`} />
        ) : null}
      </Tarjeta>

      {evento.ubicacion && potrero.data ? (
        <MapaPotreros alto={200} potreros={[potrero.data]} eventos={[evento]} />
      ) : null}

      <Tarjeta>
        <Subtitulo>Evidencia fotográfica</Subtitulo>
        <GaleriaEvidencia remotas={data?.remoto?.fotografias} locales={fotosLocales.data} />
        <Secundario>Las fotografías de evidencia no se pueden eliminar (RN-06).</Secundario>
      </Tarjeta>

      <Tarjeta>
        <View className="flex-row items-center justify-between">
          <Subtitulo>Tareas de respuesta</Subtitulo>
          <Text className="text-base text-stone-600">{tareas.length}</Text>
        </View>
        {tareas.length === 0 ? <Secundario>Todavía no se crearon tareas para este evento.</Secundario> : null}
        {tareas.map((t) => (
          <TarjetaPresionable key={t.idTarea} onPress={() => router.push(`/tarea/${t.idTarea}`)}>
            <View className="flex-row flex-wrap gap-2">
              <Insignia texto={t.estadoTarea} tono={tonoTarea(t.estadoTarea)} />
              {t.solucionoProblema ? (
                <Insignia
                  texto={`Solucionó: ${t.solucionoProblema}`}
                  tono={t.solucionoProblema === 'Totalmente' ? 'exito' : t.solucionoProblema === 'Parcialmente' ? 'alerta' : 'peligro'}
                />
              ) : null}
            </View>
            <Text className="text-lg font-bold text-tinta">{t.tipoTarea}</Text>
            <Dato icono="account-hard-hat" texto={t.nombreEjecutor ?? 'Sin asignar'} />
            {t.tiempoTranscurridoHoras != null ? (
              <Dato icono="timer-outline" texto={`Resuelto en ${formatoHoras(t.tiempoTranscurridoHoras)}`} />
            ) : null}
            {cap.evaluarTareas && t.estadoTarea === 'Realizada' && !t.solucionoProblema ? (
              <Boton
                titulo="Evaluar resultado"
                icono="clipboard-check-multiple"
                variante="secundario"
                onPress={() => router.push({ pathname: '/tarea/evaluar/[id]', params: { id: t.idTarea, idEvento: evento.idEvento } })}
              />
            ) : null}
          </TarjetaPresionable>
        ))}
        {cap.crearTareas && cap.asignarTareas ? (
          <Boton
            titulo="Crear tarea de respuesta"
            icono="plus"
            onPress={() => router.push({ pathname: '/tarea/nueva', params: { idEvento: evento.idEvento, idCampana: evento.idCampana } })}
          />
        ) : null}
      </Tarjeta>
      {data?.remoto?.versionesAnteriores.length ? (
        <Secundario>Este evento sustituye {data.remoto.versionesAnteriores.length} versión(es) anterior(es) conservadas en el historial.</Secundario>
      ) : null}
    </Pantalla>
  );
}
