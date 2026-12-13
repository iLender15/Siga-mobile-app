import { useQuery, useQueryClient } from '@tanstack/react-query';
import { File } from 'expo-file-system';
import { router } from 'expo-router';
import { Alert, RefreshControl, Text, View } from 'react-native';

import { InsigniaSync } from '@/components/dominio/estado';
import { Aviso, Boton, Fila, Icono, Pantalla, Secundario, Subtitulo, Tarjeta, TarjetaPresionable, type NombreIcono } from '@/components/ui';
import { claves } from '@/hooks/datos';
import { descartarRegistro, listarFotosPorEstado, listarOutbox, reintentarErrores, type ItemOutbox, type TipoOutbox } from '@/lib/db/repositorio';
import { formatoFechaHora, formatoRelativo } from '@/lib/util/formato';
import { useAuth } from '@/stores/auth';
import { useSync } from '@/stores/sync';

const ICONO: Record<TipoOutbox, NombreIcono> = { Evento: 'alert-circle-outline', Tarea: 'clipboard-text-outline', Ejecucion: 'check-circle-outline' };
const NOMBRE: Record<TipoOutbox, string> = { Evento: 'Evento', Tarea: 'Tarea', Ejecucion: 'Ejecución' };

/**
 * Centro de sincronización (RF-19, RF-20, HU-04a): qué falta enviar, qué falló y por qué. Los registros
 * con error no se pierden: quedan en el teléfono hasta reintentar o hasta que el administrador lo revise.
 */
