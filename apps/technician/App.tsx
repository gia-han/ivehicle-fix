import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { api, setOnUnauthorized, setToken } from './src/api';
import { Jobs } from './src/screens/Jobs';
import { JobDetailScreen } from './src/screens/JobDetail';
import { Login } from './src/screens/Login';
import { CustomerWorkspace } from './src/screens/CustomerWorkspace';
import { GarageWorkspace } from './src/screens/GarageWorkspace';
import { Settings } from './src/screens/Settings';
import { clearToken, loadToken, saveToken } from './src/storage';
import type { User } from './src/types';
import { c, t } from './src/theme';
import { configProblem } from './src/config';
import { ErrorBoundary } from './src/ErrorBoundary';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<User | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const registeredPushToken = useRef<string | null>(null);

  const logout = useCallback(() => {
    if (registeredPushToken.current) {
      void api.unregisterPushDevice(registeredPushToken.current);
      registeredPushToken.current = null;
    }
    setToken(null); setMe(null); setOpenId(null); setSettingsOpen(false);
    void clearToken();
  }, []);

  const signedIn = useCallback((token: string, user: User) => {
    setToken(token); void saveToken(token); setMe(user); setOpenId(null); setSettingsOpen(false);
  }, []);

  useEffect(() => {
    setOnUnauthorized(logout);
    (async () => {
      const t = await loadToken();
      if (t) {
        setToken(t);
        try { setMe(await api.me()); } catch { /* 401 đã gọi logout; mất mạng thì về màn đăng nhập */ }
      }
      setReady(true);
    })();
  }, [logout]);

  useEffect(() => {
    if (!me || Platform.OS !== 'ios') return;
    let active = true;
    const register = async (rawToken: string) => {
      const token = rawToken.toLowerCase();
      if (!/^[0-9a-f]{64,200}$/.test(token)) return;
      await api.registerPushDevice(token, __DEV__ ? 'sandbox' : 'production');
      if (active) registeredPushToken.current = token;
    };
    const requestPermissionAndRegister = async () => {
      let permission = await Notifications.getPermissionsAsync();
      if (!permission.granted) permission = await Notifications.requestPermissionsAsync();
      if (!active || !permission.granted) return;
      const deviceToken = await Notifications.getDevicePushTokenAsync();
      if (active) await register(deviceToken.data);
    };
    void requestPermissionAndRegister().catch((error: unknown) => {
      if (__DEV__) console.warn('APNs registration failed', error);
    });
    const tokenListener = Notifications.addPushTokenListener(({ data }) => {
      void register(data).catch((error: unknown) => {
        if (__DEV__) console.warn('APNs token refresh failed', error);
      });
    });
    return () => { active = false; tokenListener.remove(); };
  }, [me]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const style = document.createElement('style');
    style.dataset.ivehicleLayout = 'true';
    style.textContent = `
      *, *::before, *::after { box-sizing: border-box; scrollbar-width: none; -ms-overflow-style: none; }
      *::-webkit-scrollbar { display: none; width: 0; height: 0; }
      html, body, #root { width: 100%; min-height: 100%; margin: 0; }
      body { overflow-x: hidden; }
    `;
    document.head.appendChild(style);
    return () => style.remove();
  }, []);

  const problem = configProblem();
  if (problem) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg as string, padding: 24, justifyContent: 'center', gap: 8 }}>
        <Text accessibilityRole="header" style={[t.title, { color: c.label }]}>Chưa kết nối được máy chủ</Text>
        <Text style={[t.body, { color: c.secondary }]}>{problem} Liên hệ quản trị viên gara để cài bản đúng.</Text>
      </View>
    );
  }
  if (!ready) return <View style={{ flex: 1, backgroundColor: c.bg }} />;
  return (
    <ErrorBoundary>
    <SafeAreaProvider>
      <StatusBar style="auto" />
      {!me ? (
        <Login onLogin={signedIn} />
      ) : settingsOpen ? (
        <Settings user={me} onBack={() => setSettingsOpen(false)} onLogout={logout} onSessionChange={signedIn} />
      ) : me.role === 'customer' ? (
        <CustomerWorkspace user={me} onSettings={() => setSettingsOpen(true)} />
      ) : me.role === 'technician' && openId ? (
        <JobDetailScreen id={openId} onBack={() => setOpenId(null)} />
      ) : me.role === 'technician' ? (
        <Jobs onOpen={setOpenId} onSettings={() => setSettingsOpen(true)} />
      ) : (
        <GarageWorkspace user={me} onSettings={() => setSettingsOpen(true)} />
      )}
    </SafeAreaProvider>
    </ErrorBoundary>
  );
}
