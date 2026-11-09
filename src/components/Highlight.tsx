import type { ReactNode } from 'react';
import type { Command } from '../lib/parser';

/** ข้อความคำสั่ง พร้อมไฮไลต์ส่วนที่ตัวแยกคำสั่งเข้าใจ (คำสั่ง / วันที่ / เวลา / ด่วน) */
export function Highlight({ cmd }: { cmd: Command }) {
  const parts: ReactNode[] = [];
  let i = 0;
  cmd.spans.forEach((sp, k) => {
    if (sp.start < i) return;
    parts.push(cmd.text.slice(i, sp.start));
    parts.push(<mark key={k} className={sp.kind}>{cmd.text.slice(sp.start, sp.end)}</mark>);
    i = sp.end;
  });
  parts.push(cmd.text.slice(i));
  return <>{parts}</>;
}
