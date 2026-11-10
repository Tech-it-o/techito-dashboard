import { useEffect, useState, type CSSProperties } from 'react';
import { clockDigits, msToNextMinute } from '../lib/dashboard';

function FlipDigit({ value, index }: { value: string; index: number }) {
  // เริ่มจาก 0 เพื่อให้พลิกหนึ่งรอบตอนเปิดหน้า
  const [state, setState] = useState({ cur: value, prev: '0', tick: 1 });
  if (value !== state.cur) setState({ cur: value, prev: state.cur, tick: state.tick + 1 });

  return (
    <span className="flip-digit" style={{ '--i': index } as CSSProperties}>
      <span className="flip-half top"><b>{state.cur}</b></span>
      <span className="flip-half bottom"><b>{state.prev}</b></span>
      <span key={`out-${state.tick}`} className="flip-half top flap out"><b>{state.prev}</b></span>
      <span key={`in-${state.tick}`} className="flip-half bottom flap in"><b>{state.cur}</b></span>
    </span>
  );
}

/** นาฬิกาแผ่นพลิก 24 ชั่วโมง: อัปเดตตรงต้นนาทีเท่านั้น */
export function FlipClock() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let timer: number;
    const schedule = () => {
      timer = window.setTimeout(() => {
        setNow(new Date());
        schedule();
      }, msToNextMinute(new Date()));
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, []);

  const [h1, h2, m1, m2] = clockDigits(now);
  return (
    <p className="flip-clock" role="img" aria-label={`เวลา ${h1}${h2}:${m1}${m2} น.`}>
      <FlipDigit value={h1} index={0} />
      <FlipDigit value={h2} index={1} />
      <span className="flip-colon" aria-hidden="true">:</span>
      <FlipDigit value={m1} index={2} />
      <FlipDigit value={m2} index={3} />
    </p>
  );
}
