/** Geometria dei mini grafici: curva morbida monotona (non inventa picchi tra un punto e l'altro). */
export function smoothPath(points: [number, number][]): string {
  const n = points.length;
  if (n < 2) return "";
  const slope = points.slice(1).map(([x, y], i) => (y - points[i][1]) / (x - points[i][0]));
  const tangent = points.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    const a = slope[i - 1], b = slope[i];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  const r = (v: number) => Math.round(v * 100) / 100;
  return points.slice(1).reduce((d, [x, y], i) => {
    const [x0, y0] = points[i], h = (x - x0) / 3;
    return `${d} C ${r(x0 + h)} ${r(y0 + tangent[i] * h)}, ${r(x - h)} ${r(y - tangent[i + 1] * h)}, ${r(x)} ${r(y)}`;
  }, `M ${r(points[0][0])} ${r(points[0][1])}`);
}

/** Valori → punti in un riquadro 100×`height`, con un margine sopra e sotto. Serie piatta: linea a metà. */
export function scalePoints(values: number[], height = 40, pad = 4): [number, number][] {
  const min = Math.min(...values), span = Math.max(...values) - min;
  return values.map((v, i) => [(i / Math.max(1, values.length - 1)) * 100, span ? height - pad - ((v - min) / span) * (height - pad * 2) : height / 2]);
}
