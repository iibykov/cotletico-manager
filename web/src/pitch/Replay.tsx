import { useEffect, useState } from "react";
import type { Moment } from "../model";
import { home, away } from "./Ground";
import { planRuns } from "./movement";
import { trajectory, mix, replayDuration } from "./trajectory";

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
  const [homeOut, awayOut] = missing;
  // The parent keys each replay by event and restart count.
  const [runs] = useState(() => planRuns(e, [homeOut, awayOut]));
  const duration = replayDuration(e);
  const [t, setTime] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTime(1);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const step = (at: number) => {
      const u = Math.max(0, Math.min((at - start) / duration, 1));
      setTime(u);
      if (u < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [duration]);

  const [attacker, defender] = e.side ? [away, home] : [home, away];
  const f = trajectory(e, t);
  const {
    x,
    y,
    rx,
    ry,
    own,
    set,
    firstX,
    firstY,
    endX,
    endY,
    pass,
    shot,
    bx,
    by,
    high,
  } = f;
  const { attack, defence } = runs(t);
  return (
    <>
      {attack.map(([x, y], i) => (
        <Token key={"a" + i} x={x} y={y} color={attacker} />
      ))}
      {defence.map(([x, y], i) => (
        <Token key={"d" + i} x={x} y={y} color={defender} />
      ))}
      {!set && <Token x={f.passerX} y={f.passerY} color={attacker} />}
      <Token
        x={f.runnerX}
        y={f.runnerY}
        active
        color={own ? defender : e.context === "keeper" ? "#ffe59f" : attacker}
      />
      <Token x={f.keeperX} y={f.keeperY} color="#ffac46" />
      {!set && pass < 1 && (
        <line
          x1={firstX}
          y1={firstY}
          x2={mix(firstX, rx, pass)}
          y2={mix(firstY, ry, pass)}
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
