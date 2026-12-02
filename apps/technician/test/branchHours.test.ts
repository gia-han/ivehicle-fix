import { describe, expect, test } from 'vitest';
import { bookingHoursForDate, hoursLabelForDate } from '../src/branchHours';
import type { WeeklyHours } from '../src/types';

describe('garage booking hours', () => {
test('availability reflects 24/24 garages and closed weekdays', () => {
  const allDay: WeeklyHours = Array.from({ length: 7 }, () => [[0, 1440]]);
  expect(bookingHoursForDate(allDay, '2026-10-14')).toEqual(Array.from({ length: 24 }, (_, hour) => hour));
  expect(hoursLabelForDate(allDay, '2026-10-14')).toBe('24/24');

  const mondayToSaturday: WeeklyHours = Array.from({ length: 7 }, (_, day) => day === 0 ? [] : [[480, 1080]]);
  expect(bookingHoursForDate(mondayToSaturday, '2026-10-18')).toEqual([]);
  expect(bookingHoursForDate(mondayToSaturday, '2026-10-19')).toEqual(Array.from({ length: 10 }, (_, index) => index + 8));
});

test('availability carries overnight hours into the following day', () => {
  const hours: WeeklyHours = Array.from({ length: 7 }, () => []);
  hours[3] = [[1320, 360]];
  expect(bookingHoursForDate(hours, '2026-10-14')).toEqual([22, 23]);
  expect(bookingHoursForDate(hours, '2026-10-15')).toEqual([0, 1, 2, 3, 4, 5]);
  expect(hoursLabelForDate(hours, '2026-10-15')).toBe('00:00–06:00');
  expect(bookingHoursForDate(hours, '2026-02-30')).toEqual([]);
});
});