export default function Sincronizacion() {
  const idUsuario = useAuth((s) => s.sesion?.idUsuario ?? '');
  const { enLinea, sincronizando, cola, ultimaSync, ultimoResultado, ultimoError, sincronizar, refrescarCola } = useSync();
  const qc = useQueryClient();

  const datos = useQuery({
    queryKey: ['local', 'cola-detalle', idUsuario],
    queryFn: async () => {
      const [items, fotos] = await Promise.all([
        listarOutbox(idUsuario),
        listarFotosPorEstado(idUsuario, ['PENDIENTE_SYNC', 'ERROR']),
      ]);
      return {
        pendientes: items.filter((i) => i.estado !== 'SINCRONIZADO'),
        enviados: items.filter((i) => i.estado === 'SINCRONIZADO').reverse().slice(0, 20),
        fotos,
      };
    },
    enabled: !!idUsuario,
  });

  const sincronizarYRefrescar = async () => {
    await sincronizar();
    await qc.invalidateQueries({ queryKey: claves.local });
  };

  const reintentar = async () => {
    await reintentarErrores(idUsuario);
    await refrescarCola();
    await sincronizarYRefrescar();
  };

  const descartar = (item: ItemOutbox) =>
    Alert.alert(
      'Descartar registro',
      `Se borra del teléfono «${item.resumen ?? item.tipo}» junto con sus fotos. Nunca llegará al servidor y no se puede recuperar.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Descartar',
          style: 'destructive',
          onPress: async () => {
            const rutas = await descartarRegistro(item.id, idUsuario);
            for (const ruta of rutas) {
              const archivo = new File(ruta);
              if (archivo.exists) archivo.delete();
            }
            await refrescarCola();
            await qc.invalidateQueries({ queryKey: claves.local });
          },
        },
      ],
    );

  const conError = datos.data?.pendientes.filter((i) => i.estado === 'ERROR') ?? [];
  const fotosError = datos.data?.fotos.filter((f) => f.estado === 'ERROR') ?? [];

  return (
    <Pantalla refreshControl={<RefreshControl refreshing={datos.isRefetching} onRefresh={() => void datos.refetch()} />}>
      <Tarjeta>
        <View className="flex-row items-center gap-3">
          <Icono nombre={enLinea ? 'cloud-check-outline' : 'cloud-off-outline'} tamano={36} color={enLinea ? '#2f7414' : '#b45309'} />
          <View className="flex-1">
            <Text className="text-lg font-bold text-tinta">{enLinea ? 'Con conexión' : 'Sin conexión'}</Text>
            <Secundario>{ultimaSync ? `Última sincronización ${formatoRelativo(ultimaSync)}` : 'Todavía no se sincronizó en este teléfono'}</Secundario>
          </View>
        </View>
        <Fila etiqueta="Registros pendientes" valor={String(cola.pendientes)} />
        <Fila etiqueta="Fotos por subir" valor={String(cola.fotosPendientes)} />
        <Fila etiqueta="Con error" valor={String(cola.errores)} />
        <Boton
          titulo={sincronizando ? 'Sincronizando…' : 'Sincronizar ahora'}
          icono="sync"
          cargando={sincronizando}
          deshabilitado={!enLinea}
          onPress={() => void sincronizarYRefrescar()}
        />
        {conError.length || fotosError.length ? (
          <Boton titulo="Reintentar los que fallaron" icono="restore" variante="secundario" deshabilitado={!enLinea || sincronizando} onPress={() => void reintentar()} />
        ) : null}
      </Tarjeta>

      {ultimoError ? <Aviso tono="peligro" titulo="La última sincronización falló">{ultimoError}</Aviso> : null}
      {ultimoResultado && !ultimoError ? (
        <Aviso tono={ultimoResultado.errores ? 'alerta' : ultimoResultado.interrumpido ? 'info' : 'exito'}>
          {ultimoResultado.mensaje ??
            `${ultimoResultado.sincronizados} enviados${ultimoResultado.duplicados ? ` (${ultimoResultado.duplicados} ya estaban en el servidor)` : ''}${ultimoResultado.errores ? ` · ${ultimoResultado.errores} con error` : ''}.`}
        </Aviso>
      ) : null}
      {conError.length ? (
        <Aviso tono="alerta" titulo="Registros rechazados por el servidor">
          Siguen guardados en el teléfono. Revisá el motivo; si el dato de referencia cambió (campaña cerrada, insumo dado de baja), avisá al administrador.
        </Aviso>
      ) : null}

      {datos.data?.pendientes.length ? (
        <View className="gap-3">
          <Subtitulo>En el teléfono</Subtitulo>
          {datos.data.pendientes.map((i) => (
            <ItemCola key={`${i.tipo}-${i.id}`} item={i} onDescartar={() => descartar(i)} />
          ))}
        </View>
      ) : (
        <Aviso tono="exito">No hay registros pendientes: todo está en el servidor.</Aviso>
      )}

      {datos.data?.fotos.length ? (
        <Tarjeta>
          <Subtitulo>Fotografías</Subtitulo>
          {datos.data.fotos.map((f) => (
            <View key={f.id} className="flex-row items-center gap-3 border-b border-stone-200 py-2">
              <Icono nombre={f.archivoSubido ? 'image-check-outline' : 'image-outline'} />
              <View className="flex-1">
                <Text className="text-base text-tinta">{formatoFechaHora(f.fechaCaptura)}</Text>
                <Secundario>{f.archivoSubido ? 'Archivo subido, falta confirmar' : 'Archivo por subir'}{f.ultimoError ? ` · ${f.ultimoError}` : ''}</Secundario>
              </View>
              <InsigniaSync estado={f.estado} />
            </View>
          ))}
        </Tarjeta>
      ) : null}

      {datos.data?.enviados.length ? (
        <View className="gap-3">
          <Subtitulo>Enviados recientemente</Subtitulo>
          {datos.data.enviados.map((i) => (
            <ItemCola key={`${i.tipo}-${i.id}`} item={i} />
          ))}
        </View>
      ) : null}
    </Pantalla>
  );
}

function ItemCola({ item, onDescartar }: { item: ItemOutbox; onDescartar?: () => void }) {
  const ir = () => router.push(item.tipo === 'Evento' ? `/evento/${item.id}` : `/tarea/${item.id}`);
  return (
    <TarjetaPresionable onPress={ir}>
      <View className="flex-row items-center gap-3">
        <Icono nombre={ICONO[item.tipo]} />
        <View className="flex-1">
          <Text className="text-base font-bold text-tinta">{item.resumen ?? NOMBRE[item.tipo]}</Text>
          <Secundario>
            {NOMBRE[item.tipo]} · {formatoFechaHora(item.sincronizadoEn ?? item.creadoEn)}
            {item.intentos ? ` · ${item.intentos} intento(s)` : ''}
          </Secundario>
        </View>
        <InsigniaSync estado={item.estado} />
      </View>
      {item.ultimoError ? <Text className="text-sm font-semibold text-peligro">{item.ultimoError}</Text> : null}
      {onDescartar ? <Boton titulo="Descartar" icono="trash-can-outline" variante="peligro" onPress={onDescartar} /> : null}
    </TarjetaPresionable>
  );
}
