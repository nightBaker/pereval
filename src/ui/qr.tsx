import qrcode from 'qrcode-generator';
import { useMemo } from 'preact/hooks';

/** QR-код рисуется одним путём: чёткий на любом размере экрана. */
export function Qr({ text, label }: { text: string; label: string }) {
  const { d, size } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let path = '';
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (!qr.isDark(y, x)) continue;
        let w = 1;
        while (x + w < n && qr.isDark(y, x + w)) w++;
        path += `M${x} ${y}h${w}v1h-${w}z`;
        x += w - 1;
      }
    }
    return { d: path, size: n };
  }, [text]);
  return (
    <svg class="qr" viewBox={`-3 -3 ${size + 6} ${size + 6}`} role="img" aria-label={label} shape-rendering="crispEdges">
      <rect x="-3" y="-3" width={size + 6} height={size + 6} fill="#fff" />
      <path d={d} fill="#1b2430" />
    </svg>
  );
}
