import { useMutation } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, Text, View } from 'react-native';

import { Aviso, Boton, Cargando, Fila, Icono, Insignia, Opciones, Pantalla, Secundario, Subtitulo, Tarjeta, Texto, Vacio, type NombreIcono } from '@/components/ui';
import { useCostosCampana, useLineaTiempo } from '@/hooks/datos';
import { mensajeDeError } from '@/lib/api/cliente';
import type { CostoConcepto, ItemLineaTiempo } from '@/lib/api/tipos';
import { resumirCampana } from '@/lib/ia/asistente';
import { formatoFecha, formatoFechaHora, formatoMoneda, formatoNumero } from '@/lib/util/formato';
import { useAuth } from '@/stores/auth';
import { useSync } from '@/stores/sync';

type Vista = 'linea' | 'costos';

const ICONO_ITEM = (t: string): { icono: NombreIcono; color: string } => {
  const n = t.toLowerCase();
  if (n.includes('evento')) return { icono: 'alert-circle', color: '#b45309' };
  if (n.includes('evalu')) return { icono: 'clipboard-check', color: '#1d4ed8' };
  if (n.includes('tarea')) return { icono: 'tractor', color: '#235a0e' };
  return { icono: 'calendar', color: '#57534e' };
};

/** Línea de tiempo (RF-21), costos (RF-23) y resumen con IA de una campaña. Requiere conexión. */
export default function DetalleCampana() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const cap = useAuth((s) => s.capacidades);
  const enLinea = useSync((s) => s.enLinea);
  const [vista, setVista] = useState<Vista>('linea');
  const linea = useLineaTiempo(id);
  const costos = useCostosCampana(id, cap.verCostos);
  const resumen = useMutation({
    mutationFn: () =>
      resumirCampana({ campana: linea.data!.campana, lineaTiempo: linea.data!.items.items, costos: costos.data ?? null }),
  });

  if (linea.isLoading) return <Cargando />;
  if (!linea.data) {
    return (
      <Pantalla>
        <Vacio
          icono={enLinea ? 'alert-circle-outline' : 'wifi-off'}
          titulo="Campaña no disponible"
          texto={linea.error ? mensajeDeError(linea.error) : 'El detalle de campañas se consulta con conexión.'}
        />
      </Pantalla>
    );
  }
  const c = linea.data.campana;

  return (
    <Pantalla
      refreshControl={
        <RefreshControl
          refreshing={linea.isRefetching}
          onRefresh={() => {
            void linea.refetch();
            if (cap.verCostos) void costos.refetch();
          }}
        />
      }
    >
      <Stack.Screen options={{ title: c.nombreCampana }} />
      <Tarjeta>
        <Insignia texto={c.estadoCampana} tono={c.estadoCampana === 'En Curso' ? 'exito' : 'neutro'} />
        <Subtitulo>
          {c.nombreCultivo} · {c.nombrePotrero}
        </Subtitulo>
        <Fila etiqueta="Establecimiento" valor={c.nombreEstablecimiento} />
        <Fila etiqueta="Período" valor={`${formatoFecha(c.fechaInicioPreparacion)} – ${c.fechaFinCierre ? formatoFecha(c.fechaFinCierre) : 'abierta'}`} />
        <Fila etiqueta="Eventos" valor={String(c.cantidadEventos)} />
        <Fila etiqueta="Tareas realizadas" valor={`${c.tareasRealizadas} de ${c.cantidadTareas}`} />
        {cap.verCostos ? <Fila etiqueta="Costo acumulado" valor={formatoMoneda(c.costoAcumulado)} /> : null}
      </Tarjeta>

      {cap.verReportes ? (
        <Tarjeta>
          <View className="flex-row items-center gap-2">
            <Icono nombre="robot-outline" color="#1d4ed8" />
            <Subtitulo>Resumen con IA</Subtitulo>
          </View>
          {resumen.data ? (
            <View className="gap-3">
              <Texto>{resumen.data.resumen}</Texto>
              <Lista titulo="Problemas principales" items={resumen.data.problemasPrincipales} />
              <Lista titulo="Intervenciones eficaces" items={resumen.data.intervencionesEficaces} />
              <Lista titulo="Alertas" items={resumen.data.alertas} tono="alerta" />
              <Lista titulo="Próximos pasos sugeridos" items={resumen.data.proximosPasos} />
              <Secundario>Generado por IA a partir de los registros. Verificá antes de decidir.</Secundario>
            </View>
          ) : (
            <>
              <Secundario>Análisis de eventos, tratamientos y costos de la campaña en lenguaje claro.</Secundario>
              {resumen.error ? <Aviso tono="alerta">{mensajeDeError(resumen.error)}</Aviso> : null}
              <Boton
                titulo={resumen.isPending ? 'Analizando…' : 'Generar resumen'}
                icono="text-box-search-outline"
                variante="secundario"
                cargando={resumen.isPending}
                deshabilitado={!enLinea}
                onPress={() => resumen.mutate()}
              />
            </>
          )}
        </Tarjeta>
      ) : null}

      {cap.verCostos ? (
        <Opciones<Vista>
          valor={vista}
          onCambiar={setVista}
          opciones={[
            { valor: 'linea', etiqueta: 'Línea de tiempo', icono: 'timeline-clock-outline' },
            { valor: 'costos', etiqueta: 'Costos', icono: 'cash' },
          ]}
        />
      ) : null}

      {vista === 'linea' ? (
        <View className="gap-0">
          {linea.data.items.items.length ? (
            linea.data.items.items.map((item, i, todos) => <ItemLinea key={`${item.tipo}-${item.id}`} item={item} ultimo={i === todos.length - 1} verCosto={cap.verCostos} />)
          ) : (
            <Vacio icono="timeline-outline" titulo="Sin actividad registrada" />
          )}
          {linea.data.items.totalItems > linea.data.items.items.length ? (
            <Secundario>
              Mostrando {linea.data.items.items.length} de {linea.data.items.totalItems}. El detalle completo está en el sistema web.
            </Secundario>
          ) : null}
        </View>
      ) : costos.isLoading ? (
        <Cargando />
      ) : costos.data ? (
        <>
          <Tarjeta>
            <View className="flex-row items-end justify-between">
              <Text className="text-base text-stone-600">Total</Text>
              <Text className="text-3xl font-extrabold text-campo-800">{formatoMoneda(costos.data.costoTotal)}</Text>
            </View>
            {costos.data.costoPorHectarea != null ? (
              <Fila etiqueta={`Por hectárea (${formatoNumero(costos.data.superficieHa)} ha)`} valor={formatoMoneda(costos.data.costoPorHectarea)} />
            ) : null}
            <Barras
              items={[
                { concepto: 'Insumos', costo: costos.data.costoInsumos },
                { concepto: 'Maquinaria', costo: costos.data.costoMaquinaria },
                { concepto: 'Mano de obra interna', costo: costos.data.costoManoObraInterna },
                { concepto: 'Contratistas', costo: costos.data.costoContratistas },
              ]}
            />
          </Tarjeta>
          <DesgloseCostos titulo="Por tipo de tarea" items={costos.data.porTipoTarea} />
          <DesgloseCostos titulo="Por insumo" items={costos.data.porInsumo} />
          <DesgloseCostos titulo="Por maquinaria" items={costos.data.porMaquinaria} />
        </>
      ) : (
        <Aviso tono="alerta">{mensajeDeError(costos.error)}</Aviso>
      )}

      <Boton titulo="Ver potrero" icono="map-marker-radius" variante="fantasma" onPress={() => router.push(`/potrero/${c.idPotrero}`)} />
    </Pantalla>
  );
}

