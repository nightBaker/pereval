import { useEffect, useState } from 'preact/hooks';

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[27, 27], [50, 50], [73, 73]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[27, 27], [73, 27], [50, 50], [27, 73], [73, 73]],
  6: [[28, 25], [72, 25], [28, 50], [72, 50], [28, 75], [72, 75]],
};

/** Кубик: пока катится, грани мелькают, потом ложится нужной. */
export function Die({ value, rolling }: { value: number; rolling?: boolean }) {
  const [face, setFace] = useState(rolling ? 1 + ((value + 2) % 6) : value);
  useEffect(() => {
    if (!rolling) {
      setFace(value);
      return;
    }
    let n = 0;
    const id = setInterval(() => {
      n++;
      if (n >= 8) {
        setFace(value);
        clearInterval(id);
      } else setFace((f) => 1 + ((f + 1 + Math.floor(Math.random() * 4)) % 6));
    }, 90);
    return () => clearInterval(id);
  }, [value, rolling]);
  return (
    <svg class={`die ${rolling ? 'rolling' : ''}`} viewBox="0 0 100 100" role="img" aria-label={`Кубик: ${value}`}>
      <rect x="4" y="4" width="92" height="92" rx="17" />
      {PIPS[face].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="9.5" />
      ))}
    </svg>
  );
}
