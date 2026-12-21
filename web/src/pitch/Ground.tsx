import type { ReactNode } from "react";

const stripe = "#f4fffab0";
export const home = "#d0ff53",
  away = "#6aceff";
export function Ground({
  children,
  box = "-4 -4 113 76",
  transform,
}: {
  children: ReactNode;
  box?: string;
  transform?: string;
}) {
  return (
    <svg viewBox={box} className="grass" aria-label="Футбольное поле">
      <defs>
        <pattern
          id="turf"
          width="17.5"
          height="68"
          patternUnits="userSpaceOnUse"
        >
          <rect width="8.75" height="68" fill="white" opacity=".034" />
        </pattern>
        <pattern
          id="net"
          width=".75"
          height=".75"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M.75 0H0V.75"
            stroke={stripe}
            strokeWidth=".15"
            fill="none"
          />
        </pattern>
        <radialGradient id="warm">
          <stop stopColor="#ff501d" stopOpacity=".96" />
          <stop offset=".27" stopColor="#ffd137" stopOpacity=".7" />
          <stop offset=".57" stopColor="#b6ff33" stopOpacity=".28" />
          <stop offset="1" stopColor="#81ec46" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g transform={transform}>
        <rect width="105" height="68" fill="url(#turf)" />
        <g fill="none" stroke={stripe} strokeWidth=".26">
          <path d="M0 0H105V68H0ZM52.5 0V68" />
          <circle cx={52.5} cy={34} r={9.15} />
          <circle cx="52.5" cy="34" r=".4" fill="white" />
          {[0, 1].map((side) => (
            <g
              key={side}
              transform={side ? "translate(105 68) rotate(180)" : ""}
            >
              <path d="M0 13.84H16.5V54.16H0M0 24.84H5.5V43.16H0 M16.5 26.69A9.15 9.15 0 0 1 16.5 41.31M0 1Q1 1 1 0M0 67Q1 67 1 68" />
              <circle cx="11" cy="34" r=".33" fill="white" />
              <rect
                x="-2.3"
                y="30.34"
                width="2.3"
                height="7.32"
                fill="url(#net)"
                stroke="white"
                strokeWidth=".5"
              />
            </g>
          ))}
        </g>
      </g>
      {children}
    </svg>
  );
}
