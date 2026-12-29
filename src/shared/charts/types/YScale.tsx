/**
 * A value axis for the charts drawn in a stretched SVG.
 *
 * Those charts (box plot, heatmap, range bars...) scale their drawing to fill
 * the panel, so text cannot live inside it: it would be stretched out of shape.
 * The scale labels are plain HTML beside the drawing instead, each placed at the
 * same percentage of the height as the value it names. Without them a chart
 * shows where values sit relative to each other but never what they are.
 */

export interface ScaleLabel {
  /** Distance from the top of the drawing, 0 to 100. */
  at: number;
  text: string;
}

export function YScale({ labels }: { labels: ScaleLabel[] }) {
  if (labels.length === 0) return null;
  // One value makes the top and bottom of a scale the same label in one place.
  const shown = labels.filter((l, i) => labels.findIndex((o) => o.at === l.at && o.text === l.text) === i);
  // As wide as the longest label, so the drawing beside it does not jump when a
  // value gains a digit.
  const width = `${Math.max(...labels.map((l) => l.text.length))}ch`;
  return (
    <div aria-hidden="true" className="relative shrink-0 text-right text-[12px] leading-none text-muted tabular-nums" style={{ width }}>
      {shown.map((l) => (
        <span key={`${l.at}-${l.text}`} className="absolute right-0 whitespace-nowrap" style={{ top: `${l.at}%`, transform: "translateY(-50%)" }}>
          {l.text}
        </span>
      ))}
    </div>
  );
}
