import type { Branch, OpeningInterval, WeeklyHours } from './types';

const vietnamOffsetMs = 7 * 60 * 60 * 1000;

function calendarDate(value: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return undefined;
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText), month = Number(monthText), day = Number(dayText);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : undefined;
}

function intervalsForDate(hours: WeeklyHours, day: number): OpeningInterval[] {
  const current = hours[day] ?? [], previous = hours[(day + 6) % 7] ?? [];
  return [
    ...current.map(([open, close]): OpeningInterval => open < close ? [open, close] : [open, 1440]),
    ...previous.filter(([open, close]) => open > close && close > 0).map(([, close]): OpeningInterval => [0, close]),
  ].sort((a, b) => a[0] - b[0]);
}

function branchOpenAt(hours: WeeklyHours, instant: Date): boolean {
  const local = new Date(instant.getTime() + vietnamOffsetMs);
  const day = local.getUTCDay(), minute = local.getUTCHours() * 60 + local.getUTCMinutes();
  return intervalsForDate(hours, day).some(([open, close]) => minute >= open && minute < close);
}

export function bookingHoursForDate(hours: WeeklyHours, dateText: string): number[] {
  const date = calendarDate(dateText);
  if (!date) return [];
  return Array.from({ length: 24 }, (_, hour) => hour).filter((hour) =>
    branchOpenAt(hours, new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), hour - 7))));
}

export function hoursLabelForDate(hours: WeeklyHours, dateText: string): string {
  const date = calendarDate(dateText);
  if (!date) return 'Chọn ngày hợp lệ';
  const intervals = intervalsForDate(hours, date.getUTCDay());
  if (!intervals.length) return 'Đóng cửa';
  if (intervals.length === 1 && intervals[0]![0] === 0 && intervals[0]![1] === 1440) return '24/24';
  const clock = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
  return intervals.map(([open, close]) => `${clock(open)}–${clock(close)}`).join(', ');
}

export function bookingHoursForBranch(branch: Branch | undefined, dateText: string): number[] {
  return branch ? bookingHoursForDate(branch.weeklyHours, dateText) : [];
}
