import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Controller, useFieldArray, useWatch, type Control, type FieldErrors } from 'react-hook-form';
import { Pressable, Text, View } from 'react-native';

import type { Insumo, Maquinaria } from '@/lib/api/tipos';
import { dosisPorHa, estimarCostos } from '@/lib/dominio/costos';
import { aRequestEjecucion, type ValoresEjecucion } from '@/lib/dominio/formularios';
import { normalizar } from '@/lib/ia/asistente';
import { formatoMoneda, formatoNumero, parsearNumero } from '@/lib/util/formato';
import { usePuente } from '@/stores/puente';

import { Boton, BotonIcono, Campo, Etiqueta, Fila, Icono, MensajeError, Opciones, Secundario, SelectorFechaHora, Subtitulo, Tarjeta } from '../ui';

type Form = { ejecucion: ValoresEjecucion };

/**
 * Carga de la ejecución de una tarea (RF-16, HU-06): horarios, insumos con dosis, maquinaria y costo de
 * mano de obra o servicio, con el costo total estimado en vivo.
 */
export function SeccionEjecucion<T extends Form>({
  control: controlGenerico,
  errores,
  insumos,
  maquinarias,
  superficieHa,
  mostrarCostos,
  esContratista,
}: {
  control: Control<T>;
  errores?: FieldErrors<Form>['ejecucion'];
  insumos: Insumo[];
  maquinarias: Maquinaria[];
  superficieHa: number | null;
  mostrarCostos: boolean;
  esContratista: boolean;
}) {
  const control = controlGenerico as unknown as Control<Form>;
  const listaInsumos = useFieldArray({ control, name: 'ejecucion.insumos' });
  const listaMaquinas = useFieldArray({ control, name: 'ejecucion.maquinarias' });
  const valores = useWatch({ control, name: 'ejecucion' });

  // Insumo identificado por QR desde el escáner.
  useFocusEffect(
    useCallback(() => {
      const id = usePuente.getState().consumir('insumoEscaneado');
      if (id && insumos.some((i) => i.id === id)) listaInsumos.append({ idInsumo: id, cantidad: '', costoUnitario: '' });
    }, [insumos, listaInsumos]),
  );

  let costo = null;
  try {
    const req = aRequestEjecucion({
      ...valores,
      insumos: valores.insumos.filter((i) => parsearNumero(i.cantidad) != null),
      maquinarias: valores.maquinarias.filter((m) => parsearNumero(m.cantidad) != null),
    });
    costo = estimarCostos(req, insumos, maquinarias);
  } catch {
    costo = null;
  }

  return (
    <>
      <Tarjeta>
        <Subtitulo>Horario</Subtitulo>
        <Controller
          control={control}
          name="ejecucion.inicio"
          render={({ field }) => (
            <SelectorFechaHora
              etiqueta="Empezó (opcional)"
              vacio="sin-dato"
              valor={field.value}
              onCambiar={field.onChange}
              error={errores?.inicio?.message}
            />
          )}
        />
        <Controller
          control={control}
          name="ejecucion.fin"
          render={({ field }) => <SelectorFechaHora etiqueta="Terminó" requerido valor={field.value} onCambiar={field.onChange} />}
        />
      </Tarjeta>

      <Tarjeta>
        <View className="flex-row items-center justify-between">
          <Subtitulo>Insumos aplicados</Subtitulo>
          <BotonIcono icono="qrcode-scan" etiqueta="Escanear insumo" onPress={() => router.push({ pathname: '/escaner', params: { modo: 'insumo' } })} />
        </View>
        {listaInsumos.fields.map((campo, i) => {
          const elegido = insumos.find((x) => x.id === valores.insumos[i]?.idInsumo);
          const cantidad = parsearNumero(valores.insumos[i]?.cantidad ?? '');
          const dosis = cantidad != null ? dosisPorHa(cantidad, superficieHa) : null;
          return (
            <View key={campo.id} className="gap-2 rounded-xl border border-stone-300 p-3">
              <View className="flex-row items-center justify-between">
                <Etiqueta>Insumo {i + 1}</Etiqueta>
                <BotonIcono icono="trash-can-outline" etiqueta="Quitar insumo" color="#b91c1c" onPress={() => listaInsumos.remove(i)} />
              </View>
              <Controller
                control={control}
                name={`ejecucion.insumos.${i}.idInsumo`}
                render={({ field }) => (
                  <SelectorCatalogo
                    items={insumos.map((x) => ({ id: x.id, nombre: x.nombre, detalle: `${x.tipo} · ${x.unidadMedida}` }))}
                    valor={field.value}
                    onCambiar={field.onChange}
                    error={errores?.insumos?.[i]?.idInsumo?.message}
                  />
                )}
              />
              <Controller
                control={control}
                name={`ejecucion.insumos.${i}.cantidad`}
                render={({ field }) => (
                  <Campo
                    etiqueta={`Cantidad total${elegido ? ` (${elegido.unidadMedida})` : ''}`}
                    requerido
                    keyboardType="decimal-pad"
                    value={field.value}
                    onChangeText={field.onChange}
                    error={errores?.insumos?.[i]?.cantidad?.message}
                    ayuda={dosis != null ? `≈ ${formatoNumero(dosis, 3)} ${elegido?.unidadMedida ?? ''}/ha` : undefined}
                  />
                )}
              />
              {mostrarCostos ? (
                <Controller
                  control={control}
                  name={`ejecucion.insumos.${i}.costoUnitario`}
                  render={({ field }) => (
                    <Campo
                      etiqueta="Costo unitario (US$)"
                      keyboardType="decimal-pad"
                      placeholder={elegido?.precioReferencia != null ? `Lista: ${formatoNumero(elegido.precioReferencia, 2)}` : 'Opcional'}
                      value={field.value}
                      onChangeText={field.onChange}
                      error={errores?.insumos?.[i]?.costoUnitario?.message}
                    />
                  )}
                />
              ) : null}
            </View>
          );
        })}
        <Boton titulo="Agregar insumo" icono="flask-plus" variante="secundario" onPress={() => listaInsumos.append({ idInsumo: '', cantidad: '', costoUnitario: '' })} />
      </Tarjeta>

      <Tarjeta>
        <Subtitulo>Maquinaria</Subtitulo>
        {listaMaquinas.fields.map((campo, i) => {
          const elegida = maquinarias.find((x) => x.id === valores.maquinarias[i]?.idMaquinaria);
          return (
            <View key={campo.id} className="gap-2 rounded-xl border border-stone-300 p-3">
              <View className="flex-row items-center justify-between">
                <Etiqueta>Máquina {i + 1}</Etiqueta>
                <BotonIcono icono="trash-can-outline" etiqueta="Quitar máquina" color="#b91c1c" onPress={() => listaMaquinas.remove(i)} />
              </View>
              <Controller
                control={control}
                name={`ejecucion.maquinarias.${i}.idMaquinaria`}
                render={({ field }) => (
                  <SelectorCatalogo
                    items={maquinarias.map((x) => ({ id: x.id, nombre: x.nombre, detalle: `${x.tipo} · por ${x.unidadCobro.toLowerCase()}` }))}
                    valor={field.value}
                    onCambiar={field.onChange}
                    error={errores?.maquinarias?.[i]?.idMaquinaria?.message}
                  />
                )}
              />
              <Controller
                control={control}
                name={`ejecucion.maquinarias.${i}.cantidad`}
                render={({ field }) => (
                  <Campo
                    etiqueta={elegida?.unidadCobro === 'Hectarea' ? 'Hectáreas trabajadas' : 'Horas trabajadas'}
                    requerido
                    keyboardType="decimal-pad"
                    value={field.value}
                    onChangeText={field.onChange}
                    error={errores?.maquinarias?.[i]?.cantidad?.message}
                  />
                )}
              />
              {mostrarCostos ? (
                <Controller
                  control={control}
                  name={`ejecucion.maquinarias.${i}.costo`}
                  render={({ field }) => (
                    <Campo
                      etiqueta="Costo total de la máquina (US$)"
                      keyboardType="decimal-pad"
                      placeholder={elegida?.costoReferencia != null ? `Tarifa: ${formatoNumero(elegida.costoReferencia, 2)} por ${elegida.unidadCobro === 'Hora' ? 'h' : 'ha'}` : 'Opcional'}
                      value={field.value}
                      onChangeText={field.onChange}
                    />
                  )}
                />
              ) : null}
            </View>
          );
        })}
        <Boton titulo="Agregar máquina" icono="tractor" variante="secundario" onPress={() => listaMaquinas.append({ idMaquinaria: '', cantidad: '', costo: '' })} />
      </Tarjeta>

      {mostrarCostos ? (
        <Tarjeta>
          <Controller
            control={control}
            name="ejecucion.costoManoObra"
            render={({ field }) => (
              <Campo
                etiqueta={esContratista ? 'Tarifa del servicio (US$)' : 'Costo de mano de obra (US$)'}
                keyboardType="decimal-pad"
                value={field.value}
                onChangeText={field.onChange}
                error={errores?.costoManoObra?.message}
              />
            )}
          />
          {costo ? (
            <View className="gap-1">
              <Fila etiqueta="Insumos" valor={formatoMoneda(costo.insumos)} />
              <Fila etiqueta="Maquinaria" valor={formatoMoneda(costo.maquinaria)} />
              <Fila etiqueta={esContratista ? 'Servicio' : 'Mano de obra'} valor={formatoMoneda(costo.manoObra)} />
              <View className="flex-row justify-between pt-1">
                <Text className="text-lg font-bold text-tinta">Total estimado</Text>
                <Text className="text-xl font-extrabold text-campo-800">{formatoMoneda(costo.total)}</Text>
              </View>
              <Secundario>El servidor recalcula el costo oficial al sincronizar.</Secundario>
            </View>
          ) : null}
        </Tarjeta>
      ) : null}
    </>
  );
}

