import Constants from 'expo-constants';
import * as LocalAuthentication from 'expo-local-authentication';
import { router } from 'expo-router';
import { Alert, Switch, Text, View } from 'react-native';

import { Boton, Icono, Pantalla, Secundario, Subtitulo, Tarjeta, TarjetaPresionable, type NombreIcono } from '@/components/ui';
import { NOMBRE_ROL } from '@/lib/auth/permisos';
import { API_URL } from '@/lib/config';
import { useAuth } from '@/stores/auth';
import { usePreferencias } from '@/stores/preferencias';
import { useSync } from '@/stores/sync';

function Enlace({ icono, titulo, detalle, ruta }: { icono: NombreIcono; titulo: string; detalle: string; ruta: Parameters<typeof router.push>[0] }) {
  return (
    <TarjetaPresionable className="flex-row items-center gap-3" onPress={() => router.push(ruta)}>
      <Icono nombre={icono} tamano={30} color="#2f7414" />
      <View className="flex-1">
        <Text className="text-lg font-bold text-tinta">{titulo}</Text>
        <Secundario>{detalle}</Secundario>
      </View>
      <Icono nombre="chevron-right" color="#57534e" />
    </TarjetaPresionable>
  );
}

function Interruptor({ titulo, detalle, valor, onCambiar }: { titulo: string; detalle: string; valor: boolean; onCambiar: (v: boolean) => void }) {
  return (
    <View className="flex-row items-center gap-3 py-1">
      <View className="flex-1">
        <Text className="text-base font-semibold text-tinta">{titulo}</Text>
        <Secundario>{detalle}</Secundario>
      </View>
      <Switch value={valor} onValueChange={onCambiar} trackColor={{ true: '#3f8f1f' }} accessibilityLabel={titulo} />
    </View>
  );
}

export default function Mas() {
  const { sesion, capacidades: cap, salir } = useAuth();
  const prefs = usePreferencias();
  const cola = useSync((s) => s.cola);

  const cambiarBiometria = async (activar: boolean) => {
    if (activar) {
      const disponible = (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
      if (!disponible) {
        Alert.alert('No disponible', 'Configurá huella o Face ID en el teléfono primero.');
        return;
      }
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Confirmá para activar el bloqueo' });
      if (!r.success) return;
    }
    prefs.establecer({ biometria: activar });
  };

  const cerrarSesion = () => {
    const pendientes = cola.pendientes + cola.errores;
    Alert.alert(
      'Cerrar sesión',
      pendientes
        ? `Tenés ${pendientes} registro(s) sin enviar. Quedarán guardados en este teléfono y se enviarán cuando vuelvas a ingresar con esta cuenta.`
        : '¿Querés salir de SIGA en este dispositivo?',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Cerrar sesión', style: 'destructive', onPress: () => void salir() },
      ],
    );
  };

  return (
    <Pantalla>
      <Tarjeta>
        <View className="flex-row items-center gap-3">
          <View className="h-14 w-14 items-center justify-center rounded-full bg-campo-100">
            <Icono nombre="account" tamano={32} color="#1a440b" />
          </View>
          <View className="flex-1">
            <Subtitulo>{sesion?.nombre}</Subtitulo>
            <Secundario>{sesion ? NOMBRE_ROL[sesion.rol] : ''}</Secundario>
          </View>
        </View>
      </Tarjeta>

      <View className="gap-3">
        <Enlace icono="cloud-sync-outline" titulo="Sincronización" detalle={`${cola.pendientes} por enviar · ${cola.errores} con error`} ruta="/sincronizacion" />
        {cap.usarDiagnosticoIA ? <Enlace icono="robot-outline" titulo="Asistente IA" detalle="Diagnóstico de plagas, malezas y enfermedades por foto" ruta="/asistente" /> : null}
        {cap.verReportes ? <Enlace icono="chart-box-outline" titulo="Informes" detalle="Las 8 preguntas clave del negocio" ruta="/reportes" /> : null}
        {cap.verEstructura ? <Enlace icono="qrcode-scan" titulo="Escanear código" detalle="QR de potreros e insumos" ruta="/escaner" /> : null}
      </View>

      <Tarjeta>
        <Subtitulo>Preferencias</Subtitulo>
        <Interruptor titulo="Bloqueo con huella / Face ID" detalle="Pedir identificación al abrir la app" valor={prefs.biometria} onCambiar={(v) => void cambiarBiometria(v)} />
        <Interruptor titulo="Sincronizar con datos móviles" detalle="Si está apagado, solo se envía por Wi-Fi" valor={prefs.usarDatosMoviles} onCambiar={(v) => prefs.establecer({ usarDatosMoviles: v })} />
        {cap.usarDiagnosticoIA ? (
          <Interruptor titulo="Sugerencias automáticas de IA" detalle="Analizar la primera foto de cada evento" valor={prefs.iaAutomatica} onCambiar={(v) => prefs.establecer({ iaAutomatica: v })} />
        ) : null}
      </Tarjeta>

      <Boton titulo="Cerrar sesión" icono="logout" variante="peligro" onPress={cerrarSesion} />
      <Secundario className="text-center">
        SIGA Campo v{Constants.expoConfig?.version} · {API_URL.replace(/^https?:\/\//, '')}
      </Secundario>
    </Pantalla>
  );
}
