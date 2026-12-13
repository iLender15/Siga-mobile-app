import { router } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, Text, View } from 'react-native';

import { TarjetaTarea } from '@/components/dominio/tarjetas';
import { Aviso, Boton, Icono, Pantalla, Secundario, Subtitulo, Tarjeta, TarjetaPresionable, type NombreIcono } from '@/components/ui';
import { useEventos, usePotreros, useTareas } from '@/hooks/datos';
import { NOMBRE_ROL } from '@/lib/auth/permisos';
import { fechaSolo, formatoRelativo } from '@/lib/util/formato';
import { useAuth } from '@/stores/auth';
import { useSync } from '@/stores/sync';

function Accion({ icono, titulo, detalle, onPress }: { icono: NombreIcono; titulo: string; detalle: string; onPress: () => void }) {
  return (
    <TarjetaPresionable className="w-[48.5%] min-h-28" onPress={onPress}>
      <Icono nombre={icono} tamano={34} color="#2f7414" />
      <Text className="text-lg font-bold text-tinta">{titulo}</Text>
      <Secundario>{detalle}</Secundario>
    </TarjetaPresionable>
  );
}

function Indicador({ valor, etiqueta, tono = 'text-tinta' }: { valor: number; etiqueta: string; tono?: string }) {
  return (
    <View className="flex-1 items-center rounded-xl bg-stone-100 py-3">
      <Text className={`text-3xl font-extrabold ${tono}`}>{valor}</Text>
      <Text className="text-center text-sm text-stone-700">{etiqueta}</Text>
    </View>
  );
}

export default function Inicio() {
  const { sesion, capacidades: cap } = useAuth();
  const { sincronizando, sincronizar, ultimaSync, enLinea, cola } = useSync();
  const tareas = useTareas();
  const eventos = useEventos();
  const potreros = usePotreros();

  const hoy = fechaSolo();
  const mias = (tareas.data ?? []).filter((t) => t.idUsuarioEjecutor === sesion?.idUsuario && t.estadoTarea === 'Pendiente');
  const paraHoy = mias.filter((t) => t.fechaProgramada <= hoy);
  const [semana] = useState(() => Date.now() - 7 * 86_400_000);
  const eventosSemana = (eventos.data ?? []).filter((e) => Date.parse(e.fechaHoraOcurrencia) >= semana);
  const sinDatos = !potreros.isLoading && (potreros.data?.length ?? 0) === 0 && cap.verEstructura;

  return (
    <Pantalla refreshControl={<RefreshControl refreshing={sincronizando} onRefresh={() => void sincronizar()} />}>
      <View className="gap-1">
        <Text className="text-2xl font-extrabold text-tinta">Hola, {sesion?.nombre.split(' ')[0]}</Text>
        <Secundario>
          {sesion ? NOMBRE_ROL[sesion.rol] : ''} · {ultimaSync ? `datos de ${formatoRelativo(ultimaSync)}` : 'sin sincronizar aún'}
        </Secundario>
      </View>

      {sinDatos ? (
        <Aviso tono="alerta" titulo="Sin establecimientos asignados">
          Todavía no hay datos descargados. Si acabás de ingresar, sincronizá con conexión. Si persiste, pedí al
          administrador que te asigne como responsable de un establecimiento.
        </Aviso>
      ) : null}

      <Tarjeta>
        <View className="flex-row gap-2">
          <Indicador valor={paraHoy.length} etiqueta="Tareas para hoy" tono={paraHoy.length ? 'text-alerta' : 'text-tinta'} />
          {cap.registrarEventos ? <Indicador valor={eventosSemana.length} etiqueta="Eventos (7 días)" /> : null}
          <Indicador valor={cola.pendientes} etiqueta="Por enviar" tono={cola.errores ? 'text-peligro' : 'text-tinta'} />
        </View>
        <Boton
          titulo={enLinea ? 'Sincronizar ahora' : 'Sin conexión'}
          icono="sync"
          variante="secundario"
          cargando={sincronizando}
          deshabilitado={!enLinea}
          onPress={() => void sincronizar()}
        />
      </Tarjeta>

      <View className="flex-row flex-wrap justify-between gap-y-3">
        {cap.registrarEventos ? (
          <Accion icono="bug-outline" titulo="Nuevo evento" detalle="Maleza, plaga, clima…" onPress={() => router.push('/evento/nuevo')} />
        ) : null}
        {cap.ejecutarTareas ? (
          <Accion icono="clipboard-check-outline" titulo="Mis tareas" detalle={`${mias.length} pendientes`} onPress={() => router.push('/tareas')} />
        ) : null}
        {cap.verEstructura ? (
          <Accion icono="qrcode-scan" titulo="Escanear" detalle="QR de potrero o insumo" onPress={() => router.push('/escaner')} />
        ) : null}
        {cap.usarDiagnosticoIA ? (
          <Accion icono="robot-outline" titulo="Asistente IA" detalle="Diagnóstico por foto" onPress={() => router.push('/asistente')} />
        ) : null}
        {cap.crearTareas && cap.ejecutarTareas ? (
          <Accion icono="tractor-variant" titulo="Labor realizada" detalle="Registrar trabajo no asignado" onPress={() => router.push({ pathname: '/tarea/nueva', params: { espontanea: '1' } })} />
        ) : null}
        {cap.verReportes ? (
          <Accion icono="chart-box-outline" titulo="Informes" detalle="Costos, eficacia, zonas" onPress={() => router.push('/reportes')} />
        ) : null}
      </View>

      {paraHoy.length ? (
        <View className="gap-3">
          <Subtitulo>Para hoy</Subtitulo>
          {paraHoy.slice(0, 3).map((t) => (
            <TarjetaTarea key={t.idTarea} tarea={t} />
          ))}
        </View>
      ) : null}
    </Pantalla>
  );
}
