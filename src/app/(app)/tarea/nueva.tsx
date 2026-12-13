import { zodResolver } from '@hookform/resolvers/zod';
import { File } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Alert, KeyboardAvoidingView, Platform, Pressable, Text, View } from 'react-native';
import { z } from 'zod';

import { tonoSeveridad } from '@/components/dominio/estado';
import { CapturaFotos } from '@/components/dominio/fotos';
import { SeccionEjecucion } from '@/components/dominio/seccion-ejecucion';
import { Aviso, Boton, Campo, Cargando, Icono, Insignia, Opciones, Pantalla, Secundario, Subtitulo, Tarjeta, Texto, Vacio } from '@/components/ui';
import { useCampanasAbiertas, useCatalogos, useCrearTarea, useEventos, usePotreros, useUsuariosAsignables } from '@/hooks/datos';
import { useUbicacion } from '@/hooks/plataforma';
import { mensajeDeError } from '@/lib/api/cliente';
import { NOMBRE_ROL } from '@/lib/auth/permisos';
import type { NuevaFoto } from '@/lib/db/repositorio';
import { aRequestEjecucion, EJECUCION_VACIA, esquemaEjecucion } from '@/lib/dominio/formularios';
import { detectarPotrero } from '@/lib/geo/geometria';
import { fechaSolo, formatoFechaHora } from '@/lib/util/formato';
import { uuidV7 } from '@/lib/util/uuid';
import { useAuth } from '@/stores/auth';
import { useSync } from '@/stores/sync';

const esquema = z.object({
  idCampana: z.string().min(1, 'Elegí la campaña.'),
  idTipoTarea: z.string().min(1, 'Elegí el tipo de tarea.'),
  descripcion: z.string().max(4000),
  enDias: z.enum(['0', '1', '2', '7']),
  ejecutor: z.string(), // '' sin asignar · 'yo' · id de usuario
  idEventosOrigen: z.array(z.string()),
  ejecucion: esquemaEjecucion,
});
type Datos = z.infer<typeof esquema>;

/**
 * Alta de tareas (RF-15, HU-05):
 *  - Modo gestión: tarea planificada, opcionalmente vinculada a eventos (relación N:M) y asignada.
 *  - Modo espontáneo (`espontanea=1`): el operario registra una labor ya hecha sin planificación previa;
 *    se crea asignada a sí mismo y con su ejecución, todo sin conexión.
 */
