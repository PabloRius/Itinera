import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from 'react-native';

import { useAuth } from '@/lib/auth';
import { Button, T } from '@/ui/primitives';
import { errorText } from '@/lib/errors';
import { color, radius, space } from '@/ui/theme';

/** Entrada sin contraseña: correo → código de 6 dígitos. Solo para personas invitadas. */
export default function SignInScreen() {
  const { sendCode, verifyCode } = useAuth();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.box}>
        <T v="label" style={{ color: color.accent }}>
          Itinera
        </T>
        <T v="hero">Todos vuestros viajes, en un mapa.</T>

        {step === 'email' ? (
          <>
            <T v="small">Escribe tu correo y te mandamos un código para entrar. No hace falta contraseña.</T>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              placeholder="tu@correo.com"
              placeholderTextColor={color.inkFaint}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              inputMode="email"
              onSubmitEditing={() => run(async () => (await sendCode(email), setStep('code')))}
            />
            <Button
              label="Enviarme el código"
              busy={busy}
              disabled={!email.includes('@')}
              onPress={() => run(async () => (await sendCode(email), setStep('code')))}
            />
          </>
        ) : (
          <>
            <T v="small">Te hemos enviado un código a {email}. Puede tardar un minuto; mira también en «Spam».</T>
            <TextInput
              style={[styles.input, styles.code]}
              value={code}
              onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
              placeholderTextColor={color.line}
              keyboardType="number-pad"
              inputMode="numeric"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              maxLength={6}
              onSubmitEditing={() => run(() => verifyCode(email, code))}
            />
            <Button label="Entrar" busy={busy} disabled={code.length !== 6} onPress={() => run(() => verifyCode(email, code))} />
            <Button label="Usar otro correo" kind="quiet" onPress={() => (setStep('email'), setCode(''))} />
          </>
        )}
        {error && (
          <T v="small" style={{ color: color.danger }}>
            {error}
          </T>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

function friendly(e: unknown): string {
  const msg = errorText(e);
  if (/signups not allowed|not found|user not found/i.test(msg)) return 'Este correo no tiene acceso todavía. Pide una invitación.';
  if (/expired|invalid/i.test(msg)) return 'El código no es correcto o ha caducado. Pide otro.';
  if (/rate limit|too many/i.test(msg)) return 'Demasiados intentos. Espera unos minutos y vuelve a probar.';
  return msg;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.paper, justifyContent: 'center', padding: space.xl },
  box: { width: '100%', maxWidth: 440, alignSelf: 'center', gap: space.lg },
  input: {
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    fontSize: 19,
    color: color.ink,
  },
  code: { fontSize: 30, letterSpacing: 12, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
