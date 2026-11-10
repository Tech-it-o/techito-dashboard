export type Mood = 'idle' | 'listening' | 'happy' | 'sad';

interface Props {
  mood?: Mood;
  speaking?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

/** Muki แมวดำใส่แว่น: อารมณ์และการพูดแสดงด้วย animation บนรูป */
export function Avatar({ mood = 'idle', speaking = false, size = 'md' }: Props) {
  const cls = ['avatar', `mood-${mood}`, speaking && 'speaking', size !== 'md' && size].filter(Boolean).join(' ');
  return (
    <div className={cls} aria-hidden="true">
      <img src="/images/muki-avatar.png" alt="" width={512} height={512} draggable={false} />
    </div>
  );
}
