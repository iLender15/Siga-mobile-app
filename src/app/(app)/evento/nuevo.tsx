import { zodResolver } from '@hookform/resolvers/zod';
import { File } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Alert, KeyboardAvoidingView, Platform, Pressable, Text, View } from 'react-native';
import { z } from 'zod';

import { PanelDiagnostico } from '@/components/dominio/diagnostico';
import { CapturaFotos } from '@/components/dominio/fotos';
import {
  Aviso,
  Boton,
  BotonIcono,
  Campo,
  Cargando,
  Icono,
  Opciones,
  Pantalla,
  Secundario,
  Subtitulo,
  Tarjeta,
  Texto,
  SelectorFechaHora,
  Vacio,
} from '@/components/ui';
import { useCampanasAbiertas, useCatalogos, usePotreros, useRegistrarEvento } from '@/hooks/datos';
import { useUbicacion } from '@/hooks/plataforma';
import { mensajeDeError } from '@/lib/api/cliente';
import { SEVERIDADES, type Severidad, type TipoEvento } from '@/lib/api/tipos';
import type { NuevaFoto } from '@/lib/db/repositorio';
import { TOLERANCIA_GPS_M } from '@/lib/config';
import { detectarPotrero, distanciaAlPoligonoM } from '@/lib/geo/geometria';
import { describirPrecision, precisionSuficiente } from '@/lib/geo/ubicacion';
import { diagnosticarFoto, sugerirSeveridadPorTexto, sugerirTipoPorTexto, type Diagnostico } from '@/lib/ia/asistente';
import { isoConZona } from '@/lib/util/formato';
import { uuidV7 } from '@/lib/util/uuid';
import { useAuth } from '@/stores/auth';
import { usePreferencias } from '@/stores/preferencias';
import { usePuente } from '@/stores/puente';
import { useSync } from '@/stores/sync';

const esquema = z.object({
  idPotrero: z.string({ error: 'Elegí el potrero.' }).min(1, 'Elegí el potrero.'),
  idCampana: z.string({ error: 'El potrero no tiene campaña abierta.' }).min(1, 'El potrero no tiene campaña abierta.'),
  idTipoEvento: z.string({ error: 'Elegí qué observaste.' }).min(1, 'Elegí qué observaste.'),
  subtipoAgente: z.string().max(255).optional(),
  severidad: z.enum(['Baja', 'Media', 'Alta', 'Critica']),
  descripcion: z.string().max(4000).optional(),
  ocurrio: z.number().nullable(),
});
type Datos = z.infer<typeof esquema>;

const ICONO_TIPO = (t: TipoEvento) => {
  const n = t.nombre.toLowerCase();
  if (n.includes('maleza')) return 'sprout' as const;
  if (n.includes('plaga')) return 'bug' as const;
  if (n.includes('enfermedad')) return 'virus' as const;
  if (n.includes('inunda')) return 'waves' as const;
  if (n.includes('sequ')) return 'weather-sunny-alert' as const;
  if (n.includes('graniz')) return 'weather-hail' as const;
  if (n.includes('lluvia')) return 'weather-pouring' as const;
  if (n.includes('helada')) return 'snowflake' as const;
  if (n.includes('viento')) return 'weather-windy' as const;
  return t.categoria === 'Climatico' ? ('weather-cloudy-alert' as const) : ('leaf' as const);
};

