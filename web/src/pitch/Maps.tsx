import { clock, playerName, type Match, type Moment } from "../model";
import { home, away } from "./Ground";

export const result: Record<string, string> = {
  own: "Автогол",
  converted: "Серия · Гол",
  missed: "Серия · Промах",
  goal: "Гол",
  woodwork: "Каркас ворот",
  clearance: "Вынос с линии",
  wide: "Мимо ворот",
  save: "Сейв",
};

export function ShotMap({
  m,
  shots,
  open,
}: {
  m: Match;
  shots: Moment[];
  open: (shot: Moment) => void;
}) {
  return (
    <>
      {shots.map((x, j) => (
        <circle
          className="shotdot"
          key={j}
          role="button"
          aria-label={clock(x) + " " + playerName(m, x)}
          tabIndex={0}
          onKeyDown={(ev) => {
            if (ev.key === "Enter") {
              open(x);
            }
          }}
          onClick={() => open(x)}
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
    </>
  );
}

export function HeatMap({
  touches,
  side,
}: {
  touches: NonNullable<Match["touches"]>;
  side: number;
}) {
  return (
    <>
      {touches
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
    </>
  );
}
