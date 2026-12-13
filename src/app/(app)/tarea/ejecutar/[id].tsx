import { zodResolver } from '@hookform/resolvers/zod';
import { File } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { z } from 'zod';

import { CapturaFotos } from '@/components/dominio/fotos';
import { SeccionEjecucion } from '@/components/dominio/seccion-ejecucion';
import { Aviso, Boton, Cargando, Fila, Pantalla, Subtitulo, Tarjeta, Texto, Vacio } from '@/components/ui';
import { useCatalogos, usePotrero, useRegistrarEjecucion, useTareaDetalle } from '@/hooks/datos';
import { useUbicacion } from '@/hooks/plataforma';
import { mensajeDeError } from '@/lib/api/cliente';
import type { NuevaFoto } from '@/lib/db/repositorio';
import { aRequestEjecucion, EJECUCION_VACIA, esquemaEjecucion } from '@/lib/dominio/formularios';
import { formatoFecha } from '@/lib/util/formato';
import { useAuth } from '@/stores/auth';
import { useSync } from '@/stores/sync';

const esquema = z.object({ ejecucion: esquemaEjecucion });
type Datos = z.infer<typeof esquema>;

/** Registro de la ejecución de una tarea asignada (RF-16, HU-06). Funciona sin conexión. */
export default function EjecutarTarea() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { sesion, capacidades: cap } = useAuth();
  const enLinea = useSync((s) => s.enLinea);
  const detalle = useTareaDetalle(id);
  const { data: catalogos } = useCatalogos();
  const tarea = detalle.data?.remoto?.tarea ?? detalle.data?.local ?? null;
  const potrero = usePotrero(tarea?.idPotrero ?? '');
  const { lectura } = useUbicacion();
  const registrar = useRegistrarEjecucion();

  const [fotos, setFotos] = useState<NuevaFoto[]>([]);
  const guardado = useRef(false);
  const fotosRef = useRef(fotos);
  useEffect(() => {
    fotosRef.current = fotos;
  }, [fotos]);
  useEffect(
    () => () => {
      if (guardado.current) return;
      for (const f of fotosRef.current) {
        const archivo = new File(f.ruta);
        if (archivo.exists) archivo.delete();
      }
    },
    [],
  );

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<Datos>({ resolver: zodResolver(esquema), defaultValues: { ejecucion: EJECUCION_VACIA } });

  if (detalle.isLoading || !catalogos) return <Cargando />;
  if (!tarea || !sesion) {
    return (
      <Pantalla>
        <Vacio icono="alert-circle-outline" titulo="Tarea no disponible" />
      </Pantalla>
    );
  }
  if (tarea.estadoTarea !== 'Pendiente') {
    return (
      <Pantalla>
        <Vacio icono="check-all" titulo={`La tarea está ${tarea.estadoTarea.toLowerCase()}`} texto="Solo las tareas pendientes admiten registrar ejecución." />
      </Pantalla>
    );
  }

  const esContratista = sesion.rol === 'Contratista' || tarea.esContratista;
  const mostrarCostos = cap.verCostos || esContratista || sesion.rol === 'Operario';

  const guardar = () =>
    handleSubmit(async (d) => {
    const confirmar = async () => {
      try {
        await registrar.mutateAsync({ idTarea: id, ejecucion: aRequestEjecucion(d.ejecucion), fotos });
        guardado.current = true;
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        router.back();
        Alert.alert('Ejecución registrada', enLinea ? 'Se está enviando al servidor.' : 'Se enviará al recuperar señal.');
      } catch (e) {
        Alert.alert('No se pudo guardar', mensajeDeError(e));
      }
    };
    if (!d.ejecucion.insumos.length && !d.ejecucion.maquinarias.length && !fotos.length) {
      Alert.alert('Registro sin detalle', 'No cargaste insumos, maquinaria ni fotos. ¿Marcar la tarea como realizada igual?', [
        { text: 'Completar', style: 'cancel' },
        { text: 'Guardar', onPress: () => void confirmar() },
      ]);
    } else {
      await confirmar();
    }
  })();

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
      <Stack.Screen options={{ title: 'Registrar ejecución' }} />
      <Pantalla>
        <Tarjeta>
          <Subtitulo>{tarea.tipoTarea}</Subtitulo>
          {tarea.descripcion ? <Texto>{tarea.descripcion}</Texto> : null}
          <Fila etiqueta="Potrero" valor={`${tarea.nombrePotrero} · ${potrero.data?.superficieHa ?? '—'} ha`} />
          <Fila etiqueta="Programada" valor={formatoFecha(tarea.fechaProgramada)} />
        </Tarjeta>

        <SeccionEjecucion
          control={control}
          errores={errors.ejecucion}
          insumos={catalogos.insumos}
          maquinarias={catalogos.maquinarias}
          superficieHa={potrero.data?.superficieHa ?? null}
          mostrarCostos={mostrarCostos}
          esContratista={esContratista}
        />

        <Tarjeta>
          <CapturaFotos
            fotos={fotos}
            idUsuario={sesion.idUsuario}
            ubicacionActual={lectura}
            onAgregar={(f) => setFotos((prev) => [...prev, { ...f, idTarea: id }])}
            onQuitar={(idFoto) => {
              const f = fotos.find((x) => x.id === idFoto);
              if (f) new File(f.ruta).delete();
              setFotos((prev) => prev.filter((x) => x.id !== idFoto));
            }}
          />
        </Tarjeta>

        {!enLinea ? <Aviso tono="info">Sin señal: la ejecución queda en el teléfono y se envía sola al reconectar.</Aviso> : null}
        <Boton titulo="Marcar como realizada" icono="check-circle" cargando={registrar.isPending} onPress={() => void guardar()} />
      </Pantalla>
    </KeyboardAvoidingView>
  );
}
