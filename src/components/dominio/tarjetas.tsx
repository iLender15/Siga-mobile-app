import { router } from 'expo-router';
import { View } from 'react-native';

import type { ConSync } from '@/hooks/datos';
import type { Evento, Tarea } from '@/lib/api/tipos';
import { fechaSolo, formatoFecha, formatoFechaHora, formatoMoneda } from '@/lib/util/formato';

import { Insignia, Subtitulo, TarjetaPresionable } from '../ui';
import { Dato, InsigniaSync, tonoResolucion, tonoSeveridad, tonoTarea } from './estado';

export function TarjetaEvento({ evento }: { evento: ConSync<Evento> }) {
  return (
    <TarjetaPresionable onPress={() => router.push(`/evento/${evento.idEvento}`)}>
      <View className="flex-row flex-wrap gap-2">
        <Insignia texto={evento.severidad} tono={tonoSeveridad(evento.severidad)} />
        <Insignia texto={evento.estadoResolucion} tono={tonoResolucion(evento.estadoResolucion)} />
        <InsigniaSync estado={evento.sync} />
      </View>
      <Subtitulo>
        {evento.tipoEvento}
        {evento.subtipoAgente ? ` · ${evento.subtipoAgente}` : ''}
      </Subtitulo>
      <Dato icono="map-marker" texto={`${evento.nombrePotrero} · ${evento.nombreEstablecimiento}`} />
      <Dato icono="clock-outline" texto={formatoFechaHora(evento.fechaHoraOcurrencia)} />
      <Dato icono="account" texto={evento.nombreUsuarioRegistro} />
    </TarjetaPresionable>
  );
}

export function TarjetaTarea({ tarea, mostrarCosto = false }: { tarea: ConSync<Tarea> | Tarea; mostrarCosto?: boolean }) {
  const atrasada = tarea.estadoTarea === 'Pendiente' && tarea.fechaProgramada < fechaSolo();
  return (
    <TarjetaPresionable onPress={() => router.push(`/tarea/${tarea.idTarea}`)}>
      <View className="flex-row flex-wrap gap-2">
        <Insignia texto={tarea.estadoTarea} tono={tonoTarea(tarea.estadoTarea)} />
        {atrasada ? <Insignia texto="Atrasada" tono="peligro" icono="calendar-alert" /> : null}
        {tarea.cantidadEventosOrigen > 0 ? <Insignia texto="Responde a evento" tono="info" /> : null}
        {'sync' in tarea ? <InsigniaSync estado={tarea.sync} /> : null}
      </View>
      <Subtitulo>{tarea.tipoTarea}</Subtitulo>
      <Dato icono="map-marker" texto={`${tarea.nombrePotrero} · ${tarea.nombreEstablecimiento}`} />
      <Dato
        icono="calendar"
        texto={
          tarea.fechaHoraRealizacion
            ? `Realizada ${formatoFechaHora(tarea.fechaHoraRealizacion)}`
            : `Programada ${formatoFecha(tarea.fechaProgramada)}`
        }
      />
      {tarea.nombreUsuarioEjecutor ? <Dato icono="account-hard-hat" texto={tarea.nombreUsuarioEjecutor} /> : null}
      {mostrarCosto && tarea.costoTotalCalculado > 0 ? (
        <Dato icono="cash" texto={formatoMoneda(tarea.costoTotalCalculado)} />
      ) : null}
    </TarjetaPresionable>
  );
}
