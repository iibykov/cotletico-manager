import { useEffect, useMemo, useRef, useState } from "react";
import { Ground, home, away } from "./Ground";
import { actions, ballAt, frames, sequence, type Frame } from "./filmData";
import { clock, db, name, type Match } from "../model";
import { Maximize2, Minimize2 } from "lucide-react";
import { actionDuration, camera, runningPosition } from "./camera";
import { mix, smooth } from "./trajectory";

function Scene({
  m,
  f,
  prev,
  prior,
  next,
  angle,
  goalSide,
  t,
}: {
  m: Match;
  f: Frame;
  prev: Frame;
  prior?: Frame;
  next?: Frame;
  angle: number;
  goalSide: number;
  t: number;
}) {
  const start =
    f.kind === 0 || f.kind === 12 || prev.index + 1 !== f.index ? f : prev;
  const { x, y, z } = ballAt(start, f, t);
  const cam = camera(
    angle,
    mix(start.x, f.x, smooth(t)),
    mix(start.y, f.y, smooth(t)),
    goalSide,
  );
  const [bx, by] = cam.project(x, y);
  const shot = [6, 7, 8, 13, 14, 15, 16].includes(f.kind);
  const author = f.kind === 15 ? f.q : f.p;
  const attacking = f.kind === 15 ? 1 - f.side : f.side;
  return (
    <Ground box={cam.box} transform={cam.transform}>
      {f.players.map((p) => {
        const a =
          start.players.find((q) => q.id === p.id && q.side === p.side) ?? p;
        // The keeper reacts after release, and must reach a saved ball at contact.
        const fraction =
          shot && p.side !== f.side && p.id === f.q
            ? smooth((t - 0.09) / 0.6)
            : t;
        const same = (q: typeof p) => q.id === p.id && q.side === p.side;
        const before =
          prior && prior.index + 1 === start.index && start.kind !== 0
            ? prior.players.find(same)
            : undefined;
        const after =
          next && f.index + 1 === next.index && next.kind !== 0
            ? next.players.find(same)
            : undefined;
        function coord(axis: "x" | "y") {
          if (f.kind === 3 && p.id === author && p.side === attacking)
            return mix(a[axis], p[axis], fraction);
          return runningPosition(
            a[axis],
            p[axis],
            before?.[axis] ?? a[axis],
            after?.[axis] ?? p[axis],
            fraction,
          );
        }
        const [u, v] = cam.project(coord("x"), coord("y"));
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
      <ellipse cx={bx} cy={by + 0.6} rx="1.25" ry=".62" fill="#031e18ac" />
      <circle
        cx={bx}
        cy={by - z}
        r={1 + z * 0.13}
        fill="white"
        stroke="#00150b"
        strokeWidth=".3"
      />
    </Ground>
  );
}
export function Film({
  m,
  focus,
  control,
  pace,
}: {
  m: Match;
  focus?: number;
  control?: () => void;
  pace?: number;
}) {
  const screen = useRef<HTMLDivElement>(null);
  const [full, expand] = useState(false),
    [angle, choose] = useState(focus != null ? 1 : 0);
  const [slow, slowDown] = useState(true);
  function leave() {
    expand(false);
    if (
      document.fullscreenElement === screen.current &&
      document.fullscreenElement
    )
      void document.exitFullscreen();
  }
  async function toggle() {
    if (full) {
      leave();
      return;
    }
    expand(true);
    try {
      await screen.current?.requestFullscreen?.();
    } catch {
      /* CSS fallback for mobile */
    }
  }
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") leave();
    }
    function resize() {
      expand(document.fullscreenElement === screen.current);
    }
    document.addEventListener("fullscreenchange", resize);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("fullscreenchange", resize);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  useEffect(() => {
    if (m.halftime && full) leave();
  }, [m.halftime]);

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
    if (live && cursor.current === 0 && data.length > 16) jump(data.length - 6);
    const latest = m.events.at(-1);
    const hold =
      latest?.minute === m.minute &&
      ["goal", "own", "clearance", "woodwork"].includes(latest.kind);
    const windowMs =
      pace == null ? 430 : hold ? 3150 : pace === 8 ? 440 : 2850 / pace;
    const queue = data.slice(Math.floor(cursor.current));
    const total = queue.reduce(
      (sum, q, k) =>
        sum +
        actionDuration(
          q,
          queue[k - 1] || q,
          slow &&
            queue.slice(k, k + 3).some((r) => [7, 13, 15].includes(r.kind)),
        ),
      0,
    );
    const scale = live
      ? Math.min(1, windowMs / Math.max(1, total))
      : focus != null
        ? 1.32
        : 1;
    function tick(now: number) {
      const j = Math.min(data.length - 1, Math.floor(cursor.current));
      const here = data[j];
      const close =
        slow && data.slice(j, j + 3).some((q) => [7, 13, 15].includes(q.kind));
      const normal = actionDuration(here, data[j - 1] || here, close);
      const duration = normal * scale;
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
  }, [data, paused, speed, live, focus, mode, slow, pace]);
  const i = Math.min(data.length - 1, Math.floor(at)),
    f = data[i];
  const ended = at >= data.length && !live;
  const goalSide =
    focus != null && all[focus]?.kind !== 13 && all[focus]?.kind !== 14
      ? all[focus]?.side || 0
      : 0;
  const score = [0, 0];
  if (full && f)
    for (const e of m.events)
      if (
        ["goal", "own"].includes(e.kind) &&
        e.frame != null &&
        e.frame <= f.index - (at - i < 0.69 ? 1 : 0)
      )
        score[e.side]++;
  return (
    <div ref={screen} className={"film " + (full ? "expanded" : "")}>
      {full && (
        <div className="theatreScore">
          <b style={{ color: home }}>{name(m.teams[0])}</b> {score.join(" – ")}{" "}
          <b style={{ color: away }}>{name(m.teams[1])}</b>
        </div>
      )}
      <div className="cameraTools">
        <select
          aria-label="Камера"
          value={angle}
          onChange={(e) => {
            choose(+e.target.value);
            if (focus != null) {
              jump(0);
              pause(false);
            }
          }}
        >
          <option value="0">Всё поле</option>
          <option value="1">За мячом</option>
          <option value="2">Из-за ворот</option>
        </select>
        <label>
          <input
            type="checkbox"
            checked={slow}
            onChange={(e) => slowDown(e.target.checked)}
          />{" "}
          Замедлять голы
        </label>
        <button
          className="link"
          aria-label={full ? "Свернуть" : "Во весь экран"}
          onClick={toggle}
        >
          {full ? <Minimize2 /> : <Maximize2 />}
        </button>
      </div>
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
        <Scene
          m={m}
          f={f}
          angle={angle}
          goalSide={goalSide}
          prior={data[i - 2]}
          next={data[i + 1]}
          prev={data[i - 1] || f}
          t={at - i}
        />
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
          {full && control && (
            <button className="secondary" onClick={control}>
              Пауза / продолжить матч
            </button>
          )}
          {(focus == null || full) && (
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
      {focus == null && angle !== 2 && !(f && f.kind >= 12 && f.kind <= 14) && (
        <small className="between">
          <span style={{ color: home }}>{name(m.teams[0])} →</span>
          <span style={{ color: away }}>← {name(m.teams[1])}</span>
        </small>
      )}
    </div>
  );
}
