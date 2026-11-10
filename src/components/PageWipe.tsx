import type { CSSProperties } from 'react';
import type { Wipe } from '../hooks/usePageTransition';
import { Avatar } from './Avatar';

export function PageWipe({ wipe }: { wipe: Wipe }) {
  const style = { '--x': `${wipe.x}px`, '--y': `${wipe.y}px` } as CSSProperties;
  return (
    <div className={`wipe ${wipe.phase}`} style={style} aria-hidden="true">
      <i className="disc-a" />
      <i className="disc-b" />
      <div className="wipe-label">
        <Avatar size="lg" />
        <span>{wipe.label}</span>
      </div>
    </div>
  );
}
