import { describe, expect, it } from 'vitest';
import { addDays, ymd } from './parser';
import { clockDigits, collectAlerts, greetingFor, msToNextMinute, summaryLine, todaySummary } from './dashboard';
import type { Task } from './tasks';
import type { Project } from './projects';

const day = (n: number) => ymd(addDays(new Date(), n));
const task = (id: string, offset: number, extra: Partial<Task> = {}): Task =>
  ({ id, title: id, date: day(offset), start: null, end: null, priority: false, done: false, ...extra });
const project = (id: string, offset: number | null): Project =>
  ({ id, name: id, kind: 'project', color: 'teal', due: offset == null ? null : day(offset) });

describe('todaySummary', () => {
  it('นับเฉพาะงานวันนี้ และแยกงานค้างจากวันก่อน', () => {
    const s = todaySummary([task('a', 0, { done: true }), task('b', 0), task('c', 1), task('d', -2)]);
    expect(s).toMatchObject({ total: 2, done: 1, open: 1, pct: 50, overdue: 1 });
  });
  it('ไม่มีงานวันนี้ได้ 0%', () => {
    expect(todaySummary([]).pct).toBe(0);
  });
});

describe('summaryLine', () => {
  it('บอกเมื่อวันนี้ไม่เหลืองาน', () => {
    expect(summaryLine(todaySummary([]))).toBe('วันนี้ไม่มี task แล้ว!');
  });
});

describe('greetingFor', () => {
  it('เปลี่ยนตามช่วงเวลา', () => {
    expect(greetingFor(8)).toContain('เช้า');
    expect(greetingFor(13)).toContain('บ่าย');
    expect(greetingFor(18)).toContain('เย็น');
    expect(greetingFor(2)).toContain('ดึก');
  });
});

describe('นาฬิกา', () => {
  it('เติมศูนย์ให้ครบ 4 หลักแบบ 24 ชั่วโมง', () => {
    expect(clockDigits(new Date(2026, 10, 10, 9, 5))).toEqual(['0', '9', '0', '5']);
    expect(clockDigits(new Date(2026, 10, 10, 21, 30))).toEqual(['2', '1', '3', '0']);
  });
  it('นับเวลาถึงต้นนาทีถัดไป', () => {
    expect(msToNextMinute(new Date(2026, 10, 10, 9, 5, 0, 0))).toBe(60_000);
    expect(msToNextMinute(new Date(2026, 10, 10, 9, 5, 59, 500))).toBe(500);
  });
});

describe('collectAlerts', () => {
  it('เตือนงานเลยกำหนดก่อน แล้วงานด่วนใกล้กำหนด แล้วโปรเจกต์', () => {
    const alerts = collectAlerts(
      [task('urgent', 2, { priority: true }), task('late', -1)],
      [project('soon', 5)],
    );
    expect(alerts.map((a) => a.id)).toEqual(['late', 'urgent', 'soon']);
  });
  it('ไม่เตือนงานที่เสร็จแล้ว งานไม่ด่วน หรือโปรเจกต์ที่ยังอีกนาน', () => {
    const alerts = collectAlerts(
      [task('done', -1, { done: true }), task('normal', 1), task('far', 10, { priority: true })],
      [project('far', 30), project('none', null)],
    );
    expect(alerts).toEqual([]);
  });
  it('งานที่มีเดดไลน์เตือนตามเดดไลน์ ไม่ใช่วันที่ลงตาราง', () => {
    const alerts = collectAlerts([
      task('due-soon', -5, { due: day(2) }),
      task('due-far', -5, { due: day(10) }),
      task('due-late', 1, { due: day(-1) }),
    ], []);
    expect(alerts.map((a) => [a.id, a.kind])).toEqual([['due-late', 'overdue'], ['due-soon', 'deadline']]);
    expect(alerts[1].label).toContain('เดดไลน์');
  });
  it('ไม่นับงานที่ยังไม่ถึงเดดไลน์ว่าค้าง แม้วันที่ลงตารางผ่านไปแล้ว', () => {
    expect(todaySummary([task('a', -3, { due: day(2) }), task('b', -3)]).overdue).toBe(1);
  });
  it('ที่เลยกำหนดเรียงจากเลยนานสุด รวมโปรเจกต์ วันเดียวกันงานติดดาวขึ้นก่อน', () => {
    const alerts = collectAlerts(
      [task('late1', -1), task('late5', -5), task('late3', -3), task('late3star', -3, { priority: true }), task('urgent', 1, { priority: true }), task('proj-open', 10, { projectId: 'proj' })],
      [project('proj', -4)],
    );
    expect(alerts.map((a) => a.id)).toEqual(['late5', 'proj', 'late3star', 'late3', 'late1', 'urgent']);
    expect(alerts.find((a) => a.id === 'late3star')?.priority).toBe(true);
  });
  it('ไม่เตือนโปรเจกต์ที่เลยกำหนดแล้วแต่ไม่มีงานค้าง', () => {
    expect(collectAlerts([], [project('old', -3)])).toEqual([]);
  });
});
