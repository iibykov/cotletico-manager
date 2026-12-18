import { useEffect, useState } from "react";
import type { Moment } from "../model";
import { home, away } from "./Ground";
import { trajectory, mix, REPLAY_DURATION } from "./trajectory";

function Token({
  x,
  y,
  color,
  active = false,
}: {
  x: number;
  y: number;
  color: string;
  active?: boolean;
}) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse rx="1.8" ry="1.2" cy=".9" fill="#041e1ae0" />
      {active && (
        <circle r="2.65" fill="none" stroke={color} strokeWidth=".38" />
      )}
      <circle r="1.8" fill={color} stroke="#06261f" strokeWidth=".43" />
      <path
        d="M-.9 0 Q0 -1.5 .9 0"
        fill="none"
        stroke="#fff9"
        strokeWidth=".45"
      />
    </g>
  );
}
export function Replay({ e, missing }: { e: Moment; missing: number[] }) {
  const [t, setTime] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTime(1);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const step = (at: number) => {
      const u = Math.min((at - start) / REPLAY_DURATION, 1);
      setTime(u);
      if (u < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, []);

  const [attacker, defender] = e.side ? [away, home] : [home, away];
  const {
    x,
    y,
    own,
    set,
    dir,
    shootout,
    firstX,
    firstY,
    onLine,
    saved,
    endX,
    endY,
    pass,
    shot,
    bx,
    by,
    high,
  } = trajectory(e, t);
  return (
    <>
      {!shootout &&
        [
          [7, 34],
          [28, 14],
          [25, 32],
          [30, 51],
          [51, 19],
          [54, 48],
          [63, 32],
          [76, 12],
          [74, 55],
          ...(set || own ? [[68, 22]] : []),
        ]
          .slice(0, 9 + Number(set || own) - missing[e.side])
          .map(([a, b], i) => (
            <Token
              key={i}
              x={i === 0 && e.context === "keeper" ? 46 : a + t * (i % 4)}
              y={b + dir * t * 2}
              color={attacker}
            />
          ))}
      {!shootout &&
        [
          [36, 30],
          [48, 44],
          [44, 18],
          [64, 9],
          [58, 29],
          [69, 43],
          [85, 18],
          [86, 49],
          [89, 26],
          [88, 39],
        ]
          .slice(Number(own) + missing[1 - e.side])
          .map(([a, b], i) => (
            <Token
              key={i}
              x={
                e.context === "penalty"
                  ? Math.min(83, a)
                  : onLine && a === 88
                    ? mix(99, 104, t * 1.35)
                    : e.context === "free" && a >= 86
                      ? x + 9
                      : mix(a, a + (i % 3) * 2, t)
              }
              y={
                onLine && a === 88
                  ? mix(38, endY, t * 1.4)
                  : e.context === "free" && a >= 86
                    ? mix(y, 34, 0.5) + (a === 86 ? -3.2 : a === 88 ? 3.2 : 0)
                    : b - dir * t * 2
              }
              color={defender}
            />
          ))}
      {!set && <Token x={firstX} y={firstY} color={attacker} />}
      <Token
        x={mix(x - 6, x - 1, pass)}
        y={mix(y + dir * 3, y, pass)}
        active
        color={own ? defender : e.context === "keeper" ? "#ffe59f" : attacker}
      />
      <Token
        x={mix(e.context === "penalty" ? 104.7 : 103, 102, shot)}
        y={mix(34, 34 + dir * (saved ? 1.6 : -1.55), shot)}
        color="#ffac46"
      />
      {!set && (
        <line
          x1={firstX}
          y1={firstY}
          x2={mix(firstX, x, pass)}
          y2={mix(firstY, y, pass)}
          stroke="#fff9"
          strokeWidth=".35"
          strokeDasharray="1 1"
        />
      )}
      {shot > 0 && (
        <line
          x1={x}
          y1={y}
          x2={mix(x, endX, shot)}
          y2={mix(y, endY, shot)}
          stroke="#ffffffe6"
          strokeWidth=".52"
        />
      )}
      <ellipse cx={bx} cy={by + 0.7} rx="1.1" ry=".6" fill="#042a20aa" />
      <circle
        cx={bx}
        cy={by - high}
        r={1.03 + high * 0.12}
        fill="white"
        stroke="#062120"
        strokeWidth=".34"
      />
    </>
  );
}
