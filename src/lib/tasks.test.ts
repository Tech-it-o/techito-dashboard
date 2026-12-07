import { describe, expect, it } from 'vitest';
import { byImportance, categoriesFor, categoryLabel, groupByCategory, taskCategory, titleWithoutCategory, type Task } from './tasks';
import { taskColorClass, type Project } from './projects';

const t = (id: string, start: number | null, priority = false, done = false): Task =>
  ({ id, title: id, date: '2026-11-10', start, end: null, priority, done });

describe('byImportance', () => {
  it('งานสำคัญที่ยังไม่เสร็จขึ้นก่อน แล้วค่อยเรียงตามเวลา', () => {
    const list = [t('9 โมง', 540), t('บ่าย สำคัญ', 840, true), t('ทั้งวัน', null), t('เช้า สำคัญ', 480, true)];
    expect(list.sort(byImportance).map((x) => x.id)).toEqual(['เช้า สำคัญ', 'บ่าย สำคัญ', 'ทั้งวัน', '9 โมง']);
  });
  it('งานสำคัญที่เสร็จแล้วกลับไปเรียงตามเวลาปกติ', () => {
    const list = [t('10 โมง', 600), t('สำคัญ เสร็จแล้ว', 900, true, true), t('8 โมง', 480)];
    expect(list.sort(byImportance).map((x) => x.id)).toEqual(['8 โมง', '10 โมง', 'สำคัญ เสร็จแล้ว']);
  });
});

describe('taskCategory', () => {
  it('ใช้ category ถ้ามี ถ้าไม่มีอ่านจากคำนำหน้าชื่อ', () => {
    expect(taskCategory({ title: 'อะไรก็ได้', category: 'quiz' })).toBe('quiz');
    expect(taskCategory({ title: 'การบ้าน: ex00e3 (STL Usage)' })).toBe('homework');
    expect(taskCategory({ title: 'ในคาบ: ds00_reverse2' })).toBe('class');
    expect(taskCategory({ title: 'Quiz: heap' })).toBe('quiz');
    expect(taskCategory({ title: 'ส่งรายงาน' })).toBeNull();
  });
  it('ตัดคำนำหน้าหมวดออกจากชื่อ', () => {
    expect(titleWithoutCategory('การบ้าน: ex00e3 (STL Usage)')).toBe('ex00e3 (STL Usage)');
    expect(titleWithoutCategory('ส่งรายงาน')).toBe('ส่งรายงาน');
  });
});

describe('groupByCategory', () => {
  it('เรียงหมวด ในคาบ การบ้าน Quiz แล้วอื่น ๆ และข้ามหมวดที่ว่าง', () => {
    const list = [
      { ...t('quiz', null), category: 'quiz' as const },
      t('อื่น', null),
      { ...t('hw', null), category: 'homework' as const },
    ];
    expect(groupByCategory(list).map(([c, items]) => [c, items.map((x) => x.id)])).toEqual([
      ['homework', ['hw']], ['quiz', ['quiz']], [null, ['อื่น']],
    ]);
  });
  it('ไม่มีงานไหนระบุหมวด คืนกลุ่มเดียวที่ไม่มีหัวข้อ', () => {
    expect(groupByCategory([t('a', null), t('b', null)])).toEqual([[undefined, [t('a', null), t('b', null)]]]);
  });
});

describe('custom categories', () => {
  const t = (id: string, category?: string) => ({ id, title: id, date: '2026-11-15', start: null, end: null, priority: false, done: false, ...(category ? { category } : {}) });

  it('lists built-in categories first, then the subject\'s own without duplicates', () => {
    expect(categoriesFor(['Lab', 'homework', 'Lab', 'Midterm'])).toEqual(['class', 'homework', 'quiz', 'Lab', 'Midterm']);
    expect(categoryLabel('homework')).toBe('การบ้าน');
    expect(categoryLabel('Lab')).toBe('Lab');
  });

  it('groups custom categories after the built-ins, keeping ones no longer in the subject', () => {
    const groups = groupByCategory([t('a', 'Old'), t('b', 'Lab'), t('c', 'quiz'), t('d')], ['Lab']);
    expect(groups.map(([c, items]) => [c, items.map((x) => x.id)])).toEqual([['quiz', ['c']], ['Lab', ['b']], ['Old', ['a']], [null, ['d']]]);
  });
});

describe('category style per subject', () => {
  it('shows the renamed category and its chosen color, falling back to defaults', async () => {
    const { categoryName, categoryClassIn } = await import('./projects');
    const p = { id: 'p', name: 'DataAlgo', kind: 'subject' as const, color: 'violet' as const, due: null, categories: ['สอบ'],
      categoryStyle: { quiz: { name: 'ควิซย่อย' }, สอบ: { color: 'rose' as const } } };
    expect(categoryName('quiz', p)).toBe('ควิซย่อย');
    expect(categoryName('homework', p)).toBe('การบ้าน');
    expect(categoryName('สอบ', p)).toBe('สอบ');
    expect(categoryClassIn('สอบ', p)).toBe('cat-c cc-rose');
    expect(categoryClassIn('quiz', p)).toBe('cat-quiz');
    expect(categoryClassIn('quiz')).toBe('cat-quiz');
  });
});

describe('taskColorClass', () => {
  const p = { id: 'p', name: 'C++', kind: 'subject', color: 'violet', due: null } as Project;
  it('prefers the category, then the task color, then the subject', () => {
    expect(taskColorClass(null, undefined, undefined)).toBe('');
    expect(taskColorClass(null, 'teal', undefined)).toBe(' pc-teal has-proj');
    expect(taskColorClass(null, 'teal', p)).toBe(' pc-teal has-proj');
    expect(taskColorClass(null, undefined, p)).toBe(' pc-violet has-proj');
    expect(taskColorClass('quiz', undefined, p)).toBe(' pc-violet has-proj has-cat cat-quiz');
  });
});
