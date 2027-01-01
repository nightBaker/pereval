/** Геометрия поля. Координаты в пространстве карты 1400 × 1080. */
export const MAP_W = 1400;
export const MAP_H = 1080;

export type Point = [number, number];

const VALLEY_ANCHORS: Point[] = [
  [128, 800], [150, 640], [300, 556], [480, 600], [660, 556], [850, 604], [1040, 556], [1222, 592],
  [1290, 740], [1262, 900], [1120, 988], [930, 952], [740, 1004], [540, 960], [360, 1006], [190, 950],
];

const PLATEAU_ANCHORS: Point[] = [
  [150, 300], [196, 150], [370, 84], [570, 132], [770, 76], [980, 126], [1170, 84], [1280, 200],
  [1250, 346], [1070, 398], [880, 344], [690, 392], [500, 346], [310, 400],
];

/** Замкнутый сплайн Катмулла — Рома. */
function sample(anchors: Point[], perSegment = 60): Point[] {
  const out: Point[] = [];
  const n = anchors.length;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [anchors[(i + n - 1) % n], anchors[i], anchors[(i + 1) % n], anchors[(i + 2) % n]];
    for (let k = 0; k < perSegment; k++) {
      const t = k / perSegment;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return out;
}

/** Расставляет пункты вдоль кривой на равном расстоянии. */
function spread(anchors: Point[], count: number): Point[] {
  const line = sample(anchors);
  const lengths = [0];
  for (let i = 1; i <= line.length; i++) {
    const [a, b] = [line[i - 1], line[i % line.length]];
    lengths.push(lengths[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = lengths[lengths.length - 1];
  const out: Point[] = [];
  let j = 0;
  for (let i = 0; i < count; i++) {
    const target = (total * i) / count;
    while (lengths[j + 1] < target) j++;
    const k = (target - lengths[j]) / (lengths[j + 1] - lengths[j]);
    const [a, b] = [line[j % line.length], line[(j + 1) % line.length]];
    out.push([Math.round((a[0] + (b[0] - a[0]) * k) * 10) / 10, Math.round((a[1] + (b[1] - a[1]) * k) * 10) / 10]);
  }
  return out;
}

export const VALLEY_POINTS: Point[] = spread(VALLEY_ANCHORS, 28);
export const PLATEAU_POINTS: Point[] = spread(PLATEAU_ANCHORS, 24);

/** Тропа через перевал: от долины к плато. */
export const PASS: Point[] = [[690, 540], [668, 500], [700, 468], [684, 430]];
