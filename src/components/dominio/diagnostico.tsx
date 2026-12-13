import { Text, View } from 'react-native';

import type { TipoEvento } from '@/lib/api/tipos';
import type { Diagnostico } from '@/lib/ia/asistente';

import { Aviso, Boton, Icono, Insignia, Secundario } from '../ui';

/** Resultado del diagnóstico por IA, con acción para volcarlo al formulario. */
export function PanelDiagnostico({
  d,
  tipos,
  onAplicar,
  textoAccion = 'Aplicar sugerencia',
}: {
  d: Diagnostico;
  tipos: TipoEvento[];
  onAplicar: () => void;
  textoAccion?: string;
}) {
  const tipo = tipos.find((t) => t.id === d.idTipoEvento);
  if (!d.esImagenDeCampo) {
    return <Aviso tono="alerta" titulo="La foto no parece de un cultivo o potrero">Probá con una toma más cercana del problema.</Aviso>;
  }
  return (
    <View className="gap-2 rounded-xl border-2 border-info bg-blue-50 p-3">
      <View className="flex-row items-center gap-2">
        <Icono nombre="robot-outline" color="#1d4ed8" />
        <Text className="flex-1 text-base font-bold text-blue-900">Sugerencia del asistente</Text>
        <Insignia texto={`Confianza ${d.confianza.toLowerCase()}`} tono={d.confianza === 'Alta' ? 'exito' : d.confianza === 'Media' ? 'alerta' : 'neutro'} />
      </View>
      <Text className="text-lg font-bold text-tinta">
        {tipo?.nombre ?? d.categoria}
        {d.nombreComun ? ` · ${d.nombreComun}` : ''}
      </Text>
      {d.agente ? <Text className="text-base italic text-stone-800">{d.agente}</Text> : null}
      <Text className="text-base text-stone-800">{d.descripcionSugerida}</Text>
      {d.recomendaciones.length ? (
        <View className="gap-1">
          <Text className="text-sm font-bold text-stone-700">Recomendaciones (orientativas)</Text>
          {d.recomendaciones.map((r) => (
            <Text key={r} className="text-sm text-stone-800">
              • {r}
            </Text>
          ))}
        </View>
      ) : null}
      {d.advertencias.map((a) => (
        <Text key={a} className="text-sm text-amber-900">
          ⚠ {a}
        </Text>
      ))}
      <Boton titulo={textoAccion} icono="check" onPress={onAplicar} />
      <Secundario>Revisá los datos antes de guardar: la IA puede equivocarse.</Secundario>
    </View>
  );
}
