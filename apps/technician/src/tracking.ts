import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { api, authHeaders, setToken } from './api';
import { sendOrQueue } from './offline';
import { loadToken } from './storage';

export const LOCATION_TASK = 'ivehicle-tech-location';
export type LocationResult =
  | { coords: { latitude: number; longitude: number }; source: 'gps' | 'demo' }
  | { coords: null; source: 'unavailable'; message: string };
const demoCenters = [
  { latitude: 10.7340, longitude: 106.7215 }, { latitude: 10.7726, longitude: 106.6680 },
  { latitude: 10.7652, longitude: 106.6039 }, { latitude: 10.7995, longitude: 106.6804 },
  { latitude: 10.8500, longitude: 106.7718 },
];

function randomDemoPosition(near?: { latitude: number; longitude: number }) {
  const center = near ?? demoCenters[Math.floor(Math.random() * demoCenters.length)]!;
  const radius = near ? 0.00035 : 0.006;
  return {
    latitude: center.latitude + (Math.random() - 0.5) * radius,
    longitude: center.longitude + (Math.random() - 0.5) * radius,
  };
}

async function demoLoginEnabled() {
  try { return (await api.health()).devLogin; }
  catch { return false; }
}

// Định nghĩa ở phạm vi module (index.ts import file này) để iOS/Android gọi được khi mở app ở nền chỉ để giao vị trí.
// Callback phải xong nhanh (iOS cho khoảng 30 giây): chỉ gửi điểm mới nhất; mất mạng thì xếp hàng.
if (Platform.OS !== 'web') {
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
    const last = data?.locations?.at(-1);
    if (error || !last) return;
    if (!authHeaders().authorization) { const saved = await loadToken(); if (!saved) return; setToken(saved); }
    try { await sendOrQueue({ kind: 'location', at: { latitude: last.coords.latitude, longitude: last.coords.longitude } }); } catch { /* chưa được gán xe… lần sau gửi lại */ }
  });
}

export type TrackingMode = 'background' | 'foreground' | 'demo' | 'denied';

/**
 * Xin quyền hai bước (khi dùng app, rồi "Luôn cho phép") và bật gửi vị trí nền.
 * Không có quyền nền, hoặc chạy trong Expo Go (iOS không hỗ trợ vị trí nền ở đó), thì trả 'foreground': màn hình tự gửi khi đang mở.
 */
export async function startTracking(): Promise<TrackingMode> {
  let foreground: Location.PermissionResponse;
  try { foreground = await Location.requestForegroundPermissionsAsync(); }
  catch { return await demoLoginEnabled() ? 'demo' : 'denied'; }
  if (!foreground.granted) return await demoLoginEnabled() ? 'demo' : 'denied';
  if (Platform.OS === 'web') return 'foreground';
  try {
    const background = await Location.requestBackgroundPermissionsAsync();
    if (!background.granted) return 'foreground';
    if (!(await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK))) {
      // shortcut: tần suất theo đặc tả (10 s hoặc 20 m), chưa đo pin thực tế; chỉnh sau khi chạy thử trên máy thật.
      await Location.startLocationUpdatesAsync(LOCATION_TASK, {
        accuracy: Location.Accuracy.High, timeInterval: 10_000, distanceInterval: 20,
        activityType: Location.ActivityType.AutomotiveNavigation, pausesUpdatesAutomatically: false,
        showsBackgroundLocationIndicator: true,
        foregroundService: { notificationTitle: 'iVehicle', notificationBody: 'Đang chia sẻ vị trí cho nhiệm vụ cứu hộ' },
      });
    }
    return 'background';
  } catch {
    return 'foreground';
  }
}

export async function stopTracking() {
  if (Platform.OS === 'web') return;
  try { if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) await Location.stopLocationUpdatesAsync(LOCATION_TASK); } catch { /* chưa bật */ }
}

/** Location fallback is restricted to the backend's explicit dev-login mode. */
export async function currentPositionResult(near?: { latitude: number; longitude: number }): Promise<LocationResult> {
  let locationDenied = false;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) {
      locationDenied = true;
    } else {
      const position = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
        new Promise<null>((resolve) => { timeout = setTimeout(() => resolve(null), 8000); }),
      ]);
      if (position) return { coords: { latitude: position.coords.latitude, longitude: position.coords.longitude }, source: 'gps' };
    }
  } catch {
    locationDenied = true;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
  if (await demoLoginEnabled()) return { coords: randomDemoPosition(near), source: 'demo' };
  return {
    coords: null, source: 'unavailable',
    message: locationDenied
      ? 'Chưa có quyền hoặc tín hiệu GPS. Hãy bật quyền Vị trí trong cài đặt thiết bị.'
      : 'Không lấy được vị trí hiện tại. Thử lại ở nơi có tín hiệu GPS.',
  };
}

/** Vị trí cho các luồng cũ; khi không có GPS, chỉ trả tọa độ demo nếu backend bật dev login. */
export async function currentPosition(near?: { latitude: number; longitude: number }): Promise<{ latitude: number; longitude: number } | null> {
  return (await currentPositionResult(near)).coords;
}
