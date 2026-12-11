import { describe, expect, it } from 'vitest';
import { mergeImported, parseCsv, parseSheetDate, sheetCsvUrl, sheetRowsToTasks } from './sheetImport';
import type { Task } from './tasks';

const ID = '1mVA5XW-qbQTceVohOISlccGZBLUebN9fBrgU63qpjM4';
const NOV_10 = new Date(2026, 10, 10);

describe('sheetCsvUrl', () => {
  it('แปลงลิงก์แก้ไขเป็นลิงก์ CSV ของแผ่นงานนั้น', () => {
    expect(sheetCsvUrl(`https://docs.google.com/spreadsheets/d/${ID}/edit?gid=0#gid=0`))
      .toBe(`https://docs.google.com/spreadsheets/d/${ID}/export?format=csv&gid=0`);
    expect(sheetCsvUrl(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=1234`))
      .toBe(`https://docs.google.com/spreadsheets/d/${ID}/export?format=csv&gid=1234`);
  });
  it('ไม่ใช่ลิงก์ชีตได้ null', () => {
    expect(sheetCsvUrl('https://example.com')).toBeNull();
  });
});

describe('parseCsv', () => {
  it('อ่านเครื่องหมายคำพูด จุลภาคในช่อง และ CRLF', () => {
    expect(parseCsv('a,"b, c","d ""e"""\r\n1,2,3')).toEqual([['a', 'b, c', 'd "e"'], ['1', '2', '3']]);
  });
});

describe('parseSheetDate', () => {
  it('เลือกปีที่ใกล้วันนี้ที่สุด', () => {
    expect(parseSheetDate('2 Nov', NOV_10)).toBe('2026-11-02');
    expect(parseSheetDate('1 Dec', NOV_10)).toBe('2026-12-01');
    expect(parseSheetDate('5 Jan', new Date(2026, 11, 20))).toBe('2027-01-05');
  });
  it('รับรูปแบบ ISO และปฏิเสธค่าที่อ่านไม่ได้', () => {
    expect(parseSheetDate('2026-11-02', NOV_10)).toBe('2026-11-02');
    expect(parseSheetDate('พรุ่งนี้', NOV_10)).toBeNull();
  });
});

describe('sheetRowsToTasks', () => {
  const rows = [
    ['วันที่', 'หัวข้อ', 'ช่วงเวลา', 'ชื่อโจทย์'],
    ['2 Nov', 'STL Usage', 'บ่าย', 'ds00_reverse2'],
    ['2 Nov', 'STL Usage', 'การบ้าน', 'ex00e3'],
    ['19 Nov', 'ซ้อม Midterm', 'การบ้นา', 'da67_m2_bst_parity_score'],
    ['1 Dec', 'ซ้อม Final', '', 'da66_f2_grid_loop'],
    ['4 Nov', 'vector', 'การบ้าน', '-- เดี๋ยวมาเติม --'],
    ['', '', '', ''],
  ];
  it('ตั้งชื่องานจากช่วงเวลา ชื่อโจทย์ และหัวข้อ และข้ามแถวที่ยังไม่มีโจทย์', () => {
    expect(sheetRowsToTasks(rows, NOV_10)).toEqual([
      { title: 'ในคาบ: ds00_reverse2 (STL Usage)', date: '2026-11-02', category: 'class' },
      { title: 'การบ้าน: ex00e3 (STL Usage)', date: '2026-11-02', category: 'homework' },
      { title: 'การบ้าน: da67_m2_bst_parity_score (ซ้อม Midterm)', date: '2026-11-19', category: 'homework' },
      { title: 'da66_f2_grid_loop (ซ้อม Final)', date: '2026-12-01' },
    ]);
  });
});

describe('mergeImported', () => {
  const existing: Task = { id: 'a', title: 'ในคาบ: ds00_reverse2 (STL Usage)', date: '2026-11-02', start: null, end: null, priority: false, done: true, projectId: 'p1' };
  const items = [
    { title: 'ในคาบ: ds00_reverse2 (STL Usage)', date: '2026-11-02' },
    { title: 'การบ้าน: ex00e3 (STL Usage)', date: '2026-11-02' },
    { title: 'การบ้าน: ex00e3 (STL Usage)', date: '2026-11-02' },
  ];
  let n = 0;
  const makeId = () => `new${n++}`;

  it('เพิ่มเฉพาะงานใหม่ ไม่ซ้ำ และคงสถานะเสร็จของงานเดิม', () => {
    const r = mergeImported([existing], 'p1', items, makeId, '2026-11-01');
    expect(r.added).toBe(1);
    expect(r.skipped).toBe(2);
    expect(r.next[0]).toBe(existing);
    expect(r.next[1]).toMatchObject({ title: 'การบ้าน: ex00e3 (STL Usage)', projectId: 'p1', done: false });
  });
  it('งานชื่อเดียวกันในวิชาอื่นไม่นับว่าซ้ำ', () => {
    expect(mergeImported([{ ...existing, projectId: 'p2' }], 'p1', items.slice(0, 1), makeId, '2026-11-01').added).toBe(1);
  });
  it('โจทย์ใหม่ที่เลยวันแล้วนำเข้าเป็นเสร็จ ส่วนวันนี้และวันหลังยังค้าง', () => {
    const r = mergeImported([], 'p1', [
      { title: 'เมื่อวาน', date: '2026-11-09' },
      { title: 'วันนี้', date: '2026-11-10' },
      { title: 'พรุ่งนี้', date: '2026-11-11' },
    ], makeId, '2026-11-10');
    expect(r.next.map((t) => t.done)).toEqual([true, false, false]);
    expect(r.markedDone).toBe(1);
  });
  it('ไม่แก้สถานะของงานที่นำเข้าไปแล้ว', () => {
    const old = { ...existing, date: '2026-11-02', done: false };
    const r = mergeImported([old], 'p1', items.slice(0, 1), makeId, '2026-11-10');
    expect(r.added).toBe(0);
    expect(r.next[0].done).toBe(false);
  });
});
