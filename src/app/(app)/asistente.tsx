import { File } from 'expo-file-system';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Text, View } from 'react-native';

import { PanelDiagnostico } from '@/components/dominio/diagnostico';
import { CapturaFotos } from '@/components/dominio/fotos';
import { Aviso, Boton, Campo, Cargando, Icono, Pantalla, Secundario, Subtitulo, Tarjeta } from '@/components/ui';
import { useCatalogos } from '@/hooks/datos';
import { useUbicacion } from '@/hooks/plataforma';
import { mensajeDeError } from '@/lib/api/cliente';
import type { NuevaFoto } from '@/lib/db/repositorio';
import { diagnosticarFoto, sugerirSeveridadPorTexto, sugerirTipoPorTexto, type Diagnostico } from '@/lib/ia/asistente';
import { uuidV7 } from '@/lib/util/uuid';
import { useAuth } from '@/stores/auth';
import { usePuente } from '@/stores/puente';
import { useSync } from '@/stores/sync';

/**
 * Asistente de diagnóstico: el operario fotografía algo que no reconoce y la IA sugiere qué es, qué tan
 * grave parece y qué hacer. El resultado se convierte en un evento prellenado con un toque.
 * Sin conexión ofrece la sugerencia local por palabras clave.
 */
export default function Asistente() {
  const sesion = useAuth((s) => s.sesion)!;
  const enLinea = useSync((s) => s.enLinea);
  const { data: catalogos } = useCatalogos();
  const { lectura } = useUbicacion();
  const [fotos, setFotos] = useState<NuevaFoto[]>([]);
  const [descripcion, setDescripcion] = useState('');
  const [diagnostico, setDiagnostico] = useState<Diagnostico | null>(null);
  const [analizando, setAnalizando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Las fotos pasan al formulario de evento; si el usuario sale sin registrar, se descartan.
  const entregadas = useRef(false);
  const fotosRef = useRef(fotos);
  useEffect(() => {
    fotosRef.current = fotos;
  }, [fotos]);
  useEffect(
    () => () => {
      if (entregadas.current) return;
      for (const f of fotosRef.current) {
        const a = new File(f.ruta);
        if (a.exists) a.delete();
      }
    },
    [],
  );

  if (!catalogos) return <Cargando />;

  const analizar = async (foto: NuevaFoto) => {
    setAnalizando(true);
    setError(null);
    setDiagnostico(null);
    try {
      setDiagnostico(await diagnosticarFoto({ rutaFoto: foto.ruta, descripcion, tiposEvento: catalogos.tiposEvento }));
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setAnalizando(false);
    }
  };

  const registrarComoEvento = () => {
    const d = diagnostico;
    const local = sugerirTipoPorTexto(descripcion, catalogos.tiposEvento);
    usePuente.getState().establecer({
      borradorEvento: {
        idEvento: uuidV7(),
        idTipoEvento: d?.idTipoEvento ?? local?.id ?? null,
        subtipoAgente: d ? [d.nombreComun, d.agente].filter(Boolean).join(' — ') || null : null,
        severidad: d?.severidad ?? sugerirSeveridadPorTexto(descripcion) ?? undefined,
        descripcion: descripcion.trim() || d?.descripcionSugerida || '',
        fotos,
      },
    });
    entregadas.current = true;
    router.replace('/evento/nuevo');
  };

  const sugerenciaLocal = !enLinea && descripcion ? sugerirTipoPorTexto(descripcion, catalogos.tiposEvento) : null;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
      <Pantalla>
        <View className="flex-row items-center gap-3">
          <View className="h-14 w-14 items-center justify-center rounded-full bg-blue-100">
            <Icono nombre="robot-outline" tamano={32} color="#1d4ed8" />
          </View>
          <View className="flex-1">
            <Subtitulo>¿Qué es esto?</Subtitulo>
            <Secundario>Sacá una foto de la planta, plaga o daño y el asistente te ayuda a identificarlo.</Secundario>
          </View>
        </View>

        {!enLinea ? (
          <Aviso tono="alerta" titulo="Sin conexión">
            El análisis de fotos necesita Internet. Podés describir lo que ves y usar la sugerencia básica, o guardar el evento y analizarlo después.
          </Aviso>
        ) : null}

        <Tarjeta>
          <CapturaFotos
            fotos={fotos}
            idUsuario={sesion.idUsuario}
            ubicacionActual={lectura}
            onAgregar={(f) => {
              setFotos((prev) => [...prev, f]);
              if (!fotos.length && enLinea) void analizar(f);
            }}
            onQuitar={(id) => {
              const f = fotos.find((x) => x.id === id);
              if (f) new File(f.ruta).delete();
              setFotos((prev) => prev.filter((x) => x.id !== id));
              if (fotos[0]?.id === id) setDiagnostico(null);
            }}
          />
          <Campo
            etiqueta="Contale al asistente (opcional)"
            placeholder="Ej.: manchas amarillas en hojas bajas, avanza desde el borde"
            multiline
            className="min-h-20 py-3"
            textAlignVertical="top"
            value={descripcion}
            onChangeText={setDescripcion}
          />
          {fotos.length && enLinea && !analizando ? (
            <Boton
              titulo={diagnostico ? 'Volver a analizar' : 'Analizar'}
              icono="image-search-outline"
              variante="secundario"
              onPress={() => void analizar(fotos[0])}
            />
          ) : null}
        </Tarjeta>

        {analizando ? <Cargando texto="Analizando la foto…" /> : null}
        {error ? <Aviso tono="peligro" titulo="El asistente no respondió">{error}</Aviso> : null}
        {sugerenciaLocal ? (
          <Aviso tono="info" icono="lightbulb-on-outline" titulo="Sugerencia sin conexión">
            Por la descripción podría tratarse de «{sugerenciaLocal.nombre}».
          </Aviso>
        ) : null}

        {diagnostico ? (
          <>
            <PanelDiagnostico d={diagnostico} tipos={catalogos.tiposEvento} onAplicar={registrarComoEvento} textoAccion="Registrar como evento" />
            {diagnostico.tareaSugerida ? (
              <Tarjeta>
                <Text className="text-base font-bold text-tinta">Tarea sugerida</Text>
                <Text className="text-base text-stone-800">{diagnostico.tareaSugerida}</Text>
                <Secundario>Consultá con el ingeniero agrónomo antes de aplicar productos.</Secundario>
              </Tarjeta>
            ) : null}
          </>
        ) : fotos.length || descripcion ? (
          <Boton titulo="Registrar como evento" icono="alert-plus" variante={enLinea ? 'fantasma' : 'primario'} onPress={registrarComoEvento} />
        ) : null}
      </Pantalla>
    </KeyboardAvoidingView>
  );
}
