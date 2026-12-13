import { useQuery } from '@tanstack/react-query';
import { File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Alert, Text, View } from 'react-native';

import { MapaPotreros } from '@/components/dominio/mapa';
import { Aviso, Boton, Cargando, Fila, Insignia, Opciones, Pantalla, Secundario, Subtitulo, Tarjeta, TarjetaPresionable, Vacio } from '@/components/ui';
import { usePotreros } from '@/hooks/datos';
import { mensajeDeError } from '@/lib/api/cliente';
import { reportesApi } from '@/lib/api/endpoints';
import { aCsv } from '@/lib/util/csv';
import { formatoFecha, formatoHoras, formatoMoneda, formatoNumero } from '@/lib/util/formato';
import { useAuth } from '@/stores/auth';
import { useSync } from '@/stores/sync';

type Informe = 'eventos' | 'eficacia' | 'zonas' | 'costos';

/**
 * Informes de gestión (RF-21 a RF-25) en formato de bolsillo. Todos se calculan en el servidor; desde el
 * teléfono se pueden compartir como CSV (WhatsApp, correo, Drive) para abrirlos en una planilla.
 */
export default function Reportes() {
  const cap = useAuth((s) => s.capacidades);
  const enLinea = useSync((s) => s.enLinea);
  const [informe, setInforme] = useState<Informe>('eventos');

  if (!enLinea) {
    return (
      <Pantalla>
        <Vacio icono="wifi-off" titulo="Informes sin conexión" texto="Los informes se calculan en el servidor con los datos de toda la empresa. Conectate para consultarlos." />
      </Pantalla>
    );
  }

  return (
    <Pantalla>
      <Opciones<Informe>
        valor={informe}
        onCambiar={setInforme}
        opciones={[
          { valor: 'eventos', etiqueta: 'Eventos', detalle: '¿Qué pasa y dónde?', icono: 'alert-circle-outline' },
          { valor: 'eficacia', etiqueta: 'Eficacia', detalle: '¿Qué tratamiento funciona?', icono: 'flask-outline' },
          { valor: 'zonas', etiqueta: 'Zonas críticas', detalle: '¿Dónde se repite?', icono: 'map-marker-alert' },
          ...(cap.verCostos ? [{ valor: 'costos' as const, etiqueta: 'Costos', detalle: '¿Cuánto cuesta?', icono: 'cash' as const }] : []),
        ]}
      />
      {informe === 'eventos' ? <InformeEventos /> : null}
      {informe === 'eficacia' ? <InformeEficacia /> : null}
      {informe === 'zonas' ? <InformeZonas /> : null}
      {informe === 'costos' && cap.verCostos ? <InformeCostos /> : null}
    </Pantalla>
  );
}

// ---------------------------------------------------------------------------------------------------

function InformeEventos() {
  const q = useQuery({ queryKey: ['reporte', 'eventos'], queryFn: () => reportesApi.eventos() });
  if (q.isLoading) return <Cargando />;
  if (!q.data) return <ErrorInforme error={q.error} reintentar={() => void q.refetch()} />;
  const max = Math.max(...q.data.totalesPorTipo.map((t) => t.cantidad), 1);
  return (
    <>
      <Tarjeta>
        <Subtitulo>Frecuencia por tipo</Subtitulo>
        {q.data.totalesPorTipo.map((t) => (
          <View key={t.tipoEvento} className="gap-1">
            <View className="flex-row justify-between">
              <Text className="text-base text-tinta">
                {t.tipoEvento} <Text className="text-sm text-stone-500">({t.categoria === 'Biologico' ? 'biológico' : 'climático'})</Text>
              </Text>
              <Text className="text-base font-bold text-tinta">{t.cantidad}</Text>
            </View>
            <View className="h-3 overflow-hidden rounded-full bg-stone-200">
              <View
                className={`h-3 rounded-full ${t.categoria === 'Biologico' ? 'bg-campo-600' : 'bg-info'}`}
                style={{ width: `${(t.cantidad / max) * 100}%` }}
              />
            </View>
          </View>
        ))}
      </Tarjeta>
      <Tarjeta>
        <Subtitulo>Detalle por potrero y campaña</Subtitulo>
        {q.data.detalle.items.map((f, i) => (
          <View key={`${f.potrero}-${f.campana}-${f.tipoEvento}-${i}`} className="gap-0.5 border-b border-stone-200 py-2">
            <Text className="text-base font-bold text-tinta">
              {f.potrero} · {f.tipoEvento}
            </Text>
            <Secundario>
              {f.campana} · {f.cantidad} eventos ({f.cantidadSeveridadAltaOCritica} graves) · último {formatoFecha(f.ultimaOcurrencia)}
            </Secundario>
          </View>
        ))}
      </Tarjeta>
      <BotonCsv
        nombre="eventos"
        filas={q.data.detalle.items}
        columnas={{ potrero: 'Potrero', campana: 'Campaña', tipoEvento: 'Tipo', categoria: 'Categoría', cantidad: 'Cantidad', cantidadSeveridadAltaOCritica: 'Alta/Crítica', ultimaOcurrencia: 'Última' }}
      />
    </>
  );
}

