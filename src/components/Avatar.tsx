export type Mood = 'idle' | 'listening' | 'happy' | 'sad';

interface Props { mood: Mood; speaking: boolean }

/** ผู้ช่วยหน้ากลม: เปลี่ยนสีหน้าตามสถานะ และขยับปากตอนพูด */
export function Avatar({ mood, speaking }: Props) {
  const eyes = (() => {
    switch (mood) {
      case 'happy':
        return (
          <g className="eyes">
            <path d="M29 47 q6 -8 12 0" /><path d="M59 47 q6 -8 12 0" />
          </g>
        );
      case 'sad':
        return (
          <>
            <g className="brows"><path d="M28 36 l12 4" /><path d="M72 36 l-12 4" /></g>
            <g className="eyes blink"><circle cx="35" cy="47" r="4.5" /><circle cx="65" cy="47" r="4.5" /></g>
          </>
        );
      case 'listening':
        return <g className="eyes"><circle cx="35" cy="45" r="6" /><circle cx="65" cy="45" r="6" /></g>;
      default:
        return <g className="eyes blink"><circle cx="35" cy="46" r="5" /><circle cx="65" cy="46" r="5" /></g>;
    }
  })();

  const mouth = speaking ? (
    <ellipse className="mouth talk" cx="50" cy="67" rx="9" ry="7" />
  ) : mood === 'happy' ? (
    <path className="mouth fill" d="M35 62 q15 16 30 0 z" />
  ) : mood === 'sad' ? (
    <path className="mouth line" d="M39 71 q11 -9 22 0" />
  ) : mood === 'listening' ? (
    <ellipse className="mouth fill" cx="50" cy="67" rx="4.5" ry="5" />
  ) : (
    <path className="mouth line" d="M40 64 q10 7 20 0" />
  );

  return (
    <div className={`avatar mood-${mood}${speaking ? ' speaking' : ''}`} aria-hidden="true">
      <svg viewBox="0 0 100 100">
        <line className="antenna" x1="50" y1="12" x2="50" y2="4" />
        <circle className="antenna-tip" cx="50" cy="4" r="3.5" />
        <circle className="face" cx="50" cy="54" r="40" />
        {mood === 'happy' && (
          <g className="cheeks"><circle cx="24" cy="60" r="5" /><circle cx="76" cy="60" r="5" /></g>
        )}
        {eyes}
        {mouth}
      </svg>
    </div>
  );
}
