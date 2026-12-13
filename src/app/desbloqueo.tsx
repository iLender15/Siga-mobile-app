import { useEffect } from 'react';
import { Text, View } from 'react-native';

import { Boton, Icono, PantallaSegura } from '@/components/ui';
import { useAuth } from '@/stores/auth';

/** Bloqueo biométrico opcional al reabrir la app con una sesión guardada. */
export default function Desbloqueo() {
  const { desbloquear, salir, sesion } = useAuth();

  useEffect(() => {
    void desbloquear();
  }, [desbloquear]);

  return (
    <PantallaSegura>
      <View className="flex-1 items-center justify-center gap-6 p-6">
        <Icono nombre="fingerprint" tamano={80} color="#dcefd0" />
        <Text className="text-center text-2xl font-bold text-white">Hola, {sesion?.nombre}</Text>
        <Text className="text-center text-base text-campo-100">Confirmá tu identidad para continuar.</Text>
        <Boton titulo="Desbloquear" icono="lock-open-variant" onPress={() => void desbloquear()} className="w-full" />
        <Boton titulo="Ingresar con otra cuenta" variante="fantasma" onPress={() => void salir()} className="w-full bg-white" />
      </View>
    </PantallaSegura>
  );
}
