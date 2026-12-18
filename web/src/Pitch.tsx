import { useEffect, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import { clock, name, playerName, type Match, type Moment } from "./model";
import { Flag } from "./ui";
const stripe = "#f4fffab0";
const home = "#d0ff53",
  away = "#6aceff";
const result: Record<string, string> = {
  own: "Автогол",
  converted: "Серия · Гол",
  missed: "Серия · Промах",
  goal: "Гол",
  woodwork: "Каркас ворот",
  clearance: "Вынос с линии",
  wide: "Мимо ворот",
  save: "Сейв",
};
function Ground({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="-4 -4 113 76" className="grass" aria-label="Футбольное поле">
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
      <rect width="105" height="68" fill="url(#turf)" />
      <g fill="none" stroke={stripe} strokeWidth=".26">
        <path d="M0 0H105V68H0ZM52.5 0V68" />
        <circle cx={52.5} cy={34} r={9.15} />
        <circle cx="52.5" cy="34" r=".4" fill="white" />
        {[0, 1].map((side) => (
          <g key={side} transform={side ? "translate(105 68) rotate(180)" : ""}>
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
      {children}
    </svg>
  );
}
const mix = (from: number, to: number, f: number) =>
  from + (to - from) * Math.min(1, Math.max(0, f));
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
function Replay({ e, missing }: { e: Moment; missing: number[] }) {
  const [t, setTime] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTime(1);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const step = (at: number) => {
      const u = Math.min((at - start) / 3100, 1);
      setTime(u);
      if (u < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, []);
  const x = e.x!,
    y = e.y!,
    own = e.kind === "own",
    set = e.context === "free" || e.context === "penalty",
    corner = e.context === "corner" || e.context === "keeper";
  const [attacker, defender] = e.side ? [away, home] : [home, away];
  const dir = (e.minute + (e.player ?? 0)) % 2 ? -1 : 1;
  const shootout = e.kind === "converted" || e.kind === "missed";
  const firstX = set ? x : corner ? 104 : x - 19,
    firstY = set ? y : corner ? (dir > 0 ? 1 : 67) : y + dir * 11;
  const onLine = e.kind === "clearance",
    saved = e.kind === "save";
  const endX = saved
    ? 102.2
    : onLine
      ? 104.6
      : ["wide", "missed"].includes(e.kind)
        ? 108
        : e.kind === "woodwork"
          ? 105
          : 106.4;
  const endY =
    34 +
    dir *
      (["wide", "missed"].includes(e.kind)
        ? 7
        : e.kind === "woodwork"
          ? 3.66
          : saved
            ? 1.6
            : 2.6);
  const pass = Math.min(1, t / 0.49),
    shot = Math.max(0, Math.min(1, (t - 0.52) / 0.29)),
    rebound = Math.max(0, (t - 0.81) / 0.19);
  const bounce = e.kind === "woodwork" || onLine;
  const bx = mix(mix(firstX, x, pass), endX, shot) - (bounce ? rebound * 9 : 0);
  const by =
    mix(mix(firstY, y, pass), endY, shot) + dir * (bounce ? rebound * 4 : 0);
  const high =
    4 * pass * (1 - pass) * (set ? 0 : corner ? 3 : 0.8) +
    4 * shot * (1 - shot) * (set ? 1.8 : 1);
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
export function Pitch({ m }: { m: Match }) {
  const [tab, view] = useState(0),
    [side, change] = useState(0),
    [pick, select] = useState<number | null>(null),
    [version, restart] = useState(0);
  const clips = m.events.filter((e) => e.x != null);
  const goals = clips
    .map((e) => ["goal", "own"].includes(e.kind))
    .lastIndexOf(true);
  const index =
    pick ??
    (!m.pens && m.events.at(-1)?.kind === "end" && goals >= 0
      ? goals
      : clips.length - 1);
  const e = clips[index];
  const shots = clips.filter((x) => x.side === side && x.xg != null);
  if (!m.touches) return null;
  return (
    <section className="panel pad pitchview">
      <div className="tabs">
        {["Повторы", "Удары", "Тепловая карта"].map((x, i) => (
          <button
            key={x}
            className={tab === i ? "active" : ""}
            onClick={() => view(i)}
          >
            {x}
          </button>
        ))}
      </div>
      {tab === 0 ? (
        <div className="between playname">
          <button
            aria-label="Предыдущий момент"
            disabled={index <= 0}
            onClick={() => select(index - 1)}
          >
            <ChevronLeft />
          </button>
          {e ? (
            <>
              <Flag t={m.teams[e.kind === "own" ? 1 - e.side : e.side]} />
              <select
                aria-label="Выбрать момент"
                value={index}
                onChange={(ev) => select(+ev.target.value)}
              >
                {clips.map((x, j) => (
                  <option key={j} value={j}>
                    {clock(x)} · {playerName(m, x)} · {result[x.kind]}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <small>Ожидаем первый удар</small>
          )}
          <button
            aria-label="Следующий момент"
            disabled={index >= clips.length - 1}
            onClick={() => select(index + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      ) : (
        <div className="teamselect">
          {m.teams.map((t, i) => (
            <button
              className={side === i ? "active" : ""}
              key={t}
              onClick={() => change(i)}
            >
              <Flag t={t} />
              {name(t)}
            </button>
          ))}
        </div>
      )}
      <Ground>
        {tab === 0 &&
          (e ? (
            <Replay
              key={index + "-" + version}
              e={e}
              missing={[0, 1].map(
                (side) =>
                  m.events
                    .slice(0, m.events.indexOf(e))
                    .filter(
                      (x) =>
                        x.side === side && ["red", "second"].includes(x.kind),
                    ).length,
              )}
            />
          ) : (
            <circle cx="52.5" cy="34" r="1" fill="white" />
          ))}
        {tab === 1 &&
          shots.map((x, j) => (
            <circle
              className="shotdot"
              key={j}
              role="button"
              aria-label={clock(x) + " " + playerName(m, x)}
              tabIndex={0}
              onKeyDown={(ev) => {
                if (ev.key === "Enter") {
                  select(clips.indexOf(x));
                  view(0);
                }
              }}
              onClick={() => {
                select(clips.indexOf(x));
                view(0);
              }}
              cx={x.x}
              cy={x.y}
              r={1.15 + Math.sqrt(x.xg!) * 2.1}
              stroke="#051e19"
              strokeWidth=".3"
              fill={
                x.kind === "goal"
                  ? home
                  : ["save", "clearance"].includes(x.kind)
                    ? away
                    : "#ffb06a"
              }
            >
              <title>
                {clock(x)} · {playerName(m, x)} · {result[x.kind]} ·{" "}
                {x.xg?.toFixed(2)} xG
              </title>
            </circle>
          ))}
        {tab === 2 &&
          m.touches
            .filter(([team]) => team === side)
            .map(([, x, y], j) => (
              <circle
                cx={x}
                cy={y}
                key={j}
                r="12"
                opacity=".56"
                fill="url(#warm)"
              />
            ))}
      </Ground>
      {tab === 0 ? (
        <div className="between pitchinfo">
          <small>
            {e
              ? name(m.teams[e.side]) +
                (e.xg ? " · " + e.xg.toFixed(2) + " xG" : "")
              : "Атака слева направо →"}
          </small>
          {pick !== null && (
            <button className="link" onClick={() => select(null)}>
              Авто
            </button>
          )}
          <button
            disabled={!e}
            className="link"
            onClick={() => restart(version + 1)}
          >
            <RotateCcw /> Повторить
          </button>
        </div>
      ) : tab === 1 ? (
        <p className="pitchinfo">
          <span className="lime">Голы</span> ·{" "}
          <span style={{ color: away }}>В створ</span> ·{" "}
          <span style={{ color: "#ffb06a" }}>Мимо</span> · Нажмите на удар для
          повтора
        </p>
      ) : (
        <p className="pitchinfo">Зоны владения и ударов · Атака →</p>
      )}
    </section>
  );
}
