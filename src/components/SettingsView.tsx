import { useState } from 'react';
import { CLICK_EFFECTS, getClickEffect, setClickEffect, type ClickEffect } from '../lib/preferences';

const ICON: Record<ClickEffect, string> = {
  stamp: 'M12 21c-3.3 0-6-1.8-6-4.2S8.7 12 12 12s6 2.4 6 4.8S15.3 21 12 21ZM5 12.5a2 2.5 0 1 0 0-.1M9 8a2 2.5 0 1 0 0-.1M15 8a2 2.5 0 1 0 0-.1M19 12.5a2 2.5 0 1 0 0-.1',
  sparkle: 'M12 2c.6 5 2 6.4 7 7-5 .6-6.4 2-7 7-.6-5-2-6.4-7-7 5-.6 6.4-2 7-7Zm7 12c.3 2.2.8 2.7 3 3-2.2.3-2.7.8-3 3-.3-2.2-.8-2.7-3-3 2.2-.3 2.7-.8 3-3Z',
};

export function SettingsView() {
  const [effect, setEffect] = useState<ClickEffect>(getClickEffect);
  const [reduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const choose = (v: ClickEffect) => {
    setClickEffect(v);
    setEffect(v);
  };

  return (
    <section className="view settings" aria-label="ตั้งค่า">
      <div className="view-head">
        <h1>ตั้งค่า</h1>
      </div>

      <fieldset className="setting-group">
        <legend>เอฟเฟกต์ตอนคลิก</legend>
        <p className="setting-hint">เลือกแล้วใช้ได้ทันทีทุกหน้า และจำไว้ในเบราว์เซอร์เครื่องนี้</p>
        <div className="effect-options">
          {CLICK_EFFECTS.map((o) => (
            <label key={o.id} className={'effect-option' + (effect === o.id ? ' selected' : '')}>
              <input type="radio" name="click-effect" value={o.id} checked={effect === o.id} onChange={() => choose(o.id)} />
              <svg className="effect-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={ICON[o.id]} /></svg>
              <span>
                <strong>{o.label}</strong>
                <small>{o.hint}</small>
              </span>
            </label>
          ))}
        </div>
        {reduced && <p className="setting-note">อุปกรณ์นี้ตั้งค่าให้ลดการเคลื่อนไหวไว้ เอฟเฟกต์ตอนคลิกจึงไม่แสดง แต่ยังเลือกเก็บไว้ได้</p>}
      </fieldset>

      <div className="effect-try" aria-hidden="true">คลิกในกรอบนี้เพื่อลองเอฟเฟกต์</div>
    </section>
  );
}
