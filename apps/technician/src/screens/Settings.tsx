import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { ApiError, api } from '../api';
import { appVersion, serverHost } from '../config';
import type { Role, User } from '../types';
import { c, t } from '../theme';
import { Button, ErrorText, LargeTitle, NavBar, Row, Screen, Section, Spinner } from '../ui';

const roles: [Role, string][] = [
  ['customer', 'Khách hàng'], ['technician', 'Kỹ thuật viên'], ['staff', 'Điều phối'],
  ['warehouse', 'Kho'], ['admin', 'Quản trị'],
];

export function Settings({ user, onBack, onLogout, onSessionChange }: {
  user: User; onBack: () => void; onLogout: () => void; onSessionChange: (token: string, user: User) => void;
}) {
  const [demoLogin, setDemoLogin] = useState<boolean | null>(null);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api.health().then(({ devLogin }) => { if (active) setDemoLogin(devLogin); })
      .catch((e: unknown) => { if (active) setError(e instanceof ApiError ? e.message : 'Không kiểm tra được cấu hình máy chủ'); })
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, []);

  const switchRole = async (role: Role) => {
    if (!demoLogin || !user.email || role === user.role || busy) return;
    setBusy(true); setError(null);
    try {
      const session = await api.devLogin(user.email, role);
      onSessionChange(session.token, session.user);
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Không đổi được vai trò demo'); }
    finally { setBusy(false); }
  };

  return (
    <Screen>
      <NavBar back="Ứng dụng" onBack={onBack} />
      <LargeTitle>Cài đặt</LargeTitle>
      <Section title="Tài khoản">
        <Row label="Tên" value={user.displayName || 'Chưa cập nhật'} />
        <Row label="Email" value={user.email ?? 'Không có'} />
        <Row label="Vai trò do máy chủ cấp" value={roles.find(([id]) => id === user.role)?.[1] ?? user.role} />
      </Section>
      <Section title="Chuyển vai trò demo" footer="Chỉ hoạt động khi máy chủ bật ALLOW_DEV_LOGIN. Máy chủ production phải tắt tùy chọn này; quyền thật luôn do backend quyết định.">
        {checking ? <Spinner label="Đang kiểm tra máy chủ..." /> : demoLogin ? <>
          {!user.email ? <ErrorText text="Tài khoản này không có email nên không thể chuyển vai trò demo." /> : null}
          {roles.map(([role, label]) => (
            <Row key={role} label={label} value={user.role === role ? 'Đang dùng' : undefined}
              onPress={role !== user.role && user.email && !busy ? () => { void switchRole(role); } : undefined}
              chevron={role !== user.role} />
          ))}
        </> : <Text style={[t.subhead, { color: c.secondary, padding: 14 }]}>Máy chủ không bật đăng nhập demo; không thể tự chọn quyền.</Text>}
      </Section>
      <ErrorText text={error} />
      <Section title="Ứng dụng">
        <Row label="Phiên bản" value={appVersion} />
        <Row label="Máy chủ" value={serverHost} />
      </Section>
      <View style={{ marginTop: 24 }}>
        <Button label="Đăng xuất" tone="destructive" onPress={onLogout} />
      </View>
    </Screen>
  );
}
