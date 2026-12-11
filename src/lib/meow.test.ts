import { describe, expect, it } from 'vitest';
import { meowify } from './meow';

describe('meowify', () => {
  it('replaces polite endings with เมี้ยว', () => {
    expect(meowify('เพิ่มงานให้แล้วค่ะ')).toBe('เพิ่มงานให้แล้วเมี้ยว');
    expect(meowify('ดึกแล้วนะคะ')).toBe('ดึกแล้วนะเมี้ยว');
    expect(meowify('จะเลื่อนไปวันไหนดีคะ?')).toBe('จะเลื่อนไปวันไหนดีเมี้ยว?');
    expect(meowify('สวัสดีครับ หนูชื่อ Muki')).toBe('สวัสดีเมี้ยว หนูชื่อ Muki');
  });

  it('handles several sentences', () => {
    expect(meowify('ลบให้แล้วค่ะ ลองดูอีกทีนะคะ')).toBe('ลบให้แล้วเมี้ยว ลองดูอีกทีนะเมี้ยว');
  });

  it('leaves words that only contain the letters alone', () => {
    expect(meowify('คะแนนสอบ')).toBe('คะแนนสอบ');
    expect(meowify('ครับประทาน')).toBe('ครับประทาน');
  });

  it('does not double up when the text already ends in เมี้ยว', () => {
    expect(meowify('เรียบร้อยเมี้ยว')).toBe('เรียบร้อยเมี้ยว');
    expect(meowify('เรียบร้อยค่ะ เมี้ยว')).toBe('เรียบร้อยเมี้ยว');
  });

  it('switches the old spelling เมี๊ยว to เมี้ยว', () => {
    expect(meowify('เพิ่มให้แล้วเมี๊ยว')).toBe('เพิ่มให้แล้วเมี้ยว');
    expect(meowify('ลองดูนะเมี๊ยว')).toBe('ลองดูนะเมี้ยว');
  });
});
