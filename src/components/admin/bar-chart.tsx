/**
 * A day-by-day bar chart with a labelled y axis and day labels (admin
 * handoff §5.1, §6 Usage). Each bar has its exact value in a tooltip;
 * the last bar (today) is highlighted. Server-rendered SVG.
 */

/** An axis just above the peak in round steps: a peak of 120 tops out
 * at 125, not 200 (phone fixes P2-10). Whole-number steps below 10,
 * unless the values are fractions (dollars of AI spend, AI-2). */
export function niceScale(max: number, whole = true): { top: number; step: number } {
  if (max <= 0 || (whole && max <= 4)) return { top: 4, step: 1 };
  const raw = max / 5;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const steps = pow >= 10 && whole ? [1, 2, 2.5, 5, 10] : [1, 2, 5, 10];
  const step =
    steps.map((s) => +(s * pow).toPrecision(12)).find((s) => s >= raw) ?? 10 * pow;
  // Rounded, so 0.0006 doesn't come out as 0.0006000000000000001.
  const top = +(Math.ceil(+(max / step).toFixed(9)) * step).toPrecision(12);
  return { top: top === max ? +(top + step).toPrecision(12) : top, step };
}

function short(n: number): string {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `${+(n / 1000).toFixed(1)}k`;
  return String(n);
}

export function BarChart({
  data,
  label,
  units,
  format = (n: number) => n.toLocaleString("en-US"),
  axis,
  highlightLast = true,
  height = 216,
}: {
  data: { day: string; value: number }[];
  /** The chart's accessible summary. */
  label: string;
  /** What a bar counts, one and many: "1 response", "4 responses". */
  units?: [string, string];
  format?: (n: number) => string;
  /** The y axis in the bars' unit (AI-2): its title ("US dollars") and
   * how a tick reads ("$0.0002"). Without it, whole counts. */
  axis?: { title: string; format: (n: number, step: number) => string };
  highlightLast?: boolean;
  height?: number;
}) {
  const width = 680;
  const right = 12;
  const top = axis ? 30 : 18;
  const bottom = height - 26;
  const { top: max, step } = niceScale(Math.max(0, ...data.map((d) => d.value)), !axis);
  const tick = (t: number) => (axis ? axis.format(t, step) : short(t));
  const ticks = Array.from(
    { length: Math.round(max / step) + 1 },
    (_, i) => +(i * step).toPrecision(12),
  );
  // Room for the longest tick label ("$0.0006" needs more than "120").
  const left = Math.max(44, 14 + 6.5 * Math.max(...ticks.map((t) => tick(t).length)));
  const plot = width - left - right;
  const slot = plot / Math.max(1, data.length);
  const bar = Math.min(28, slot * 0.64);
  const y = (v: number) => bottom - (v / max) * (bottom - top);
  const every = data.length > 16 ? Math.ceil(data.length / 10) : 1;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      className="h-auto w-full"
    >
      {axis && (
        <text x={4} y={12} fontSize="11" fontWeight={700} fill="#5E626B">
          {axis.title}
        </text>
      )}
      {ticks.map((t) => (
        <g key={t}>
          <line x1={left} x2={width - right} y1={y(t)} y2={y(t)} stroke="#E6E3DD" />
          <text x={left - 8} y={y(t) + 4} fontSize="11" textAnchor="end" fill="#5E626B">
            {tick(t)}
          </text>
        </g>
      ))}
      {data.map((d, i) => {
        const x = left + slot * i + (slot - bar) / 2;
        const today = highlightLast && i === data.length - 1;
        const date = new Date(`${d.day}T12:00:00Z`);
        const dayLabel = date.toLocaleDateString("en-GB", {
          day: "numeric",
          timeZone: "UTC",
        });
        const full = date.toLocaleDateString("en-GB", {
          weekday: "short",
          day: "numeric",
          month: "short",
          timeZone: "UTC",
        });
        return (
          <g key={d.day}>
            <rect
              x={x}
              y={y(d.value)}
              width={bar}
              height={Math.max(0, bottom - y(d.value))}
              rx="4"
              fill={today ? "#C93A23" : "#1E3A5F"}
            >
              <title>{`${full}: ${format(d.value)}${units ? ` ${units[d.value === 1 ? 0 : 1]}` : ""}`}</title>
            </rect>
            {(i % every === 0 || i === data.length - 1) && (
              <text
                x={x + bar / 2}
                y={height - 8}
                fontSize="11"
                textAnchor="middle"
                fill="#5E626B"
                fontWeight={today ? 700 : 400}
              >
                {dayLabel}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
