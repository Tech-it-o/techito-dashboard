import { describe, expect, it } from 'vitest';
import { fmtTime, normalize, parse } from './parser';

// วันเสาร์ที่ 1 พ.ย. 2026 เวลา 10:00
const NOW = new Date(2026, 10, 1, 10, 0);
const p = (s: string) => parse(s, NOW);

describe('normalize', () => {
  it('converts Thai digits and number words', () => {
    expect(normalize('๑๐ โมง')).toBe('10 โมง');
    expect(normalize('บ่ายสามโมง')).toBe('บ่าย3โมง');
    expect(normalize('ยี่สิบเอ็ดนาที')).toBe('21นาที');
  });
});

describe('parse', () => {
  it('adds a task tomorrow afternoon', () => {
    const c = p('พรุ่งนี้บ่ายสามโมงประชุมทีมการตลาด');
    expect(c).toMatchObject({ type: 'add', title: 'ประชุมทีมการตลาด', date: '2026-11-02', start: 15 * 60 });
  });

  it('handles weekday + half hour', () => {
    const c = p('นัดหมอฟันวันศุกร์ 10 โมงครึ่ง');
    expect(c).toMatchObject({ type: 'add', title: 'นัดหมอฟัน', date: '2026-11-06' });
    expect(fmtTime(c.start)).toBe('10:30');
  });

  it('handles day-of-month and priority', () => {
    expect(p('วันที่ 15 ส่งรายงานประจำเดือน ด่วน')).toMatchObject({
      date: '2026-11-15', priority: true, title: 'ส่งรายงานประจำเดือน',
    });
  });

  it('handles relative time', () => {
    expect(p('อีก 2 ชั่วโมงโทรหาแม่')).toMatchObject({ date: '2026-11-01', start: 12 * 60, title: 'โทรหาแม่' });
  });

  it('handles a time range', () => {
    const c = p('ออกกำลังกาย หกโมงเย็นถึงหนึ่งทุ่ม');
    expect([fmtTime(c.start), fmtTime(c.end)]).toEqual(['18:00', '19:00']);
  });

  it('recognises move / done / delete', () => {
    expect(p('เลื่อนประชุมทีมการตลาดไปวันจันทร์ 9 โมง')).toMatchObject({ type: 'move', title: 'ประชุมทีมการตลาด', date: '2026-11-02', start: 540 });
    expect(p('ประชุมทีมการตลาดเสร็จแล้ว')).toMatchObject({ type: 'done', title: 'ประชุมทีมการตลาด' });
    expect(p('ลบนัดหมอฟัน')).toMatchObject({ type: 'delete', title: 'หมอฟัน' });
  });
});
