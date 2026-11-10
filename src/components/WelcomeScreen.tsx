import { useEffect } from 'react';
import { greetingFor, summaryLine, type TodaySummary } from '../lib/dashboard';
import { Avatar } from './Avatar';
import { CharacterLayer, PosterBackdrop, PosterDate } from './Poster';
import { FlipClock } from './FlipClock';

interface Props {
  summary: TodaySummary;
  /** เข้าหน้าแดชบอร์ด */
  onEnter: () => void;
  /** ข้ามไปหน้าล่าสุดที่เปิดไว้ */
  onSkip: () => void;
}

export function WelcomeScreen({ summary, onEnter, onSkip }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onSkip(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onSkip]);

  return (
    <main className="welcome-screen">
      <PosterBackdrop />
      <button type="button" className="skip" onClick={onSkip}>ข้าม</button>

      <div className="welcome-copy">
        <span className="poster-script" aria-hidden="true">Welcome</span>
        <h1 className="poster-title">Techito Tamani</h1>
        <div className="welcome-greet">
          <Avatar size="lg" mood="happy" />
          <p>
            <strong>{greetingFor(new Date().getHours())}</strong>
            {summaryLine(summary)}
          </p>
        </div>
        <button type="button" className="cta" onClick={onEnter} autoFocus>เข้าสู่แดชบอร์ด</button>
      </div>

      <CharacterLayer variant="welcome" />
      <div className="welcome-time">
        <PosterDate />
        <FlipClock />
      </div>
    </main>
  );
}