function InformeEficacia() {
  const cap = useAuth((s) => s.capacidades);
  const q = useQuery({ queryKey: ['reporte', 'eficacia'], queryFn: () => reportesApi.eficacia() });
  if (q.isLoading) return <Cargando />;
  if (!q.data) return <ErrorInforme error={q.error} reintentar={() => void q.refetch()} />;
  if (!q.data.items.length) {
    return <Vacio icono="clipboard-text-outline" titulo="Sin evaluaciones todavía" texto="La eficacia se calcula cuando se evalúan los tratamientos aplicados a eventos." />;
  }
  return (
    <>
      {q.data.items.map((f, i) => (
        <Tarjeta key={`${f.tipoEvento}-${f.agente}-${f.tipoTarea}-${i}`}>
          <View className="flex-row items-center justify-between gap-2">
            <Text className="flex-1 text-lg font-bold text-tinta">
              {f.agente || f.tipoEvento} → {f.tipoTarea}
            </Text>
            <Insignia
              texto={`${formatoNumero(f.porcentajeExito, 0)} % éxito`}
              tono={f.porcentajeExito >= 70 ? 'exito' : f.porcentajeExito >= 40 ? 'alerta' : 'peligro'}
            />
          </View>
          {f.insumos ? <Secundario>Insumos: {f.insumos}</Secundario> : null}
          <View className="h-3 flex-row overflow-hidden rounded-full bg-stone-200">
            <View className="bg-campo-600" style={{ flex: f.totalmente }} />
            <View className="bg-amber-500" style={{ flex: f.parcialmente }} />
            <View className="bg-peligro" style={{ flex: f.noSoluciono }} />
          </View>
          <Secundario>
            {f.evaluaciones} evaluaciones: {f.totalmente} total · {f.parcialmente} parcial · {f.noSoluciono} no
          </Secundario>
          <Fila etiqueta="Tiempo medio de resolución" valor={formatoHoras(f.promedioHorasResolucion)} />
          {cap.verCostos && f.costoPromedio != null ? <Fila etiqueta="Costo medio" valor={formatoMoneda(f.costoPromedio)} /> : null}
        </Tarjeta>
      ))}
      <BotonCsv
        nombre="eficacia-tratamientos"
        filas={q.data.items}
        columnas={{
          tipoEvento: 'Tipo de evento',
          agente: 'Agente',
          tipoTarea: 'Tratamiento',
          insumos: 'Insumos',
          evaluaciones: 'Evaluaciones',
          totalmente: 'Totalmente',
          parcialmente: 'Parcialmente',
          noSoluciono: 'No',
          porcentajeExito: '% éxito',
          promedioHorasResolucion: 'Horas promedio',
          ...(cap.verCostos ? { costoPromedio: 'Costo promedio' } : {}),
        }}
      />
    </>
  );
}

function InformeZonas() {
  const [agrupacion, setAgrupacion] = useState<'potrero' | 'celda'>('potrero');
  const potreros = usePotreros();
  const q = useQuery({ queryKey: ['reporte', 'zonas', agrupacion], queryFn: () => reportesApi.zonas(agrupacion) });

  const filasPotrero = q.data?.potreros?.items ?? [];
  const filasCelda = q.data?.celdas?.items ?? [];
  const puntos =
    agrupacion === 'potrero'
      ? filasPotrero.filter((f) => f.latitud != null).map((f) => ({ latitud: f.latitud!, longitud: f.longitud!, n: f.cantidadEventos }))
      : filasCelda.map((f) => ({ latitud: f.latitud, longitud: f.longitud, n: f.cantidadEventos }));
  const max = Math.max(...puntos.map((p) => p.n), 1);

  return (
    <>
      <Opciones
        columnas={2}
        valor={agrupacion}
        onCambiar={setAgrupacion}
        opciones={[
          { valor: 'potrero', etiqueta: 'Por potrero', icono: 'vector-polygon' },
          { valor: 'celda', etiqueta: 'Mapa de calor', detalle: 'Celdas de 100 m', icono: 'blur' },
        ]}
      />
      {q.isLoading ? (
        <Cargando />
      ) : !q.data ? (
        <ErrorInforme error={q.error} reintentar={() => void q.refetch()} />
      ) : (
        <>
          <MapaPotreros
            potreros={potreros.data ?? []}
            calor={puntos.map((p) => ({ latitud: p.latitud, longitud: p.longitud, intensidad: p.n / max }))}
            onPotrero={(id) => router.push(`/potrero/${id}`)}
            alto={320}
          />
          {agrupacion === 'potrero'
            ? filasPotrero.map((f) => (
                <TarjetaPresionable key={f.idPotrero} onPress={() => router.push(`/potrero/${f.idPotrero}`)}>
                  <View className="flex-row items-center justify-between">
                    <Subtitulo>{f.potrero}</Subtitulo>
                    <Text className="text-xl font-extrabold text-peligro">{f.cantidadEventos}</Text>
                  </View>
                  <Secundario>
                    {f.establecimiento} · {f.eventosBiologicos} biológicos · {f.eventosClimaticos} climáticos
                    {f.eventosPorHectarea != null ? ` · ${formatoNumero(f.eventosPorHectarea, 2)}/ha` : ''}
                  </Secundario>
                  {f.tipoMasFrecuente ? <Secundario>Más frecuente: {f.tipoMasFrecuente}</Secundario> : null}
                </TarjetaPresionable>
              ))
            : filasCelda.slice(0, 15).map((f) => (
                <Tarjeta key={`${f.latitud},${f.longitud}`}>
                  <Fila etiqueta={`${f.latitud.toFixed(4)}, ${f.longitud.toFixed(4)}`} valor={`${f.cantidadEventos} eventos`} />
                  <Secundario>
                    {f.potrerosAfectados} potrero(s){f.tipoMasFrecuente ? ` · ${f.tipoMasFrecuente}` : ''}
                  </Secundario>
                </Tarjeta>
              ))}
          {agrupacion === 'potrero' ? (
            <BotonCsv
              nombre="zonas-problematicas"
              filas={filasPotrero}
              columnas={{
                potrero: 'Potrero',
                establecimiento: 'Establecimiento',
                superficieHa: 'Ha',
                cantidadEventos: 'Eventos',
                eventosBiologicos: 'Biológicos',
                eventosClimaticos: 'Climáticos',
                eventosPorHectarea: 'Eventos/ha',
                tipoMasFrecuente: 'Más frecuente',
              }}
            />
          ) : null}
        </>
      )}
    </>
  );
}

