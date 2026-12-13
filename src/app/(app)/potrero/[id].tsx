import { router, Stack, useLocalSearchParams } from 'expo-router';
import { RefreshControl, Text, View } from 'react-native';

import { MapaPotreros } from '@/components/dominio/mapa';
import { TarjetaEvento } from '@/components/dominio/tarjetas';
import { Aviso, Boton, Cargando, Fila, Insignia, Pantalla, Secundario, Subtitulo, Tarjeta, TarjetaPresionable, Vacio } from '@/components/ui';
import { useEventos, useHistorialCampanas, usePotrero } from '@/hooks/datos';
import { mensajeDeError } from '@/lib/api/cliente';
import type { EstadoCampana } from '@/lib/api/tipos';
import { formatoFecha, formatoMoneda, formatoNumero } from '@/lib/util/formato';
import { useAuth } from '@/stores/auth';
import { useSync } from '@/stores/sync';

const TONO_CAMPANA: Record<EstadoCampana, 'exito' | 'info' | 'neutro' | 'peligro'> = {
  'En Curso': 'exito',
  Planificada: 'info',
  Finalizada: 'neutro',
  Cancelada: 'peligro',
};

/** Ficha del potrero: límites, situación actual, eventos recientes e historial de campañas (RF-07, RF-10). */
export default function DetallePotrero() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const cap = useAuth((s) => s.capacidades);
  const enLinea = useSync((s) => s.enLinea);
  const potrero = usePotrero(id);
  const eventos = useEventos();
  const historial = useHistorialCampanas(id);

  if (potrero.isLoading) return <Cargando />;
  const p = potrero.data;
  if (!p) {
    return (
      <Pantalla>
        <Vacio icono="map-marker-off" titulo="Potrero no encontrado" texto="No está en los datos descargados. Sincronizá e intentá de nuevo." />
      </Pantalla>
    );
  }

  const eventosPotrero = (eventos.data ?? []).filter((e) => e.idPotrero === id);

  return (
    <Pantalla refreshControl={<RefreshControl refreshing={historial.isRefetching} onRefresh={() => void historial.refetch()} />}>
      <Stack.Screen options={{ title: p.nombreCodigo }} />
      {p.poligonoLimites ? (
        <MapaPotreros
          potreros={[p]}
          eventos={eventosPotrero}
          seleccionado={p.idPotrero}
          onEvento={(idEvento) => router.push(`/evento/${idEvento}`)}
          alto={260}
        />
      ) : (
        <Aviso tono="alerta">El potrero no tiene límites georreferenciados.</Aviso>
      )}

      <Tarjeta>
        <Subtitulo>{p.nombreCodigo}</Subtitulo>
        <Fila etiqueta="Establecimiento" valor={p.nombreEstablecimiento} />
        <Fila etiqueta="Superficie" valor={`${formatoNumero(p.superficieHa, 1)} ha`} />
        {p.superficieCalculadaHa != null ? <Fila etiqueta="Superficie del polígono" valor={`${formatoNumero(p.superficieCalculadaHa, 1)} ha`} /> : null}
        <Fila etiqueta="Situación" valor={p.situacion} />
        <Fila etiqueta="Campañas registradas" valor={String(p.cantidadCampanas)} />
      </Tarjeta>

      {p.campanaEnCurso ? (
        <TarjetaPresionable onPress={() => router.push(`/campana/${p.campanaEnCurso!.idCampana}`)}>
          <Insignia texto={p.campanaEnCurso.estadoCampana} tono={TONO_CAMPANA[p.campanaEnCurso.estadoCampana]} />
          <Subtitulo>{p.campanaEnCurso.cultivo}</Subtitulo>
          <Secundario>
            {p.campanaEnCurso.nombreCampana} · desde {formatoFecha(p.campanaEnCurso.fechaInicioPreparacion)}
          </Secundario>
          <Text className="text-base font-semibold text-campo-800">Ver línea de tiempo y costos ›</Text>
        </TarjetaPresionable>
      ) : null}

      {cap.registrarEventos && p.campanaEnCurso ? (
        <Boton
          titulo="Registrar evento aquí"
          icono="alert-plus"
          onPress={() => router.push({ pathname: '/evento/nuevo', params: { idPotrero: p.idPotrero } })}
        />
      ) : null}

      <View className="gap-3">
        <Subtitulo>Eventos recientes</Subtitulo>
        {eventosPotrero.length ? (
          eventosPotrero.slice(0, 10).map((e) => <TarjetaEvento key={e.idEvento} evento={e} />)
        ) : (
          <Secundario>Sin eventos en los últimos 30 días.</Secundario>
        )}
      </View>

      <View className="gap-3">
        <Subtitulo>Historial de campañas</Subtitulo>
        {!enLinea ? (
          <Secundario>El historial completo se consulta con conexión.</Secundario>
        ) : historial.isLoading ? (
          <Cargando texto="Cargando historial…" />
        ) : historial.error ? (
          <Aviso tono="alerta">{mensajeDeError(historial.error)}</Aviso>
        ) : (
          (historial.data ?? []).map((c) => (
            <TarjetaPresionable key={c.idCampana} onPress={() => router.push(`/campana/${c.idCampana}`)}>
              <View className="flex-row flex-wrap items-center gap-2">
                <Insignia texto={c.estadoCampana} tono={TONO_CAMPANA[c.estadoCampana]} />
                <Secundario>
                  {formatoFecha(c.fechaInicioPreparacion)} – {c.fechaFinCierre ? formatoFecha(c.fechaFinCierre) : 'abierta'}
                </Secundario>
              </View>
              <Subtitulo>
                {c.nombreCultivo} · {c.nombreCampana}
              </Subtitulo>
              <Secundario>
                {c.cantidadEventos} eventos · {c.tareasRealizadas}/{c.cantidadTareas} tareas realizadas
                {cap.verCostos ? ` · ${formatoMoneda(c.costoAcumulado)}` : ''}
              </Secundario>
            </TarjetaPresionable>
          ))
        )}
      </View>
    </Pantalla>
  );
}
