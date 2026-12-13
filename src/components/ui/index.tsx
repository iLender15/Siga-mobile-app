import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type PressableProps,
  type ScrollViewProps,
  type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

/**
 * Sistema de componentes de campo (RNF-07): alto contraste, textos ≥17 px y objetivos táctiles de al
 * menos 56 px de alto para usar con guantes o al sol.
 */

export type NombreIcono = ComponentProps<typeof MaterialCommunityIcons>['name'];

export function Icono({ nombre, tamano = 22, color = '#0b1209' }: { nombre: NombreIcono; tamano?: number; color?: string }) {
  return <MaterialCommunityIcons name={nombre} size={tamano} color={color} />;
}

// ---------- Contenedores ----------

export function Pantalla({
  children,
  scroll = true,
  className = '',
  ...props
}: { children: ReactNode; scroll?: boolean; className?: string } & ScrollViewProps) {
  if (!scroll) return <View className={`flex-1 bg-stone-100 ${className}`}>{children}</View>;
  return (
    <ScrollView
      className="flex-1 bg-stone-100"
      contentContainerClassName={`p-4 pb-12 gap-4 ${className}`}
      keyboardShouldPersistTaps="handled"
      {...props}
    >
      {children}
    </ScrollView>
  );
}

export function PantallaSegura({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <SafeAreaView className={`flex-1 bg-campo-800 ${className}`}>{children}</SafeAreaView>;
}

export function Tarjeta({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <View className={`rounded-2xl border border-stone-300 bg-white p-4 gap-3 ${className}`}>{children}</View>;
}

export function TarjetaPresionable({
  children,
  className = '',
  ...props
}: { children: ReactNode; className?: string } & PressableProps) {
  return (
    <Pressable
      accessibilityRole="button"
      className={`rounded-2xl border border-stone-300 bg-white p-4 gap-2 active:bg-campo-50 ${className}`}
      {...props}
    >
      {children}
    </Pressable>
  );
}

export function Titulo({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <Text className={`text-2xl font-bold text-tinta ${className}`}>{children}</Text>;
}

export function Subtitulo({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <Text className={`text-lg font-bold text-tinta ${className}`}>{children}</Text>;
}

export function Texto({ children, className = '', ...props }: { children: ReactNode; className?: string } & ComponentProps<typeof Text>) {
  return (
    <Text className={`text-base text-stone-800 ${className}`} {...props}>
      {children}
    </Text>
  );
}

export function Secundario({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <Text className={`text-sm text-stone-600 ${className}`}>{children}</Text>;
}

export function Fila({ etiqueta, valor }: { etiqueta: string; valor: ReactNode }) {
  return (
    <View className="flex-row justify-between gap-3 border-b border-stone-200 py-2">
      <Text className="text-base text-stone-600">{etiqueta}</Text>
      {typeof valor === 'string' || typeof valor === 'number' ? (
        <Text className="flex-1 text-right text-base font-semibold text-tinta">{valor}</Text>
      ) : (
        valor
      )}
    </View>
  );
}

// ---------- Botones ----------

const VARIANTES = {
  primario: { caja: 'bg-campo-700 active:bg-campo-900', texto: 'text-white', icono: '#ffffff' },
  secundario: { caja: 'bg-white border-2 border-campo-700 active:bg-campo-50', texto: 'text-campo-800', icono: '#1a440b' },
  peligro: { caja: 'bg-peligro active:bg-red-900', texto: 'text-white', icono: '#ffffff' },
  fantasma: { caja: 'bg-transparent active:bg-stone-200', texto: 'text-campo-800', icono: '#1a440b' },
} as const;

export function Boton({
  titulo,
  icono,
  variante = 'primario',
  cargando = false,
  deshabilitado = false,
  className = '',
  ...props
}: {
  titulo: string;
  icono?: NombreIcono;
  variante?: keyof typeof VARIANTES;
  cargando?: boolean;
  deshabilitado?: boolean;
  className?: string;
} & Omit<PressableProps, 'disabled'>) {
  const v = VARIANTES[variante];
  const inactivo = deshabilitado || cargando;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactivo, busy: cargando }}
      disabled={inactivo}
      className={`min-h-14 flex-row items-center justify-center gap-2 rounded-xl px-5 ${v.caja} ${inactivo ? 'opacity-50' : ''} ${className}`}
      {...props}
    >
      {cargando ? <ActivityIndicator color={v.icono} /> : icono ? <Icono nombre={icono} color={v.icono} /> : null}
      <Text className={`text-lg font-bold ${v.texto}`}>{titulo}</Text>
    </Pressable>
  );
}

export function BotonIcono({
  icono,
  etiqueta,
  onPress,
  color = '#1a440b',
}: {
  icono: NombreIcono;
  etiqueta: string;
  onPress: () => void;
  color?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={etiqueta}
      onPress={onPress}
      hitSlop={8}
      className="h-12 w-12 items-center justify-center rounded-full active:bg-stone-200"
    >
      <Icono nombre={icono} color={color} tamano={26} />
    </Pressable>
  );
}

// ---------- Formularios ----------

export function Etiqueta({ children, requerido }: { children: ReactNode; requerido?: boolean }) {
  return (
    <Text className="text-base font-semibold text-tinta">
      {children}
      {requerido ? <Text className="text-peligro"> *</Text> : null}
    </Text>
  );
}

export function MensajeError({ mensaje }: { mensaje?: string }) {
  if (!mensaje) return null;
  return (
    <Text accessibilityRole="alert" className="text-sm font-semibold text-peligro">
      {mensaje}
    </Text>
  );
}

export function Campo({
  etiqueta,
  error,
  requerido,
  ayuda,
  className = '',
  ...props
}: { etiqueta: string; error?: string; requerido?: boolean; ayuda?: string; className?: string } & TextInputProps) {
  return (
    <View className="gap-1.5">
      <Etiqueta requerido={requerido}>{etiqueta}</Etiqueta>
      <TextInput
        accessibilityLabel={etiqueta}
        placeholderTextColor="#78716c"
        className={`min-h-14 rounded-xl border-2 bg-white px-4 text-lg text-tinta ${error ? 'border-peligro' : 'border-stone-400 focus:border-campo-600'} ${className}`}
        {...props}
      />
      {ayuda && !error ? <Secundario>{ayuda}</Secundario> : null}
      <MensajeError mensaje={error} />
    </View>
  );
}

export interface Opcion<T extends string> {
  valor: T;
  etiqueta: string;
  detalle?: string;
  icono?: NombreIcono;
}

/** Selector por botones grandes: evita escribir y funciona con catálogos precargados (RNF-07). */
export function Opciones<T extends string>({
  etiqueta,
  opciones,
  valor,
  onCambiar,
  error,
  requerido,
  columnas = 2,
}: {
  etiqueta?: string;
  opciones: Opcion<T>[];
  valor: T | null | undefined;
  onCambiar: (v: T) => void;
  error?: string;
  requerido?: boolean;
  columnas?: 1 | 2 | 3;
}) {
  const ancho = columnas === 1 ? 'w-full' : columnas === 2 ? 'w-[48.5%]' : 'w-[31.5%]';
  return (
    <View className="gap-1.5">
      {etiqueta ? <Etiqueta requerido={requerido}>{etiqueta}</Etiqueta> : null}
      <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
        {opciones.map((o) => {
          const activo = o.valor === valor;
          return (
            <Pressable
              key={o.valor}
              accessibilityRole="radio"
              accessibilityState={{ checked: activo }}
              onPress={() => onCambiar(o.valor)}
              className={`${ancho} min-h-14 flex-row items-center gap-2 rounded-xl border-2 px-3 py-2 ${
                activo ? 'border-campo-700 bg-campo-700' : 'border-stone-300 bg-white active:bg-campo-50'
              }`}
            >
              {o.icono ? <Icono nombre={o.icono} color={activo ? '#fff' : '#1a440b'} /> : null}
              <View className="flex-1">
                <Text numberOfLines={2} className={`text-base font-semibold ${activo ? 'text-white' : 'text-tinta'}`}>
                  {o.etiqueta}
                </Text>
                {o.detalle ? (
                  <Text numberOfLines={1} className={`text-xs ${activo ? 'text-campo-100' : 'text-stone-600'}`}>
                    {o.detalle}
                  </Text>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      <MensajeError mensaje={error} />
    </View>
  );
}

const dosN = (n: number) => String(n).padStart(2, '0');
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

function textoFechaHora(ms: number): string {
  const d = new Date(ms);
  return `${DIAS[d.getDay()]} ${dosN(d.getDate())}/${dosN(d.getMonth() + 1)}/${d.getFullYear()} · ${dosN(d.getHours())}:${dosN(d.getMinutes())}`;
}

/** Mueve el instante `minutos` sin pasar nunca de la hora actual. */
function desplazar(valor: number | null, minutos: number): number {
  const ahora = Date.now();
  return Math.min((valor ?? ahora) + minutos * 60_000, ahora);
}

const AJUSTES: { etiqueta: string; minutos: number }[] = [
  { etiqueta: '−1 día', minutos: -1440 },
  { etiqueta: '−1 h', minutos: -60 },
  { etiqueta: '−15 min', minutos: -15 },
  { etiqueta: '−5 min', minutos: -5 },
  { etiqueta: '+5 min', minutos: 5 },
  { etiqueta: '+15 min', minutos: 15 },
  { etiqueta: '+1 h', minutos: 60 },
  { etiqueta: '+1 día', minutos: 1440 },
];

/**
 * Selector de fecha y hora exacta, sin dependencias nativas. `valor` es un instante (ms) o `null`:
 * con `vacio="ahora"` null significa «la hora exacta al guardar»; con `vacio="sin-dato"`, «sin dato».
 * Nunca permite instantes futuros.
 */
export function SelectorFechaHora({
  etiqueta,
  valor,
  onCambiar,
  vacio = 'ahora',
  error,
  requerido,
}: {
  etiqueta: string;
  valor: number | null;
  onCambiar: (v: number | null) => void;
  vacio?: 'ahora' | 'sin-dato';
  error?: string;
  requerido?: boolean;
}) {
  const ajustar = (minutos: number) => onCambiar(desplazar(valor, minutos));
  const texto =
    valor != null ? textoFechaHora(valor) : vacio === 'ahora' ? 'Ahora (hora exacta al guardar)' : 'Sin dato';
  return (
    <View className="gap-1.5">
      <Etiqueta requerido={requerido}>{etiqueta}</Etiqueta>
      <View className="rounded-xl border-2 border-stone-300 bg-white p-3 gap-2">
        <Text className="text-lg font-bold text-tinta">{texto}</Text>
        <View className="flex-row flex-wrap gap-2">
          {AJUSTES.map((a) => (
            <Pressable
              key={a.etiqueta}
              accessibilityRole="button"
              accessibilityLabel={`${etiqueta}: ${a.etiqueta}`}
              onPress={() => ajustar(a.minutos)}
              className="min-h-11 min-w-[22%] items-center justify-center rounded-lg bg-stone-100 px-2 active:bg-campo-100"
            >
              <Text className="text-sm font-semibold text-campo-900">{a.etiqueta}</Text>
            </Pressable>
          ))}
        </View>
        <View className="flex-row gap-2">
          <Pressable
            accessibilityRole="button"
            onPress={() => onCambiar(desplazar(null, 0))}
            className="min-h-11 flex-1 items-center justify-center rounded-lg bg-campo-700 active:bg-campo-800"
          >
            <Text className="text-sm font-semibold text-white">Ahora</Text>
          </Pressable>
          {vacio === 'sin-dato' ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => onCambiar(null)}
              className="min-h-11 flex-1 items-center justify-center rounded-lg bg-stone-200 active:bg-stone-300"
            >
              <Text className="text-sm font-semibold text-stone-800">Sin dato</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      <MensajeError mensaje={error} />
    </View>
  );
}

// ---------- Estado ----------

const TONOS = {
  neutro: 'bg-stone-200 text-stone-800',
  exito: 'bg-campo-100 text-campo-900',
  alerta: 'bg-amber-100 text-amber-900',
  peligro: 'bg-red-100 text-red-900',
  info: 'bg-blue-100 text-blue-900',
} as const;
export type Tono = keyof typeof TONOS;

export function Insignia({ texto, tono = 'neutro', icono }: { texto: string; tono?: Tono; icono?: NombreIcono }) {
  const [fondo, color] = TONOS[tono].split(' ');
  return (
    <View className={`flex-row items-center gap-1 self-start rounded-full px-2.5 py-1 ${fondo}`}>
      {icono ? <Icono nombre={icono} tamano={14} /> : null}
      <Text className={`text-xs font-bold uppercase ${color}`}>{texto}</Text>
    </View>
  );
}

export function Aviso({
  tono = 'info',
  titulo,
  children,
  icono,
}: {
  tono?: Exclude<Tono, 'neutro' | 'exito'> | 'exito';
  titulo?: string;
  children?: ReactNode;
  icono?: NombreIcono;
}) {
  const estilos = {
    info: { caja: 'border-info bg-blue-50', icono: 'information' as NombreIcono, color: '#1d4ed8' },
    alerta: { caja: 'border-alerta bg-amber-50', icono: 'alert' as NombreIcono, color: '#b45309' },
    peligro: { caja: 'border-peligro bg-red-50', icono: 'alert-octagon' as NombreIcono, color: '#b91c1c' },
    exito: { caja: 'border-campo-600 bg-campo-50', icono: 'check-circle' as NombreIcono, color: '#2f7414' },
  }[tono];
  return (
    <View accessibilityRole="alert" className={`flex-row gap-3 rounded-xl border-l-4 p-3 ${estilos.caja}`}>
      <Icono nombre={icono ?? estilos.icono} color={estilos.color} />
      <View className="flex-1 gap-1">
        {titulo ? <Text className="text-base font-bold text-tinta">{titulo}</Text> : null}
        {typeof children === 'string' ? <Text className="text-base text-stone-800">{children}</Text> : children}
      </View>
    </View>
  );
}

export function Cargando({ texto = 'Cargando…' }: { texto?: string }) {
  return (
    <View className="flex-1 items-center justify-center gap-3 p-8">
      <ActivityIndicator size="large" color="#2f7414" />
      <Texto>{texto}</Texto>
    </View>
  );
}

export function Vacio({ icono, titulo, texto, children }: { icono: NombreIcono; titulo: string; texto?: string; children?: ReactNode }) {
  return (
    <View className="items-center gap-2 px-6 py-12">
      <Icono nombre={icono} tamano={56} color="#a8a29e" />
      <Subtitulo className="text-center">{titulo}</Subtitulo>
      {texto ? <Texto className="text-center text-stone-600">{texto}</Texto> : null}
      {children}
    </View>
  );
}