export default function NuevaTarea() {
  const params = useLocalSearchParams<{ idEvento?: string; idCampana?: string; espontanea?: string }>();
  const { sesion, capacidades: cap } = useAuth();
  // La labor espontánea la asigna a uno mismo: solo roles que ejecutan (la API rechaza al administrador como ejecutor).
  const espontanea = cap.ejecutarTareas && (params.espontanea === '1' || !cap.crearTareas);
  const enLinea = useSync((s) => s.enLinea);
  const { data: catalogos } = useCatalogos();
  const campanas = useCampanasAbiertas();
  const potreros = usePotreros();
  const eventos = useEventos();
  const usuarios = useUsuariosAsignables(cap.asignarTareas && !espontanea);
  const { lectura } = useUbicacion(true);
  const crear = useCrearTarea();

  const [idTarea] = useState(() => uuidV7());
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
    setValue,
    getValues,
    formState: { errors },
  } = useForm<Datos>({
    resolver: zodResolver(esquema),
    defaultValues: {
      idCampana: params.idCampana ?? '',
      idTipoTarea: '',
      descripcion: '',
      enDias: '0',
      ejecutor: espontanea ? 'yo' : '',
      idEventosOrigen: params.idEvento ? [params.idEvento] : [],
      ejecucion: EJECUCION_VACIA,
    },
  });
  const [idCampana, idEventosOrigen] = useWatch({ control, name: ['idCampana', 'idEventosOrigen'] });

  // En el campo, la campaña se propone a partir del potrero donde está parado el operario.
  const deteccion = useMemo(() => {
    if (!lectura || !potreros.data || !campanas.data) return null;
    const conCampana = new Set(campanas.data.map((c) => c.idPotrero));
    return detectarPotrero(lectura, potreros.data.filter((p) => conCampana.has(p.idPotrero)));
  }, [lectura, potreros.data, campanas.data]);
  useEffect(() => {
    if (!deteccion?.dentro || getValues('idCampana')) return;
    const enCurso = campanas.data?.find((c) => c.idPotrero === deteccion.potrero.idPotrero && c.estadoCampana === 'En Curso');
    if (enCurso) setValue('idCampana', enCurso.idCampana);
  }, [deteccion, campanas.data, getValues, setValue]);

  const campana = campanas.data?.find((c) => c.idCampana === idCampana);
  const potrero = potreros.data?.find((p) => p.idPotrero === campana?.idPotrero);
  const eventosCampana = (eventos.data ?? []).filter(
    (e) => e.idCampana === idCampana && !['Resuelto'].includes(e.estadoResolucion),
  );

  if (!catalogos || campanas.isLoading || !sesion) return <Cargando />;
  if (!campanas.data?.length) {
    return (
      <Pantalla>
        <Vacio icono="sprout-outline" titulo="No hay campañas abiertas" texto="Las tareas pertenecen a una campaña. Sincronizá para descargarlas." />
      </Pantalla>
    );
  }

  const esContratista = sesion.rol === 'Contratista';
  const guardar = () =>
    handleSubmit(async (d) => {
    const fecha = new Date();
    fecha.setDate(fecha.getDate() + Number(d.enDias));
    const idUsuarioEjecutor = d.ejecutor === 'yo' ? sesion.idUsuario : d.ejecutor || null;
    try {
      await crear.mutateAsync({
        datos: {
          idTarea,
          idCampana: d.idCampana,
          idTipoTarea: d.idTipoTarea,
          descripcion: d.descripcion.trim() || null,
          idUsuarioEjecutor,
          fechaProgramada: fechaSolo(espontanea ? new Date() : fecha),
          idEventosOrigen: d.idEventosOrigen,
        },
        ejecucion: espontanea ? aRequestEjecucion(d.ejecucion) : undefined,
        fotos: espontanea ? fotos : undefined,
      });
      guardado.current = true;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
      Alert.alert(
        espontanea ? 'Labor registrada' : 'Tarea creada',
        enLinea ? 'Se está enviando al servidor.' : 'Quedó guardada en el teléfono y se enviará al recuperar señal.',
      );
    } catch (e) {
      Alert.alert('No se pudo guardar', mensajeDeError(e));
    }
  })();

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
      <Stack.Screen options={{ title: espontanea ? 'Labor realizada' : 'Nueva tarea' }} />
      <Pantalla>
        {espontanea ? (
          <Aviso tono="info" titulo="Labor no planificada">
            Registrá un trabajo que ya hiciste. Queda asignado a vos y marcado como realizado.
          </Aviso>
        ) : null}

        <Tarjeta>
          <Subtitulo>Campaña</Subtitulo>
          <Controller
            control={control}
            name="idCampana"
            render={({ field }) => (
              <Opciones
                columnas={1}
                valor={field.value}
                onCambiar={(v) => {
                  field.onChange(v);
                  setValue('idEventosOrigen', []);
                }}
                error={errors.idCampana?.message}
                opciones={campanas.data.map((c) => ({
                  valor: c.idCampana,
                  etiqueta: `${c.nombrePotrero} · ${c.nombreCultivo}`,
                  detalle: `${c.nombreCampana} · ${c.estadoCampana}`,
                  icono: deteccion?.dentro && deteccion.potrero.idPotrero === c.idPotrero ? 'map-marker-check' : undefined,
                }))}
              />
            )}
          />
        </Tarjeta>

        <Tarjeta>
          <Subtitulo>Trabajo</Subtitulo>
          <Controller
            control={control}
            name="idTipoTarea"
            render={({ field }) => (
              <Opciones
                valor={field.value}
                onCambiar={field.onChange}
                error={errors.idTipoTarea?.message}
                opciones={catalogos.tiposTarea.map((t) => ({ valor: t.id, etiqueta: t.nombre }))}
              />
            )}
          />
          <Controller
            control={control}
            name="descripcion"
            render={({ field }) => (
              <Campo
                etiqueta="Indicaciones"
                placeholder={espontanea ? 'Qué se hizo y por qué' : 'Producto, dosis sugerida, sector del potrero…'}
                multiline
                className="min-h-24 py-3"
                textAlignVertical="top"
                value={field.value}
                onChangeText={field.onChange}
                error={errors.descripcion?.message}
              />
            )}
          />
          {!espontanea ? (
            <Controller
              control={control}
              name="enDias"
              render={({ field }) => (
                <Opciones
                  etiqueta="Programada para"
                  columnas={2}
                  valor={field.value}
                  onCambiar={field.onChange}
                  opciones={[
                    { valor: '0', etiqueta: 'Hoy' },
                    { valor: '1', etiqueta: 'Mañana' },
                    { valor: '2', etiqueta: 'En 2 días' },
                    { valor: '7', etiqueta: 'En una semana' },
                  ]}
                />
              )}
            />
          ) : null}
        </Tarjeta>

        {idCampana && eventosCampana.length ? (
          <Tarjeta>
            <Subtitulo>¿Responde a algún evento?</Subtitulo>
            <Secundario>Vincular la tarea permite medir después si solucionó el problema (RF-17).</Secundario>
            {eventosCampana.map((e) => {
              const activo = idEventosOrigen.includes(e.idEvento);
              return (
                <Pressable
                  key={e.idEvento}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: activo }}
                  onPress={() =>
                    setValue(
                      'idEventosOrigen',
                      activo ? idEventosOrigen.filter((x) => x !== e.idEvento) : [...idEventosOrigen, e.idEvento],
                    )
                  }
                  className={`min-h-14 flex-row items-center gap-3 rounded-xl border-2 p-3 ${activo ? 'border-campo-700 bg-campo-50' : 'border-stone-300 bg-white'}`}
                >
                  <Icono nombre={activo ? 'checkbox-marked' : 'checkbox-blank-outline'} color={activo ? '#235a0e' : '#78716c'} tamano={26} />
                  <View className="flex-1 gap-1">
                    <Text className="text-base font-bold text-tinta">
                      {e.tipoEvento}
                      {e.subtipoAgente ? ` · ${e.subtipoAgente}` : ''}
                    </Text>
                    <View className="flex-row flex-wrap items-center gap-2">
                      <Insignia texto={e.severidad} tono={tonoSeveridad(e.severidad)} />
                      <Secundario>{formatoFechaHora(e.fechaHoraOcurrencia)}</Secundario>
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </Tarjeta>
        ) : null}

        {!espontanea && cap.asignarTareas ? (
          <Tarjeta>
            <Subtitulo>Ejecutor</Subtitulo>
            <Controller
              control={control}
              name="ejecutor"
              render={({ field }) => (
                <Opciones
                  columnas={1}
                  valor={field.value}
                  onCambiar={field.onChange}
                  opciones={[
                    { valor: '', etiqueta: 'Sin asignar por ahora', icono: 'account-question-outline' as const },
                    ...(cap.ejecutarTareas ? [{ valor: 'yo', etiqueta: 'Yo', detalle: sesion.nombre, icono: 'account' as const }] : []),
                    ...(usuarios.data ?? [])
                      .filter((u) => u.idUsuario !== sesion.idUsuario)
                      .map((u) => ({
                        valor: u.idUsuario,
                        etiqueta: u.nombreCompleto,
                        detalle: NOMBRE_ROL[u.rol],
                        icono: u.rol === 'Contratista' ? ('truck' as const) : ('account-hard-hat' as const),
                      })),
                  ]}
                />
              )}
            />
            {!enLinea ? <Secundario>Sin conexión no se puede consultar el personal: asigná después desde el detalle.</Secundario> : null}
          </Tarjeta>
        ) : null}

        {espontanea ? (
          <>
            <SeccionEjecucion
              control={control}
              errores={errors.ejecucion}
              insumos={catalogos.insumos}
              maquinarias={catalogos.maquinarias}
              superficieHa={potrero?.superficieHa ?? null}
              mostrarCostos={cap.verCostos || esContratista || sesion.rol === 'Operario'}
              esContratista={esContratista}
            />
            <Tarjeta>
              <CapturaFotos
                fotos={fotos}
                idUsuario={sesion.idUsuario}
                ubicacionActual={lectura}
                onAgregar={(f) => setFotos((prev) => [...prev, { ...f, idTarea }])}
                onQuitar={(id) => {
                  const f = fotos.find((x) => x.id === id);
                  if (f) new File(f.ruta).delete();
                  setFotos((prev) => prev.filter((x) => x.id !== id));
                }}
              />
            </Tarjeta>
          </>
        ) : null}

        <Boton
          titulo={espontanea ? 'Guardar labor realizada' : 'Crear tarea'}
          icono="content-save"
          cargando={crear.isPending}
          onPress={() => void guardar()}
        />
        <Texto className="text-center text-sm text-stone-600">Funciona sin señal: se envía al servidor al sincronizar.</Texto>
      </Pantalla>
    </KeyboardAvoidingView>
  );
}