/** Lista con búsqueda para catálogos largos (insumos, maquinaria). */
function SelectorCatalogo({
  items,
  valor,
  onCambiar,
  error,
}: {
  items: { id: string; nombre: string; detalle: string }[];
  valor: string;
  onCambiar: (id: string) => void;
  error?: string;
}) {
  const [busqueda, setBusqueda] = useState('');
  const elegido = items.find((i) => i.id === valor);
  if (elegido) {
    return (
      <Pressable onPress={() => onCambiar('')} className="min-h-14 flex-row items-center gap-2 rounded-xl border-2 border-campo-700 bg-campo-50 px-3">
        <Icono nombre="check-circle" color="#2f7414" />
        <View className="flex-1">
          <Text className="text-base font-bold text-tinta">{elegido.nombre}</Text>
          <Text className="text-xs text-stone-600">{elegido.detalle}</Text>
        </View>
        <Text className="text-sm font-semibold text-campo-800">Cambiar</Text>
      </Pressable>
    );
  }
  const q = normalizar(busqueda);
  const filtrados = items.filter((i) => !q || normalizar(`${i.nombre} ${i.detalle}`).includes(q)).slice(0, 8);
  return (
    <View className="gap-2">
      <Campo etiqueta="Buscar" placeholder="Nombre o tipo" value={busqueda} onChangeText={setBusqueda} autoCorrect={false} />
      <Opciones columnas={1} valor={valor} onCambiar={onCambiar} opciones={filtrados.map((i) => ({ valor: i.id, etiqueta: i.nombre, detalle: i.detalle }))} />
      <MensajeError mensaje={error} />
    </View>
  );
}
