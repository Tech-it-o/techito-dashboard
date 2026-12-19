import { describe, expect, it } from 'vitest';
import { modelLabel, toSpoken } from './assistant';

describe('toSpoken', () => {
  it('ตัดสัญลักษณ์ข้อแล้วต่อเป็นประโยคเดียว', () => {
    expect(toSpoken('พรุ่งนี้มีสองงานเมี้ยว\n• บ่ายสามโมง อ่านฟิสิกส์\n- หนึ่งทุ่ม การบ้าน\n\n1. ส่งงาน'))
      .toBe('พรุ่งนี้มีสองงานเมี้ยว บ่ายสามโมง อ่านฟิสิกส์ หนึ่งทุ่ม การบ้าน ส่งงาน');
  });
  it('ข้อความบรรทัดเดียวไม่เปลี่ยน', () => {
    expect(toSpoken('เพิ่มให้แล้วเมี้ยว')).toBe('เพิ่มให้แล้วเมี้ยว');
  });
});

describe('modelLabel', () => {
  it('turns model ids into readable names', () => {
    expect(modelLabel('gemini-3.5-flash-lite')).toBe('Gemini 3.5 Flash Lite');
    expect(modelLabel('claude-opus-5-5')).toBe('Claude Opus 5.5');
    expect(modelLabel('claude-sonnet-4-5-20250929')).toBe('Claude Sonnet 4.5');
    expect(modelLabel('google/gemini-3.5-flash-lite:free')).toBe('Gemini 3.5 Flash Lite');
    expect(modelLabel('gpt-5-mini')).toBe('GPT 5 Mini');
    expect(modelLabel('Claude Code')).toBe('Claude Code');
  });
  it('returns empty for unknown names', () => {
    expect(modelLabel('')).toBe('');
    expect(modelLabel('default')).toBe('');
  });
});
