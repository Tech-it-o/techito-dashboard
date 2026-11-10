import { Component, type ReactNode } from 'react';
import { Avatar, type Mood } from './Avatar';

export function MukiNote({ mood, children }: { mood?: Mood; children: ReactNode }) {
  return (
    <div className="muki-note">
      <Avatar mood={mood} />
      <p>{children}</p>
    </div>
  );
}

export function CardError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="card-error" role="alert">
      <MukiNote mood="sad">{message}</MukiNote>
      {onRetry && <button type="button" className="text-btn" onClick={onRetry}>ลองอีกครั้ง</button>}
    </div>
  );
}

/** กันไม่ให้ error ในการ์ดเดียวทำทั้งหน้าพัง */
export class CardBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) {
      return <CardError message="แสดงส่วนนี้ไม่สำเร็จ ข้อมูลของคุณยังอยู่ครบ" onRetry={() => this.setState({ failed: false })} />;
    }
    return this.props.children;
  }
}

export type CardStatus = 'ready' | 'loading' | 'error';

interface Props {
  title: string;
  /** ตัวเลขหรือข้อความสั้นข้างหัวการ์ด */
  count?: ReactNode;
  action?: ReactNode;
  layer: 'back' | 'front';
  /** ด้านที่ติดตัวละคร: เว้นพื้นที่ไว้ไม่ให้ข้อมูลโดนบัง */
  tuck?: 'left' | 'right';
  area: string;
  status?: CardStatus;
  errorMessage?: string;
  onRetry?: () => void;
  children: ReactNode;
}

export function Card({ title, count, action, layer, tuck, area, status = 'ready', errorMessage, onRetry, children }: Props) {
  return (
    <article className={`card ${layer} area-${area}${tuck ? ` tuck-${tuck}` : ''}`} aria-busy={status === 'loading' || undefined}>
      <header className="card-head">
        <h2>{title}</h2>
        {count != null && <span className="count">{count}</span>}
        {action}
      </header>
      <div className="card-body">
        <CardBoundary>
          {status === 'loading' ? (
            <div className="skeleton" aria-label="กำลังโหลด"><i /><i /><i /></div>
          ) : status === 'error' ? (
            <CardError message={errorMessage ?? 'โหลดข้อมูลไม่สำเร็จ'} onRetry={onRetry} />
          ) : children}
        </CardBoundary>
      </div>
    </article>
  );
}
