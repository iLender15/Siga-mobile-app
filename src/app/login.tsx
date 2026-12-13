import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { z } from 'zod';

import { Aviso, Boton, Campo, Icono, PantallaSegura } from '@/components/ui';
import { mensajeDeError } from '@/lib/api/cliente';
import { API_SEGURA } from '@/lib/config';
import { useAuth } from '@/stores/auth';
import { useSync } from '@/stores/sync';

const esquema = z.object({
  email: z.email('Ingresá un correo válido.'),
  password: z.string().min(1, 'Ingresá tu contraseña.'),
});
type Datos = z.infer<typeof esquema>;

export default function Login() {
  const ingresar = useAuth((s) => s.ingresar);
  const enLinea = useSync((s) => s.enLinea);
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Datos>({ resolver: zodResolver(esquema), defaultValues: { email: '', password: '' } });

  const enviar = handleSubmit(async (d) => {
    try {
      await ingresar(d.email, d.password);
    } catch (e) {
      setError('root', { message: mensajeDeError(e) });
    }
  });

  return (
    <PantallaSegura>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
        <ScrollView contentContainerClassName="flex-grow justify-center p-6 gap-6" keyboardShouldPersistTaps="handled">
          <View className="items-center gap-2">
            <View className="h-20 w-20 items-center justify-center rounded-3xl bg-campo-500">
              <Icono nombre="sprout" tamano={48} color="#fff" />
            </View>
            <Text className="text-4xl font-extrabold text-white">SIGA Campo</Text>
            <Text className="text-center text-base text-campo-100">Sistema Integral de Gestión Agrícola</Text>
          </View>

          <View className="gap-4 rounded-3xl bg-white p-5">
            {!enLinea ? (
              <Aviso tono="alerta" titulo="Sin conexión">
                El primer ingreso requiere Internet. Después podrás trabajar sin señal.
              </Aviso>
            ) : null}
            {errors.root?.message ? <Aviso tono="peligro">{errors.root.message}</Aviso> : null}
            <Controller
              control={control}
              name="email"
              render={({ field }) => (
                <Campo
                  etiqueta="Correo electrónico"
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  error={errors.email?.message}
                  autoCapitalize="none"
                  autoComplete="email"
                  keyboardType="email-address"
                  textContentType="username"
                  returnKeyType="next"
                />
              )}
            />
            <Controller
              control={control}
              name="password"
              render={({ field }) => (
                <Campo
                  etiqueta="Contraseña"
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  error={errors.password?.message}
                  secureTextEntry
                  autoComplete="password"
                  textContentType="password"
                  returnKeyType="go"
                  onSubmitEditing={() => void enviar()}
                />
              )}
            />
            <Boton titulo="Ingresar" icono="login" cargando={isSubmitting} deshabilitado={!enLinea} onPress={() => void enviar()} />
          </View>
          {!API_SEGURA && !__DEV__ ? (
            <Aviso tono="peligro">La conexión con el servidor no está cifrada (HTTPS). Contactá al administrador.</Aviso>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </PantallaSegura>
  );
}
