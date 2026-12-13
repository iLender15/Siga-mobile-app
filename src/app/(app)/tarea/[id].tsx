import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, RefreshControl, Text, View } from 'react-native';

import { InsigniaSync, tonoResolucion, tonoTarea } from '@/components/dominio/estado';
import { GaleriaEvidencia } from '@/components/dominio/fotos';
import { Aviso, Boton, Cargando, Fila, Insignia, Opciones, Pantalla, Secundario, Subtitulo, Tarjeta, TarjetaPresionable, Texto, Vacio } from '@/components/ui';
import { useAsignarTarea, useFotosLocales, useTareaDetalle, useTareas, useUsuariosAsignables } from '@/hooks/datos';
import { mensajeDeError } from '@/lib/api/cliente';
import { NOMBRE_ROL } from '@/lib/auth/permisos';
import { formatoFecha, formatoFechaHora, formatoHoras, formatoMoneda, formatoNumero } from '@/lib/util/formato';
import { useAuth } from '@/stores/auth';
import { useSync } from '@/stores/sync';

export default function DetalleTarea() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { capacidades: cap, sesion } = useAuth();
  const enLinea = useSync((s) => s.enLinea);
  const { data, isLoading, error, refetch, isRefetching } = useTareaDetalle(id);
  const fotosLocales = useFotosLocales({ idTarea: id });
  const locales = useTareas();
  const [asignando, setAsignando] = useState(false);
  const usuarios = useUsuariosAsignables(asignando);
  const asignar = useAsignarTarea(id);

  if (isLoading) return <Cargando />;
  const tarea = data?.remoto?.tarea ?? data?.local ?? null;
  if (!tarea) {
    return (
      <Pantalla>
        <Vacio icono="alert-circle-outline" titulo="Tarea no disponible" texto={error ? mensajeDeError(error) : undefined} />
      </Pantalla>
    );
  }

  const sync = locales.data?.find((t) => t.idTarea === id)?.sync ?? 'SINCRONIZADO';
  const esMia = tarea.idUsuarioEjecutor === sesion?.idUsuario;
  const puedeEjecutar = tarea.estadoTarea === 'Pendiente' && cap.ejecutarTareas && (esMia || cap.asignarTareas);
  const verCostos = cap.verCostos || esMia;
  const detalle = data?.remoto;

  return (
    <Pantalla refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />}>
      <Stack.Screen options={{ title: tarea.tipoTarea }} />
      <View className="flex-row flex-wrap gap-2">
        <Insignia texto={tarea.estadoTarea} tono={tonoTarea(tarea.estadoTarea)} />
        {tarea.esContratista ? <Insignia texto="Contratista" tono="info" /> : null}
        <InsigniaSync estado={sync} />
      </View>
      {!detalle ? <Aviso tono="info">Copia local: insumos, maquinaria y fotos del servidor se ven con conexión.</Aviso> : null}

      <Tarjeta>
        <Subtitulo>{tarea.tipoTarea}</Subtitulo>
        {tarea.descripcion ? <Texto>{tarea.descripcion}</Texto> : null}
        <Fila etiqueta="Potrero" valor={`${tarea.nombrePotrero} · ${tarea.nombreEstablecimiento}`} />
        <Fila etiqueta="Campaña" valor={tarea.nombreCampana} />
        <Fila etiqueta="Programada" valor={formatoFecha(tarea.fechaProgramada)} />
        <Fila etiqueta="Ejecutor" valor={tarea.nombreUsuarioEjecutor ?? 'Sin asignar'} />
        <Fila etiqueta="Creada por" valor={tarea.nombreUsuarioCreador} />
        {tarea.fechaHoraRealizacion ? <Fila etiqueta="Realizada" valor={formatoFechaHora(tarea.fechaHoraRealizacion)} /> : null}
      </Tarjeta>

      {puedeEjecutar ? (
        <Boton titulo="Registrar ejecución" icono="check-circle-outline" onPress={() => router.push(`/tarea/ejecutar/${id}`)} />
      ) : null}

      {cap.asignarTareas && tarea.estadoTarea === 'Pendiente' && sync === 'SINCRONIZADO' ? (
        <Tarjeta>
          <Subtitulo>Asignación</Subtitulo>
          {!asignando ? (
            <Boton
              titulo={tarea.idUsuarioEjecutor ? 'Reasignar' : 'Asignar ejecutor'}
              icono="account-switch"
              variante="secundario"
              deshabilitado={!enLinea}
              onPress={() => setAsignando(true)}
            />
          ) : usuarios.isLoading ? (
            <Cargando texto="Cargando personal…" />
          ) : (
            <Opciones
              columnas={1}
              valor={tarea.idUsuarioEjecutor}
              onCambiar={async (idUsuario) => {
                try {
                  await asignar.mutateAsync({ idUsuarioEjecutor: idUsuario });
                  setAsignando(false);
                } catch (e) {
                  Alert.alert('No se pudo asignar', mensajeDeError(e));
                }
              }}
              opciones={(usuarios.data ?? []).map((u) => ({
                valor: u.idUsuario,
                etiqueta: u.nombreCompleto,
                detalle: NOMBRE_ROL[u.rol],
                icono: u.rol === 'Contratista' ? 'truck' : 'account-hard-hat',
              }))}
            />
          )}
          {!enLinea ? <Secundario>La asignación requiere conexión.</Secundario> : null}
        </Tarjeta>
      ) : null}

      {tarea.estadoTarea === 'Realizada' && verCostos ? (
        <Tarjeta>
          <Subtitulo>Costos {sync !== 'SINCRONIZADO' ? '(estimados)' : ''}</Subtitulo>
          <Fila etiqueta="Insumos" valor={formatoMoneda(tarea.costoInsumos)} />
          <Fila etiqueta="Maquinaria" valor={formatoMoneda(tarea.costoMaquinaria)} />
          <Fila etiqueta={tarea.esContratista ? 'Servicio contratista' : 'Mano de obra'} valor={formatoMoneda(tarea.costoManoObraServicio)} />
          <View className="flex-row justify-between pt-1">
            <Text className="text-lg font-bold text-tinta">Total</Text>
            <Text className="text-lg font-extrabold text-campo-800">{formatoMoneda(tarea.costoTotalCalculado)}</Text>
          </View>
        </Tarjeta>
      ) : null}

      {detalle?.insumos.length ? (
        <Tarjeta>
          <Subtitulo>Insumos aplicados</Subtitulo>
          {detalle.insumos.map((i) => (
            <Fila
              key={i.idTareaInsumo}
              etiqueta={i.insumo}
              valor={`${formatoNumero(i.cantidadUtilizada, 2)} ${i.unidadMedida} · ${formatoNumero(i.dosisPorHa, 2)}/ha`}
            />
          ))}
        </Tarjeta>
      ) : null}

      {detalle?.maquinarias.length ? (
        <Tarjeta>
          <Subtitulo>Maquinaria</Subtitulo>
          {detalle.maquinarias.map((m) => (
            <Fila
              key={m.idTareaMaquinaria}
              etiqueta={m.maquinaria}
              valor={`${formatoNumero(m.horasHectareasTrabajadas)} ${m.unidadCobro === 'Hora' ? 'h' : 'ha'}`}
            />
          ))}
        </Tarjeta>
      ) : null}

      {detalle?.eventosOrigen.length ? (
        <Tarjeta>
          <Subtitulo>Responde a</Subtitulo>
          {detalle.eventosOrigen.map((e) => (
            <TarjetaPresionable key={e.idEventoTarea} onPress={() => router.push(`/evento/${e.idEvento}`)}>
              <View className="flex-row flex-wrap gap-2">
                <Insignia texto={e.estadoResolucion} tono={tonoResolucion(e.estadoResolucion)} />
                {e.solucionoProblema ? <Insignia texto={`Solucionó: ${e.solucionoProblema}`} tono="info" /> : null}
              </View>
              <Text className="text-lg font-bold text-tinta">
                {e.tipoEvento}
                {e.subtipoAgente ? ` · ${e.subtipoAgente}` : ''}
              </Text>
              <Secundario>Detectado {formatoFechaHora(e.fechaHoraOcurrencia)}</Secundario>
              {e.tiempoTranscurridoHoras != null ? (
                <Secundario>
                  Comprobado {formatoFechaHora(e.fechaHoraComprobacion)} por {e.nombreEvaluador} · {formatoHoras(e.tiempoTranscurridoHoras)} desde la ejecución
                </Secundario>
              ) : null}
              {e.observacionesResultado ? <Texto>{e.observacionesResultado}</Texto> : null}
              {cap.evaluarTareas && tarea.estadoTarea === 'Realizada' && !e.solucionoProblema ? (
                <Boton
                  titulo="Evaluar resultado"
                  icono="clipboard-check-multiple"
                  variante="secundario"
                  deshabilitado={!enLinea}
                  onPress={() => router.push({ pathname: '/tarea/evaluar/[id]', params: { id, idEvento: e.idEvento } })}
                />
              ) : null}
            </TarjetaPresionable>
          ))}
        </Tarjeta>
      ) : null}

      <Tarjeta>
        <Subtitulo>Fotografías</Subtitulo>
        <GaleriaEvidencia remotas={detalle?.fotografias} locales={fotosLocales.data} />
      </Tarjeta>
    </Pantalla>
  );
}