function ItemLinea({ item, ultimo, verCosto }: { item: ItemLineaTiempo; ultimo: boolean; verCosto: boolean }) {
  const { icono, color } = ICONO_ITEM(item.tipo);
  const tipo = item.tipo.toLowerCase();
  const destino: Href | null = tipo.includes('evento') ? `/evento/${item.id}` : tipo.includes('tarea') ? `/tarea/${item.id}` : null;
  return (
    <View className="flex-row gap-3">
      <View className="items-center">
        <View className="h-10 w-10 items-center justify-center rounded-full border-2 bg-white" style={{ borderColor: color }}>
          <Icono nombre={icono} color={color} tamano={20} />
        </View>
        {!ultimo ? <View className="w-0.5 flex-1 bg-stone-300" /> : null}
      </View>
      <Text
        className="flex-1 pb-5"
        onPress={destino ? () => router.push(destino) : undefined}
        accessibilityRole={destino ? 'link' : undefined}
      >
        <Text className="text-sm text-stone-600">{formatoFechaHora(item.fecha)}{'\n'}</Text>
        <Text className="text-base font-bold text-tinta">{item.titulo}{'\n'}</Text>
        {item.detalle ? <Text className="text-base text-stone-800">{item.detalle}{'\n'}</Text> : null}
        <Text className="text-sm text-stone-600">
          {[item.estado, item.nombreUsuario, verCosto && item.costo ? formatoMoneda(item.costo) : null].filter(Boolean).join(' · ')}
        </Text>
      </Text>
    </View>
  );
}

function Lista({ titulo, items, tono }: { titulo: string; items: string[]; tono?: 'alerta' }) {
  if (!items.length) return null;
  return (
    <View className="gap-1">
      <Text className={`text-base font-bold ${tono === 'alerta' ? 'text-amber-900' : 'text-tinta'}`}>{titulo}</Text>
      {items.map((t) => (
        <Text key={t} className="text-base text-stone-800">
          • {t}
        </Text>
      ))}
    </View>
  );
}

/** Barras horizontales simples: legibles al sol y sin dependencias de gráficos. */
function Barras({ items }: { items: { concepto: string; costo: number }[] }) {
  const max = Math.max(...items.map((i) => i.costo), 1);
  return (
    <View className="gap-2">
      {items.map((i) => (
        <View key={i.concepto} className="gap-1">
          <View className="flex-row justify-between">
            <Text className="text-sm text-stone-700">{i.concepto}</Text>
            <Text className="text-sm font-bold text-tinta">{formatoMoneda(i.costo)}</Text>
          </View>
          <View className="h-3 overflow-hidden rounded-full bg-stone-200">
            <View className="h-3 rounded-full bg-campo-600" style={{ width: `${(i.costo / max) * 100}%` }} />
          </View>
        </View>
      ))}
    </View>
  );
}

function DesgloseCostos({ titulo, items }: { titulo: string; items: CostoConcepto[] }) {
  if (!items.length) return null;
  return (
    <Tarjeta>
      <Subtitulo>{titulo}</Subtitulo>
      <Barras items={items.slice(0, 8).map((i) => ({ concepto: `${i.concepto} (${i.cantidadTareas})`, costo: i.costo }))} />
    </Tarjeta>
  );
}
