import { describe, expect, it } from 'vitest';
import { calendarChips } from './calendarChips';
import type { Task } from './tasks';
import type { Project } from './projects';

const da: Project = { id: 'p1', name: 'DataAlgo', kind: 'subject', color: 'violet', due: null };
const projects = new Map([[da.id, da]]);
const task = (id: string, extra: Partial<Task>): Task => ({ id, title: id, date: '2026-11-15', start: null, end: null, done: false, ...extra } as Task);

describe('calendarChips', () => {
  it('shows category and subject instead of the task title, merging same-group tasks', () => {
    const chips = calendarChips([
      task('ex01', { projectId: 'p1', category: 'homework' }),
      task('ex02', { projectId: 'p1', category: 'homework', priority: true }),
      task('quiz1', { projectId: 'p1', category: 'quiz' }),
    ], projects);
    expect(chips.map((c) => [c.label, c.tasks.length, c.hot])).toEqual([['การบ้าน DataAlgo', 2, true], ['Quiz DataAlgo', 1, false]]);
  });

  it('reads the category from an old "การบ้าน:" title prefix and falls back to the subject alone', () => {
    const chips = calendarChips([task('การบ้าน: ex00e3', { projectId: 'p1' }), task('อ่านสไลด์', { projectId: 'p1' })], projects);
    expect(chips.map((c) => c.label)).toEqual(['การบ้าน DataAlgo', 'DataAlgo']);
  });

  it('keeps personal tasks as their own titles with the start time', () => {
    const chips = calendarChips([task('กินข้าว', { start: 18 * 60 }), task('ซื้อของ', {})], projects);
    expect(chips.map((c) => [c.label, c.start])).toEqual([['กินข้าว', 1080], ['ซื้อของ', null]]);
  });

  it('puts unfinished starred chips first; finished starred chips stay highlighted but are not moved up', () => {
    const chips = calendarChips([
      task('ex01', { projectId: 'p1', category: 'homework' }),
      task('quiz1', { projectId: 'p1', category: 'quiz', priority: true }),
      task('old', { category: 'class', priority: true, done: true }),
    ], projects);
    expect(chips.map((c) => [c.label, c.hot, c.done])).toEqual([['Quiz DataAlgo', true, false], ['การบ้าน DataAlgo', false, false], ['งานในคาบ', true, true]]);
    expect(chips.map((c) => c.category)).toEqual(['quiz', 'homework', 'class']);
  });

  it('uses the subject\'s renamed category in the label', () => {
    const renamed: Project = { ...da, categoryStyle: { homework: { name: 'แบบฝึกหัด', color: 'green' } } };
    const [chip] = calendarChips([task('ex01', { projectId: 'p1', category: 'homework' })], new Map([[da.id, renamed]]));
    expect(chip.label).toBe('แบบฝึกหัด DataAlgo');
  });

  it('orders by time for the week view, all-day first, and keeps the earliest time of a merged chip', () => {
    const chips = calendarChips([
      task('star', { start: 15 * 60, priority: true }),
      task('ex02', { projectId: 'p1', category: 'homework', start: 13 * 60 }),
      task('ex01', { projectId: 'p1', category: 'homework', start: 9 * 60 }),
      task('allday', {}),
    ], projects, { byTime: true });
    expect(chips.map((c) => [c.label, c.time])).toEqual([['allday', null], ['การบ้าน DataAlgo', 540], ['star', 900]]);
  });

  it('marks a merged chip done only when every task in it is done', () => {
    const [chip] = calendarChips([task('a', { projectId: 'p1', done: true }), task('b', { projectId: 'p1' })], projects);
    expect(chip.done).toBe(false);
  });
  it('carries a task\'s own color and splits same-subject chips by color', () => {
    const chips = calendarChips([
      task('นัดหมอ', { color: 'teal' }),
      task('a', { projectId: 'p1', color: 'rose' }),
      task('b', { projectId: 'p1' }),
    ], projects);
    expect(chips.map((c) => [c.label, c.color])).toEqual([['นัดหมอ', 'teal'], ['DataAlgo', 'rose'], ['DataAlgo', undefined]]);
  });
});
