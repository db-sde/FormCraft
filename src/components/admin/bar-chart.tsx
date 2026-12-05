/**
 * A day-by-day bar chart with a labelled y axis and day labels (admin
 * handoff §5.1, §6 Usage). Each bar has its exact value in a tooltip;
 * the last bar (today) is highlighted. Server-rendered SVG.
 */

function niceMax(max: number): number {
  if (max <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(max));
  for (const step of [1, 2, 2.5, 5, 10]) {
    const top = Math.ceil(max / (pow * step)) * pow * step;
    if (top / (pow * step) <= 5) return top;
  }
  return max;
}

function short(n: number): string {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `${+(n / 1000).toFixed(1)}k`;
  return String(n);
}

export function BarChart({
  data,
  label,
  unit = "",
  format = (n: number) => n.toLocaleString("en-US"),
  highlightLast = true,
  height = 216,
}: {
  data: { day: string; value: number }[];
  /** The chart's accessible summary. */
  label: string;
  unit?: string;
  format?: (n: number) => string;
  highlightLast?: boolean;
  height?: number;
}) {
  const width = 680;
  const left = 44;
  const right = 12;
  const top = 18;
  const bottom = height - 26;
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const plot = width - left - right;
  const slot = plot / Math.max(1, data.length);
  const bar = Math.min(28, slot * 0.64);
  const y = (v: number) => bottom - (v / max) * (bottom - top);
  const ticks = [0, max / 2, max];
  const every = data.length > 16 ? Math.ceil(data.length / 10) : 1;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      className="h-auto w-full"
    >
      {ticks.map((t) => (
        <g key={t}>
          <line x1={left} x2={width - right} y1={y(t)} y2={y(t)} stroke="#E6E3DD" />
          <text x={left - 8} y={y(t) + 4} fontSize="11" textAnchor="end" fill="#5E626B">
            {short(t)}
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
              fill={today ? "#C93A23" : "#E6E3DD"}
              stroke="#17181C"
              strokeWidth={d.value > 0 ? 1.2 : 0}
            >
              <title>{`${full}: ${format(d.value)}${unit}`}</title>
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
