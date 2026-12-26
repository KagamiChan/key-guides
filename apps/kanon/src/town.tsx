// The road vanishes between the two rows of houses. Keep the foreground
// centered when the sides of the street are cropped on a narrow display.
const roofs = [
  [82, 100, 1.25],
  [193, 98, 0.97],
  [287, 94, 0.76],
  [357, 92, 0.56],
  [414, 90, 0.43],
  [456, 89, 0.31],
  [533, 89, -0.34],
  [573, 90, -0.46],
  [631, 93, -0.64],
  [707, 96, -0.82],
  [810, 101, -1.08],
  [936, 108, -1.39],
] as const

export function Town({ day }: { day: number }) {
  return (
    <svg className="town" viewBox="0 0 960 120" aria-hidden>
      <path fill="var(--ridge)" d="M0 39Q97 66 180 44T333 54Q391 71 469 49T590 43T740 60T960 24V120H0Z" />
      <path fill="var(--drift)" d="M0 68Q150 52 269 74T519 66Q629 39 723 66T960 54V120H0Z" />
      <path
        fill="var(--slate)"
        opacity=".36"
        d="M339 87v-9l20-9 38 7v-8h23v7h14l15-6 11 5h23v-8h8v9h8v-6h28v6l23-8 71 13v8Z"
      />
      <path stroke="#ffd18b" strokeDasharray="3 4 2 9" strokeWidth="2" d="M411 79h142" />
      <path fill="var(--snow)" d="M0 94L499 85 960 91V120H0Z" />
      <path fill="var(--drift)" d="M485 86h26q29 16 220 34H193q222-13 292-34" />
      <path fill="var(--snow)" d="M494 86q-25 18-135 34h-25q120-18 160-34m7 0q6 15 81 34h-13q-65-18-68-34" />
      {roofs.map(([x, y, scale], i) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${scale} ${Math.abs(scale)})`}>
          <path fill="var(--wall)" d="M-75 0v-37h42l16-18 17 19V0Z" />
          <path fill="var(--slate)" d="M-32 0v-33l16-19L0-35V0Zm-48-33 15-21h49l-16 21Z" />
          <path fill="var(--snow)" d="M-82-35q0-4 15-21l51-1q4 0 21 22l-5 1-16-17-15 17Z" />
          <path stroke="var(--slate)" strokeWidth="4" d="M-58-55v-10" />
          <path stroke="var(--snow)" strokeWidth="3" strokeLinecap="round" d="M-61-65h7" />
          <path fill="var(--drift)" d="M-80-17h46v2h-46zm51-2h26v2h-26z" />
          <path
            fill="var(--ink-primary)"
            opacity=".42"
            d="M-67-29h10v8h-10zm15 0h10v8h-10zm27 0h6v8h-6zm10 0h6v8h-6zm-10 16h11V0h-11Z"
          />
          <path fill="#ffd18b" opacity={i % 3 === 0 ? 0.9 : 0.35} d="M-72-11h6v7h-6zm9 0h6v7h-6z" />
          <path
            className="window"
            fill="#ffd18b"
            opacity={(day + i) % 3 === 0 ? 1 : 0}
            d="M-25-29h6v8h-6zm10 0h6v8h-6zm-37 0h10v8h-10z"
          />
        </g>
      ))}
      <g fill="none" stroke="var(--slate)">
        <path strokeWidth="2" d="M294 99V15m-9 6h19m95 71V47m-6 4h12m246 50V29m-9 5h18" />
        <path strokeWidth=".8" d="M44-7Q154 45 287 21q51 36 107 30l66 23M651 34Q814 69 949-9M651 34Q581 70 523 75" />
        <path strokeWidth="3" d="M327 104V51" />
        <circle cx="327" cy="52" r="8" fill="var(--snow)" strokeWidth="2" />
        <path strokeWidth="4" d="M321 52h12" />
      </g>
      <path
        fill="var(--snow)"
        d="M0 80q16-6 64 2t85 4q7-5 57 3t64 1q18 5 56 7t90-5l41-2q-57 12-203 30H0Zm540 10q53 4 110 2t96-5q27 6 89-2t125-13v48H730Z"
      />
      <path fill="var(--ridge)" d="M0 90q103-6 177 7t192 4L202 120H0Zm630 11q75 6 184-6t146-4v29H774Z" />
    </svg>
  )
}
