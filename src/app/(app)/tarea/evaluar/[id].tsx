import { zodResolver } from '@hookform/resolvers/zod';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { KeyboardAvoidingView, Platform } from 'react-native';
import { z } from 'zod';

import { tonoResolucion } from '@/components/dominio/estado';
import { Aviso, Boton, Campo, Cargando, Fila, Insignia, Opciones, Pantalla, SelectorFechaHora, Subtitulo, Tarjeta, Vacio } from '@/components/ui';
import { useEvaluarTarea, useTareaDetalle } from '@/hooks/datos';
import { mensajeDeError } from '@/lib/api/cliente';
import { RESULTADOS_EVALUACION, type EvaluacionResponse, type ResultadoEvaluacion } from '@/lib/api/tipos';
import { formatoFechaHora, formatoHoras, isoConZona } from '@/lib/util/formato';
import { useSync } from '@/stores/sync';

const esquema = z.object({
  solucionoProblema: z.enum(['Totalmente', 'Parcialmente', 'No'], { error: 'Indicá el resultado.' }),
  comprobado: z.number().nullable(),
  observaciones: z.string().max(2000),
});
type Datos = z.infer<typeof esquema>;

const ETIQUETA: Record<ResultadoEvaluacion, { texto: string; icono: 'check-all' | 'check' | 'close' }> = {
  Totalmente: { texto: 'Sí, totalmente', icono: 'check-all' },
  Parcialmente: { texto: 'Parcialmente', icono: 'check' },
  No: { texto: 'No lo solucionó', icono: 'close' },
};

/** Evaluación de eficacia de un tratamiento sobre un evento (RF-17, HU-07). Requiere conexión. */
export default function EvaluarTarea() {
  const { id, idEvento } = useLocalSearchParams<{ id: string; idEvento: string }>();
  const enLinea = useSync((s) => s.enLinea);
  const detalle = useTareaDetalle(id);
  const evaluar = useEvaluarTarea(id);
  const [resultado, setResultado] = useState<EvaluacionResponse | null>(null);
  const [errorGuardado, setErrorGuardado] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<Datos>({
    resolver: zodResolver(esquema),
    defaultValues: { comprobado: null, observaciones: '' },
  });

  if (detalle.isLoading) return <Cargando />;
  const tarea = detalle.data?.remoto?.tarea;
  const origen = detalle.data?.remoto?.eventosOrigen.find((e) => e.idEvento === idEvento);
  if (!tarea || !origen) {
    return (
      <Pantalla>
        <Vacio icono="wifi-off" titulo="Evaluación no disponible" texto="Se necesita conexión para cargar la tarea y el evento vinculados." />
      </Pantalla>
    );
  }

  if (resultado) {
    return (
      <Pantalla>
        <Aviso tono="exito" titulo="Evaluación registrada">
          El evento quedó como «{resultado.estadoResolucionEvento}».
        </Aviso>
        <Tarjeta>
          <Fila etiqueta="Resultado" valor={ETIQUETA[resultado.solucionoProblema].texto} />
          <Fila etiqueta="Desde la ejecución" valor={formatoHoras(resultado.tiempoTranscurridoHoras)} />
          <Fila etiqueta="Desde la detección" valor={formatoHoras(resultado.horasDesdeDeteccion)} />
        </Tarjeta>
        <Boton titulo="Listo" icono="check" onPress={() => router.back()} />
      </Pantalla>
    );
  }

  const guardar = () =>
    handleSubmit(async (d) => {
    setErrorGuardado(null);
    try {
      const r = await evaluar.mutateAsync({
        idEvento,
        solucionoProblema: d.solucionoProblema,
        fechaHoraComprobacion: isoConZona(new Date(d.comprobado ?? Date.now())),
        observaciones: d.observaciones.trim() || null,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setResultado(r);
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      evaluar.reset();
      setErrorGuardado(mensajeDeError(e));
    }
  })();

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
      <Pantalla>
        <Tarjeta>
          <Subtitulo>
            {origen.tipoEvento}
            {origen.subtipoAgente ? ` · ${origen.subtipoAgente}` : ''}
          </Subtitulo>
          <Insignia texto={origen.estadoResolucion} tono={tonoResolucion(origen.estadoResolucion)} />
          <Fila etiqueta="Detectado" valor={formatoFechaHora(origen.fechaHoraOcurrencia)} />
          <Fila etiqueta="Tratamiento" valor={tarea.tipoTarea} />
          <Fila etiqueta="Ejecutado" valor={formatoFechaHora(tarea.fechaHoraRealizacion)} />
        </Tarjeta>

        <Tarjeta>
          <Controller
            control={control}
            name="solucionoProblema"
            render={({ field }) => (
              <Opciones<ResultadoEvaluacion>
                etiqueta="¿El tratamiento solucionó el problema?"
                requerido
                columnas={1}
                valor={field.value}
                onCambiar={field.onChange}
                error={errors.solucionoProblema?.message}
                opciones={RESULTADOS_EVALUACION.map((r) => ({ valor: r, etiqueta: ETIQUETA[r].texto, icono: ETIQUETA[r].icono }))}
              />
            )}
          />
          <Controller
            control={control}
            name="comprobado"
            render={({ field }) => <SelectorFechaHora etiqueta="¿Cuándo lo comprobaste?" valor={field.value} onCambiar={field.onChange} />}
          />
          <Controller
            control={control}
            name="observaciones"
            render={({ field }) => (
              <Campo
                etiqueta="Observaciones"
                placeholder="Rebrote, control parcial, condiciones del clima…"
                multiline
                className="min-h-24 py-3"
                textAlignVertical="top"
                value={field.value}
                onChangeText={field.onChange}
                error={errors.observaciones?.message}
              />
            )}
          />
        </Tarjeta>

        {errorGuardado ? <Aviso tono="peligro" titulo="No se pudo registrar">{errorGuardado}</Aviso> : null}
        {!enLinea ? <Aviso tono="alerta">La evaluación necesita conexión: la API calcula los tiempos de resolución.</Aviso> : null}
        <Boton titulo="Registrar evaluación" icono="clipboard-check" deshabilitado={!enLinea} cargando={evaluar.isPending} onPress={() => void guardar()} />
      </Pantalla>
    </KeyboardAvoidingView>
  );
}
