import { useEffect, useMemo, useRef, useState } from "react";
import { Ground, home, away } from "./Ground";
import { actions, ballAt, frames, sequence, type Frame } from "./filmData";
import { clock, db, name, type Match } from "../model";
import { mix, smooth } from "./trajectory";

function Scene({
  m,
  f,
  prev,
  t,
}: {
  m: Match;
  f: Frame;
  prev: Frame;
  t: number;
}) {
  const start =
    f.kind === 0 || f.kind === 12 || prev.index + 1 !== f.index ? f : prev;
  const { x, y, z } = ballAt(start, f, t);
  const shot = [6, 7, 8, 13, 14, 15, 16].includes(f.kind);
  const author = f.kind === 15 ? f.q : f.p;
  const attacking = f.kind === 15 ? 1 - f.side : f.side;
  return (
    <Ground>
      {f.players.map((p) => {
        const a =
          start.players.find((q) => q.id === p.id && q.side === p.side) ?? p;
        // The keeper reacts after release, and must reach a saved ball at contact.
        const fraction =
          shot && p.side !== f.side && p.id === f.q
            ? smooth((t - 0.09) / 0.6)
            : t;
        const u = mix(a.x, p.x, fraction),
          v = mix(a.y, p.y, fraction);
        const player = db.teams[m.teams[p.side]].players[p.id];
        const color = player.role === "G" ? "#ffc16a" : p.side ? away : home;
        return (
          <g transform={`translate(${u} ${v})`} key={p.side + "-" + p.id}>
            <title>{player.name}</title>
            <ellipse cy={1} rx={2} ry={1.2} fill="#0716119f" />
            {p.id === author && p.side === attacking && (
              <circle r={2.9} fill="none" stroke={color} strokeWidth=".45" />
            )}
            <circle r={1.94} fill={color} stroke="#06261f" strokeWidth=".33" />
            <text
              y=".78"
              fontSize="2.15"
              fontWeight="900"
              textAnchor="middle"
              fill="#051918"
            >
              {player.number}
            </text>
          </g>
        );
      })}
      <ellipse cx={x} cy={y + 0.6} rx="1.25" ry=".62" fill="#031e18ac" />
      <circle
        cx={x}
        cy={y - z}
        r={1 + z * 0.13}
        fill="white"
        stroke="#00150b"
        strokeWidth=".3"
      />
    </Ground>
  );
}
export function Film({ m, focus }: { m: Match; focus?: number }) {
  const live = focus == null && m.events.at(-1)?.kind !== "end";
  const [mode, setMode] = useState(0),
    [speed, setSpeed] = useState(1),
    [paused, pause] = useState(
      () => matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
  const all = useMemo(() => frames(m), [m.track]);
  const data = useMemo(() => sequence(all, mode, focus), [all, mode, focus]);
  const cursor = useRef(0),
    [at, seek] = useState(0);
  function jump(n: number) {
    cursor.current = n;
    seek(n);
  }
  useEffect(() => {
    if (!data.length || paused) return;
    let last = performance.now(),
      id = 0;
    if (live && data.length - cursor.current > 12)
      jump(Math.max(0, data.length - 6));
    function tick(now: number) {
      const duration = live
        ? Math.min(310, 600 / Math.max(1, data.length - cursor.current))
        : focus != null
          ? 670
          : mode
            ? 490
            : 360;
      const n = Math.min(
        data.length,
        cursor.current + (Math.max(0, now - last) * speed) / duration,
      );
      last = now;
      jump(n);
      if (n < data.length) id = requestAnimationFrame(tick);
    }
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [data, paused, speed, live, focus, mode]);
  const i = Math.min(data.length - 1, Math.floor(at)),
    f = data[i];
  const ended = at >= data.length && !live;
  return (
    <div className="film">
      {focus == null && (
        <div className="between filmControls">
          <select
            aria-label="Режим просмотра"
            value={mode}
            onChange={(e) => {
              setMode(+e.target.value);
              jump(0);
              pause(false);
            }}
          >
            <option value="0">Весь матч</option>
            <option value="1">Расширенный обзор</option>
            <option value="2">Ключевые моменты</option>
          </select>
          <select
            aria-label="Скорость повтора"
            value={speed}
            onChange={(e) => setSpeed(+e.target.value)}
          >
            {[0.5, 1, 2, 4, 8].map((n) => (
              <option value={n} key={n}>
                ×{n}
              </option>
            ))}
          </select>
        </div>
      )}
      {f ? (
        <Scene m={m} f={f} prev={data[i - 1] || f} t={at - i} />
      ) : (
        <Ground>
          <circle cx={52.5} cy={34} r={1} fill="white" />
        </Ground>
      )}
      {f && (
        <>
          <div className="between filmLabel">
            <b
              style={{
                color: (f.kind === 15 ? 1 - f.side : f.side) ? away : home,
              }}
            >
              {clock(f)} ·{" "}
              {f.kind === 15
                ? db.teams[m.teams[1 - f.side]].players[f.q].short
                : db.teams[m.teams[f.side]].players[f.p].short}
            </b>
            <span>{actions[f.kind]}</span>
            {paused && focus != null && (
              <button className="link" onClick={() => pause(false)}>
                Смотреть
              </button>
            )}
          </div>
          {focus == null && (
            <div className="filmBar">
              <button
                className="link"
                aria-label="Управление повтором"
                onClick={() => {
                  if (ended) jump(0);
                  pause(!ended && !paused);
                }}
              >
                {ended ? "↻" : paused ? "▶" : "Ⅱ"}
              </button>
              <input
                type="range"
                min="0"
                max={data.length}
                step=".05"
                value={Math.min(at, data.length)}
                aria-label="Позиция просмотра"
                onChange={(e) => {
                  jump(+e.target.value);
                  pause(true);
                }}
              />
              {live && (
                <button
                  className="link"
                  onClick={() => {
                    jump(Math.max(0, data.length - 1));
                    pause(false);
                  }}
                >
                  В эфир
                </button>
              )}
            </div>
          )}
        </>
      )}
      {!f && (
        <p className="muted">
          {live
            ? "Ожидаем первый эпизод"
            : "Нет моментов для выбранного обзора"}
        </p>
      )}
      {focus == null && !(f && f.kind >= 12 && f.kind <= 14) && (
        <small className="between">
          <span style={{ color: home }}>{name(m.teams[0])} →</span>
          <span style={{ color: away }}>← {name(m.teams[1])}</span>
        </small>
      )}
    </div>
  );
}
