import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requestForegroundPermissionsAsync: vi.fn(),
  getCurrentPositionAsync: vi.fn(),
  requestBackgroundPermissionsAsync: vi.fn(),
  hasStartedLocationUpdatesAsync: vi.fn(),
  startLocationUpdatesAsync: vi.fn(),
  defineTask: vi.fn(),
}));

vi.mock('expo-location', () => ({
  Accuracy: { High: 1 },
  ActivityType: { AutomotiveNavigation: 1 },
  requestForegroundPermissionsAsync: mocks.requestForegroundPermissionsAsync,
  getCurrentPositionAsync: mocks.getCurrentPositionAsync,
  requestBackgroundPermissionsAsync: mocks.requestBackgroundPermissionsAsync,
  hasStartedLocationUpdatesAsync: mocks.hasStartedLocationUpdatesAsync,
  startLocationUpdatesAsync: mocks.startLocationUpdatesAsync,
}));
vi.mock('expo-task-manager', () => ({ defineTask: mocks.defineTask }));
vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn(async () => null), setItemAsync: vi.fn(async () => {}), deleteItemAsync: vi.fn(async () => {}),
}));
vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '1.0.0' } } }));

import { api } from '../src/api';
import { distanceMeters } from '../src/geo';
import { currentPositionResult, startTracking } from '../src/tracking';

describe('demo GPS fallback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(api, 'health').mockResolvedValue({ ok: true, devLogin: true });
    mocks.requestForegroundPermissionsAsync.mockResolvedValue({ granted: false });
  });

  test('uses a random Ho Chi Minh City point only when the backend explicitly enables demo login', async () => {
    const result = await currentPositionResult();
    expect(result.source).toBe('demo');
    expect(result.coords).not.toBeNull();
    if (result.coords) {
      expect(result.coords.latitude).toBeGreaterThanOrEqual(10.731);
      expect(result.coords.latitude).toBeLessThanOrEqual(10.853);
      expect(result.coords.longitude).toBeGreaterThanOrEqual(106.601);
      expect(result.coords.longitude).toBeLessThanOrEqual(106.775);
    }
  });

  test('keeps production blocked when GPS permission is denied', async () => {
    vi.spyOn(api, 'health').mockResolvedValue({ ok: true, devLogin: false });
    await expect(currentPositionResult()).resolves.toMatchObject({
      coords: null, source: 'unavailable', message: expect.stringContaining('quyền'),
    });
  });

  test('keeps a technician demo point within 50 metres of the assigned job', async () => {
    const job = { latitude: 10.77, longitude: 106.69 };
    const result = await currentPositionResult(job);
    expect(result.source).toBe('demo');
    if (result.coords) expect(distanceMeters(job, result.coords)).toBeLessThan(50);
  });

  test('does not replace an available GPS fix with a demo coordinate', async () => {
    mocks.requestForegroundPermissionsAsync.mockResolvedValue({ granted: true });
    mocks.getCurrentPositionAsync.mockResolvedValue({ coords: { latitude: 1, longitude: 2 } });
    await expect(currentPositionResult()).resolves.toEqual({ coords: { latitude: 1, longitude: 2 }, source: 'gps' });
    expect(api.health).not.toHaveBeenCalled();
  });

  test('allows technician tracking in demo without prompting again after denied permission', async () => {
    await expect(startTracking()).resolves.toBe('demo');
  });
});
