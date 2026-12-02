import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View, useColorScheme } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import { ApiError, api } from '../api';
import type { Role, User } from '../types';
import { c, t } from '../theme';
import { Button, ErrorText, Field, Screen, Section, haptic } from '../ui';

export function Login({ onLogin }: { onLogin: (token: string, u: User) => void }) {
  // Chỉ để phát triển: EXPO_PUBLIC_DEV_EMAIL / EXPO_PUBLIC_DEV_CODE điền sẵn form.
  const [email, setEmail] = useState(__DEV__ ? process.env.EXPO_PUBLIC_DEV_EMAIL ?? '' : '');
  const [code, setCode] = useState(__DEV__ ? process.env.EXPO_PUBLIC_DEV_CODE ?? '' : '');
  const [devRole, setDevRole] = useState<Role>('technician');
  const [devEnabled, setDevEnabled] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [appleError, setAppleError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const codeRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const colorScheme = useColorScheme();

  useEffect(() => {
    let active = true;
    api.health().then(({ devLogin }) => { if (active) setDevEnabled(devLogin); })
      .catch((e: unknown) => {
        if (active) {
          setDevEnabled(false);
          setHealthError(e instanceof ApiError ? e.message : 'Không kiểm tra được trạng thái máy chủ.');
        }
      });
    if (Platform.OS === 'ios') {
      AppleAuthentication.isAvailableAsync().then((available) => { if (active) setAppleAvailable(available); })
        .catch(() => { if (active) setAppleError('Không kiểm tra được Sign in with Apple trên thiết bị này.'); });
    }
    return () => { active = false; };
  }, []);

  async function submit() {
    if (!email || !code || busy) return;
    setBusy(true); setError(null);
    try {
      const r = await api.login(email, code);
      haptic.success();
      onLogin(r.token, r.user);
    } catch (e) {
      haptic.error();
      setError(e instanceof ApiError ? e.message : 'Không đăng nhập được');
    } finally { setBusy(false); }
  }

  async function submitDemo() {
    if (!devEnabled || !email || busy) return;
    setBusy(true); setError(null);
    try {
      const session = await api.devLogin(email, devRole);
      haptic.success();
      onLogin(session.token, session.user);
    } catch (e) {
      haptic.error();
      setError(e instanceof ApiError ? e.message : 'Không đăng nhập demo được');
    } finally { setBusy(false); }
  }

  async function submitApple() {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      });
      if (!credential.identityToken) throw new Error('Apple không trả về mã xác thực. Hãy thử đăng nhập lại.');
      const displayName = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ');
      const session = await api.appleLogin(credential.identityToken, displayName);
      haptic.success();
      onLogin(session.token, session.user);
    } catch (e) {
      if (typeof e === 'object' && e !== null && 'code' in e && e.code === 'ERR_REQUEST_CANCELED') return;
      haptic.error();
      setError(e instanceof ApiError || e instanceof Error ? e.message : 'Không đăng nhập bằng Apple được');
    } finally { setBusy(false); }
  }

  const demoRoles: [Role, string][] = [
    ['customer', 'Khách'], ['technician', 'KTV'], ['staff', 'Điều phối'], ['warehouse', 'Kho'], ['admin', 'Admin'],
  ];

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <Screen maxWidth={560}>
        <View style={{ paddingTop: 72, paddingBottom: 32 }}>
          <Text accessibilityRole="header" style={[t.largeTitle, { color: c.label }]}>iVehicle</Text>
          <Text style={[t.body, { color: c.secondary, marginTop: 4 }]}>Một ứng dụng cho khách hàng và đội ngũ gara</Text>
        </View>
        {Platform.OS === 'ios' && appleAvailable ? <View style={{ marginBottom: 24 }}>
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
            buttonStyle={colorScheme === 'dark' ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
            cornerRadius={12} style={{ width: '100%', height: 50 }} onPress={() => void submitApple()}
          />
        </View> : null}
        <Text style={[t.headline, { color: c.label, marginBottom: 12 }]}>Đăng nhập đội ngũ gara</Text>
        <Field
          label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false}
          keyboardType="email-address" textContentType="emailAddress" autoComplete="email" returnKeyType="next"
          onSubmitEditing={() => codeRef.current?.focus()}
        />
        <Field
          label="Mã đăng nhập một lần" inputRef={codeRef} value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false}
          textContentType="oneTimeCode" returnKeyType="go" onSubmitEditing={submit}
        />
        <Text style={[t.footnote, { color: c.secondary, marginBottom: 14, marginLeft: 4 }]}>
          Mã do quản trị viên gara cấp, dùng được một lần trong 24 giờ. Nhập sai 5 lần thì mã bị huỷ.
        </Text>
        <ErrorText text={error} />
        <ErrorText text={healthError} />
        <ErrorText text={appleError} />
        <Button label="Đăng nhập" onPress={submit} busy={busy} disabled={!email || !code} />
        {devEnabled ? <Section title="Demo đa vai trò" footer="Chỉ hiện khi máy chủ dev bật ALLOW_DEV_LOGIN. Không dùng trên production.">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12 }}>
            {demoRoles.map(([role, label]) => <Pressable key={role} accessibilityRole="button" accessibilityState={{ selected: devRole === role }}
              onPress={() => setDevRole(role)} style={{ backgroundColor: devRole === role ? c.tintFill : c.field, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 }}>
              <Text style={[t.footnote, { color: devRole === role ? '#fff' : c.label, fontWeight: '600' }]}>{label}</Text>
            </Pressable>)}
          </View>
          <View style={{ paddingHorizontal: 12, paddingBottom: 12 }}>
            <Button label={`Vào demo: ${demoRoles.find(([role]) => role === devRole)?.[1]}`} onPress={() => void submitDemo()} busy={busy} disabled={!email} />
          </View>
        </Section> : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}