function InformeCostos() {
  const q = useQuery({ queryKey: ['reporte', 'costos'], queryFn: () => reportesApi.costos() });
  if (q.isLoading) return <Cargando />;
  if (!q.data) return <ErrorInforme error={q.error} reintentar={() => void q.refetch()} />;
  const total = q.data.items.reduce((s, f) => s + f.costoTotal, 0);
  return (
    <>
      <Tarjeta>
        <View className="flex-row items-end justify-between">
          <Text className="text-base text-stone-600">Total ({q.data.items.length} campañas)</Text>
          <Text className="text-2xl font-extrabold text-campo-800">{formatoMoneda(total)}</Text>
        </View>
      </Tarjeta>
      {q.data.items.map((f) => (
        <TarjetaPresionable key={f.idCampana} onPress={() => router.push(`/campana/${f.idCampana}`)}>
          <View className="flex-row items-center justify-between gap-2">
            <Text className="flex-1 text-lg font-bold text-tinta">
              {f.potrero} · {f.cultivo}
            </Text>
            <Text className="text-lg font-extrabold text-campo-800">{formatoMoneda(f.costoTotal)}</Text>
          </View>
          <Secundario>
            {f.campana} · {f.estadoCampana} · {f.tareasRealizadas} tareas
            {f.superficieHa ? ` · ${formatoMoneda(f.costoTotal / f.superficieHa)}/ha` : ''}
          </Secundario>
        </TarjetaPresionable>
      ))}
      <BotonCsv
        nombre="costos-campanas"
        filas={q.data.items}
        columnas={{
          campana: 'Campaña',
          cultivo: 'Cultivo',
          estadoCampana: 'Estado',
          potrero: 'Potrero',
          establecimiento: 'Establecimiento',
          superficieHa: 'Ha',
          tareasRealizadas: 'Tareas',
          costoInsumos: 'Insumos',
          costoMaquinaria: 'Maquinaria',
          costoManoObraInterna: 'Mano de obra',
          costoContratistas: 'Contratistas',
          costoTotal: 'Total',
        }}
      />
    </>
  );
}

// ---------------------------------------------------------------------------------------------------

function ErrorInforme({ error, reintentar }: { error: unknown; reintentar: () => void }) {
  return (
    <View className="gap-3">
      <Aviso tono="peligro" titulo="No se pudo cargar el informe">
        {mensajeDeError(error)}
      </Aviso>
      <Boton titulo="Reintentar" icono="refresh" variante="secundario" onPress={reintentar} />
    </View>
  );
}

function BotonCsv<T extends object>({ nombre, filas, columnas }: { nombre: string; filas: T[]; columnas: Partial<Record<keyof T, string>> }) {
  const [generando, setGenerando] = useState(false);
  if (!filas.length) return null;
  const compartir = async () => {
    setGenerando(true);
    try {
      const archivo = new File(Paths.cache, `siga-${nombre}-${new Date().toISOString().slice(0, 10)}.csv`);
      archivo.create({ overwrite: true });
      archivo.write('\uFEFF' + aCsv(filas, columnas)); // BOM: Excel reconoce UTF-8 (tildes, ñ)
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert('No disponible', 'Este dispositivo no permite compartir archivos.');
        return;
      }
      await Sharing.shareAsync(archivo.uri, { mimeType: 'text/csv', dialogTitle: 'Compartir informe', UTI: 'public.comma-separated-values-text' });
    } catch (e) {
      Alert.alert('No se pudo exportar', mensajeDeError(e));
    } finally {
      setGenerando(false);
    }
  };
  return <Boton titulo="Compartir como CSV" icono="file-delimited-outline" variante="secundario" cargando={generando} onPress={() => void compartir()} />;
}