export default function NuevoEvento() {
  const params = useLocalSearchParams<{ idPotrero?: string }>();
  const sesion = useAuth((s) => s.sesion)!;
  const enLinea = useSync((s) => s.enLinea);
  const iaAutomatica = usePreferencias((s) => s.iaAutomatica);
  const { data: catalogos } = useCatalogos();
  const potreros = usePotreros();
  const campanas = useCampanasAbiertas();
  const { estado: gps, lectura, actualizar } = useUbicacion();
  const registrar = useRegistrarEvento();

  // Borrador prellenado por el asistente de IA (se lee una vez y se libera tras montar).
  const [borrador] = useState(() => usePuente.getState().borradorEvento);
  useEffect(() => {
    usePuente.getState().establecer({ borradorEvento: null });
  }, []);
  const [idEvento] = useState(() => borrador?.idEvento ?? uuidV7());
  const [fotos, setFotos] = useState<NuevaFoto[]>(borrador?.fotos ?? []);
  const guardado = useRef(false);
  const [diagnostico, setDiagnostico] = useState<Diagnostico | null>(null);
  const [analizando, setAnalizando] = useState(false);
  const [errorIA, setErrorIA] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<Datos>({
    resolver: zodResolver(esquema),
    defaultValues: {
      idPotrero: params.idPotrero ?? '',
      idCampana: '',
      idTipoEvento: borrador?.idTipoEvento ?? '',
      subtipoAgente: borrador?.subtipoAgente ?? '',
      severidad: borrador?.severidad ?? 'Media',
      descripcion: borrador?.descripcion ?? '',
      ocurrio: null,
    },
  });
  const [idPotrero, idTipoEvento, descripcion] = useWatch({ control, name: ['idPotrero', 'idTipoEvento', 'descripcion'] });

  // Solo potreros con campaña abierta admiten eventos (los eventos pertenecen a una campaña).
  const potrerosConCampana = useMemo(() => {
    const conCampana = new Set((campanas.data ?? []).map((c) => c.idPotrero));
    return (potreros.data ?? []).filter((p) => conCampana.has(p.idPotrero));
  }, [potreros.data, campanas.data]);
  const sinCampana = useMemo(() => {
    const conCampana = new Set((campanas.data ?? []).map((c) => c.idPotrero));
    return (potreros.data ?? []).filter((p) => !conCampana.has(p.idPotrero));
  }, [potreros.data, campanas.data]);
  const campanasDelPotrero = (campanas.data ?? []).filter((c) => c.idPotrero === idPotrero);
  const potrero = potrerosConCampana.find((p) => p.idPotrero === idPotrero);
  const deteccion = lectura ? detectarPotrero(lectura, potrerosConCampana) : null;
  // La API rechaza eventos a más de TOLERANCIA_GPS_M del polígono: se avisa con la misma regla y la distancia real.
  const metrosFuera = lectura && potrero?.poligonoLimites ? distanciaAlPoligonoM(lectura, potrero.poligonoLimites) : 0;
  const fueraDelPotrero = metrosFuera > TOLERANCIA_GPS_M;

  // Potrero detectado por GPS: se preselecciona si el usuario aún no eligió.
  useEffect(() => {
    if (deteccion?.dentro && !getValues('idPotrero')) setValue('idPotrero', deteccion.potrero.idPotrero);
  }, [deteccion, getValues, setValue]);

  // Campaña: la "En Curso" del potrero, o la única abierta.
  useEffect(() => {
    if (!idPotrero) return;
    const enCurso = campanasDelPotrero.find((c) => c.estadoCampana === 'En Curso') ?? campanasDelPotrero[0];
    setValue('idCampana', enCurso?.idCampana ?? '', { shouldValidate: !!getValues('idCampana') });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idPotrero, campanas.data]);

  // Código QR escaneado mientras el formulario estaba abierto.
  useFocusEffect(
    useCallback(() => {
      const escaneado = usePuente.getState().consumir('potreroEscaneado');
      if (escaneado) setValue('idPotrero', escaneado, { shouldValidate: true });
    }, [setValue]),
  );

  // Descartar fotos de un borrador abandonado (todavía no son evidencia registrada).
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

  // El React Compiler memoiza solo: no hace falta useCallback.
  const analizar = async (ruta: string) => {
    if (!catalogos) return;
    setAnalizando(true);
    setErrorIA(null);
    try {
      const d = await diagnosticarFoto({
        rutaFoto: ruta,
        descripcion: getValues('descripcion'),
        cultivo: potrero?.campanaEnCurso?.cultivo,
        tiposEvento: catalogos.tiposEvento,
      });
      setDiagnostico(d);
    } catch (e) {
      setErrorIA(mensajeDeError(e));
    } finally {
      setAnalizando(false);
    }
  };

  const aplicarDiagnostico = (d: Diagnostico) => {
    if (d.idTipoEvento) setValue('idTipoEvento', d.idTipoEvento, { shouldValidate: true });
    if (d.agente || d.nombreComun) setValue('subtipoAgente', [d.nombreComun, d.agente].filter(Boolean).join(' — '));
    setValue('severidad', d.severidad);
    if (!getValues('descripcion')) setValue('descripcion', d.descripcionSugerida);
    void Haptics.selectionAsync();
  };

  const sugerenciaLocal =
    !idTipoEvento && descripcion && catalogos ? sugerirTipoPorTexto(descripcion, catalogos.tiposEvento) : null;

  const guardar = () =>
    handleSubmit(async (d) => {
    if (!lectura) {
      Alert.alert('Falta la ubicación', 'Esperá la señal GPS: es obligatoria para registrar el evento.');
      return;
    }
    const confirmar = async () => {
      const ocurrencia = new Date(d.ocurrio ?? Date.now());
      try {
        await registrar.mutateAsync({
          datos: {
            idEvento,
            idCampana: d.idCampana,
            idPotrero: d.idPotrero,
            idTipoEvento: d.idTipoEvento,
            subtipoAgente: d.subtipoAgente?.trim() || null,
            severidad: d.severidad as Severidad,
            fechaHoraOcurrencia: isoConZona(ocurrencia),
            ubicacion: { latitud: lectura.latitud, longitud: lectura.longitud },
            descripcion: d.descripcion?.trim() || null,
          },
          fotos,
        });
        guardado.current = true;
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        router.back();
        Alert.alert(
          'Evento guardado',
          enLinea ? 'Se está enviando al servidor.' : 'Quedó guardado en el teléfono y se enviará al recuperar señal.',
        );
      } catch (e) {
        Alert.alert('No se pudo guardar', mensajeDeError(e));
      }
    };
    if (!fotos.length) {
      Alert.alert('Sin fotografías', 'El evento no tiene evidencia fotográfica. ¿Guardar igual?', [
        { text: 'Agregar foto', style: 'cancel' },
        { text: 'Guardar', onPress: () => void confirmar() },
      ]);
    } else if (fueraDelPotrero) {
      Alert.alert('Ubicación fuera del potrero', `Tu posición GPS está a unos ${Math.round(metrosFuera)} m de ${potrero?.nombreCodigo} y el servidor la rechazará. ¿Guardar de todos modos?`, [
        { text: 'Revisar', style: 'cancel' },
        { text: 'Guardar igual', onPress: () => void confirmar() },
      ]);
    } else {
      await confirmar();
    }
  })();

  if (!catalogos || potreros.isLoading || campanas.isLoading) return <Cargando />;
  if (!potrerosConCampana.length) {
    return (
      <Pantalla>
        <Vacio
          icono="sprout-outline"
          titulo="No hay campañas abiertas"
          texto="Los eventos se registran sobre una campaña en curso. Sincronizá o pedí al ingeniero que abra la campaña."
        />
      </Pantalla>
    );
  }

  const tiposBio = catalogos.tiposEvento.filter((t) => t.categoria === 'Biologico');
  const tiposClima = catalogos.tiposEvento.filter((t) => t.categoria === 'Climatico');

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
      <Pantalla>
        {/* --- Ubicación --- */}
        <Tarjeta>
          <View className="flex-row items-center gap-3">
            <Icono
              nombre={gps.tipo === 'ok' ? 'crosshairs-gps' : gps.tipo === 'error' ? 'crosshairs-off' : 'crosshairs-question'}
              tamano={30}
              color={gps.tipo === 'ok' ? (precisionSuficiente(lectura!) ? '#2f7414' : '#b45309') : gps.tipo === 'error' ? '#b91c1c' : '#57534e'}
            />
            <View className="flex-1">
              <Text className="text-base font-bold text-tinta">
                {gps.tipo === 'ok'
                  ? `GPS ${describirPrecision(lectura!.precisionM)}`
                  : gps.tipo === 'error'
                    ? 'Sin ubicación'
                    : 'Obteniendo ubicación…'}
              </Text>
              <Secundario>
                {gps.tipo === 'error'
                  ? gps.mensaje
                  : deteccion
                    ? `${deteccion.dentro ? 'Estás en' : 'Cerca de'} ${deteccion.potrero.nombreCodigo}`
                    : lectura
                      ? `${lectura.latitud.toFixed(5)}, ${lectura.longitud.toFixed(5)}`
                      : 'Se registra automáticamente desde el teléfono'}
              </Secundario>
            </View>
            <BotonIcono icono="refresh" etiqueta="Actualizar ubicación" onPress={() => void actualizar()} />
          </View>
        </Tarjeta>

        {/* --- Potrero --- */}
        <Tarjeta>
          <View className="flex-row items-center justify-between">
            <Subtitulo>Potrero</Subtitulo>
            <Boton titulo="QR" icono="qrcode-scan" variante="fantasma" onPress={() => router.push({ pathname: '/escaner', params: { modo: 'potrero' } })} />
          </View>
          <Controller
            control={control}
            name="idPotrero"
            render={({ field }) => (
              <Opciones
                valor={field.value}
                onCambiar={field.onChange}
                error={errors.idPotrero?.message ?? errors.idCampana?.message}
                opciones={potrerosConCampana.map((p) => ({
                  valor: p.idPotrero,
                  etiqueta: p.nombreCodigo,
                  detalle: `${p.campanaEnCurso?.cultivo ?? 'Planificada'} · ${p.nombreEstablecimiento}`,
                  icono: deteccion?.potrero.idPotrero === p.idPotrero ? 'map-marker-check' : undefined,
                }))}
              />
            )}
          />
          {campanasDelPotrero.length > 1 ? (
            <Controller
              control={control}
              name="idCampana"
              render={({ field }) => (
                <Opciones
                  etiqueta="Campaña"
                  columnas={1}
                  valor={field.value}
                  onCambiar={field.onChange}
                  opciones={campanasDelPotrero.map((c) => ({ valor: c.idCampana, etiqueta: c.nombreCampana, detalle: `${c.nombreCultivo} · ${c.estadoCampana}` }))}
                />
              )}
            />
          ) : null}
          {sinCampana.length ? (
            <Aviso tono="info" titulo="Potreros sin campaña abierta">
              {`${sinCampana.map((p) => p.nombreCodigo).join(', ')} no aparecen arriba porque no tienen una campaña planificada o en curso. Pedí que la creen y sincronizá.`}
            </Aviso>
          ) : null}
          {fueraDelPotrero ? (
            <Aviso tono="alerta" titulo="Estás lejos de este potrero">{`Tu GPS (${describirPrecision(lectura!.precisionM)}) está a unos ${Math.round(metrosFuera)} m de sus límites. El servidor rechaza eventos a más de ${TOLERANCIA_GPS_M} m. Revisá que sea el potrero correcto o esperá una mejor señal GPS.`}</Aviso>
          ) : null}
        </Tarjeta>

        {/* --- Fotos + IA --- */}
        <Tarjeta>
          <CapturaFotos
            fotos={fotos}
            idUsuario={sesion.idUsuario}
            ubicacionActual={lectura}
            onAgregar={(f) => {
              setFotos((prev) => [...prev, f]);
              if (fotos.length === 0 && iaAutomatica && enLinea) void analizar(f.ruta);
            }}
            onQuitar={(id) => {
              const f = fotos.find((x) => x.id === id);
              if (f) new File(f.ruta).delete();
              setFotos((prev) => prev.filter((x) => x.id !== id));
            }}
          />
          {fotos.length && !diagnostico && !analizando ? (
            <Boton
              titulo={enLinea ? 'Analizar foto con IA' : 'IA disponible con conexión'}
              icono="robot-outline"
              variante="secundario"
              deshabilitado={!enLinea}
              onPress={() => void analizar(fotos[0].ruta)}
            />
          ) : null}
          {analizando ? <Aviso tono="info" icono="robot-outline" titulo="Analizando la foto…">El asistente está identificando el problema.</Aviso> : null}
          {errorIA ? <Aviso tono="alerta" titulo="Asistente no disponible">{errorIA}</Aviso> : null}
          {diagnostico ? (
            <PanelDiagnostico d={diagnostico} tipos={catalogos.tiposEvento} onAplicar={() => aplicarDiagnostico(diagnostico)} />
          ) : null}
        </Tarjeta>

        {/* --- Qué se observó --- */}
        <Tarjeta>
          <Subtitulo>¿Qué observaste?</Subtitulo>
          <Controller
            control={control}
            name="idTipoEvento"
            render={({ field }) => (
              <View className="gap-3">
                <Opciones
                  etiqueta="Biológico"
                  valor={field.value}
                  onCambiar={field.onChange}
                  opciones={tiposBio.map((t) => ({ valor: t.id, etiqueta: t.nombre, icono: ICONO_TIPO(t) }))}
                />
                <Opciones
                  etiqueta="Climático"
                  valor={field.value}
                  onCambiar={field.onChange}
                  error={errors.idTipoEvento?.message}
                  opciones={tiposClima.map((t) => ({ valor: t.id, etiqueta: t.nombre, icono: ICONO_TIPO(t) }))}
                />
              </View>
            )}
          />
          {sugerenciaLocal ? (
            <Pressable
              onPress={() => setValue('idTipoEvento', sugerenciaLocal.id, { shouldValidate: true })}
              className="flex-row items-center gap-2 self-start rounded-full bg-blue-100 px-3 py-2"
            >
              <Icono nombre="lightbulb-on-outline" tamano={18} color="#1d4ed8" />
              <Text className="text-base font-semibold text-blue-900">¿Es «{sugerenciaLocal.nombre}»? Tocá para elegir</Text>
            </Pressable>
          ) : null}
          <Controller
            control={control}
            name="subtipoAgente"
            render={({ field }) => (
              <Campo
                etiqueta="Especie o agente (opcional)"
                placeholder="Ej.: Rama negra, Chinche verde, Roya"
                value={field.value}
                onChangeText={field.onChange}
                error={errors.subtipoAgente?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="severidad"
            render={({ field }) => (
              <Opciones<Severidad>
                etiqueta="Severidad"
                requerido
                columnas={2}
                valor={field.value}
                onCambiar={field.onChange}
                opciones={SEVERIDADES.map((s) => ({
                  valor: s,
                  etiqueta: s === 'Critica' ? 'Crítica' : s,
                  icono: s === 'Baja' ? 'signal-cellular-1' : s === 'Media' ? 'signal-cellular-2' : s === 'Alta' ? 'signal-cellular-3' : 'alert-octagon',
                }))}
              />
            )}
          />
          <Controller
            control={control}
            name="descripcion"
            render={({ field }) => (
              <Campo
                etiqueta="Descripción"
                placeholder="Qué viste, dónde y cuánto (podés dictar con el micrófono del teclado)"
                multiline
                className="min-h-28 py-3"
                textAlignVertical="top"
                value={field.value}
                onChangeText={(t) => {
                  field.onChange(t);
                  const s = sugerirSeveridadPorTexto(t);
                  if (s && getValues('severidad') === 'Media') setValue('severidad', s);
                }}
                error={errors.descripcion?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="ocurrio"
            render={({ field }) => <SelectorFechaHora etiqueta="¿Cuándo ocurrió?" valor={field.value} onCambiar={field.onChange} />}
          />
        </Tarjeta>

        <Boton titulo="Guardar evento" icono="content-save" cargando={registrar.isPending} onPress={() => void guardar()} />
        <Texto className="text-center text-sm text-stone-600">
          Se guarda en el teléfono aunque no haya señal. Autor, hora y coordenadas quedan registrados y no se pueden modificar.
        </Texto>
      </Pantalla>
    </KeyboardAvoidingView>
  );
}
