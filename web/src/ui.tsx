import {
  db,
  name,
  type Fixture,
  type Match,
  type TournamentState,
} from "./model";
import { ChevronRight } from "lucide-react";
export function Flag({ t }: { t: string }) {
  return <img className="flag" alt="" src={"/flags/" + db.teams[t].flag} />;
}
export function Team({ t }: { t: string }) {
  return (
    <span className="team">
      <Flag t={t} />
      {name(t)}
    </span>
  );
}
export function Versus({ m }: { m: Fixture }) {
  return (
    <div className="versus">
      {m.teams.map((t) => (
        <div key={t}>
          <Flag t={t} />
          <strong>{name(t)}</strong>
        </div>
      ))}
      <b>VS</b>
    </div>
  );
}
export function Table({ g, k }: { g: TournamentState; k: string }) {
  return (
    <div className="panel tablewrap">
      <h3>Группа {k}</h3>
      <table>
        <thead>
          <tr>
            {["#", "Сборная", "И", "В", "Н", "П", "Мячи", "О"].map((x) => (
              <th key={x}>{x}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {g.tables[k].map((r, i) => (
            <tr key={r.team} className={r.team === g.team ? "mine" : ""}>
              <td className={i < 2 ? "lime" : ""}>{i + 1}</td>
              <td>
                <Team t={r.team} />
              </td>
              <td>{r.played}</td>
              <td>{r.win}</td>
              <td>{r.draw}</td>
              <td>{r.loss}</td>
              <td>
                {r.gf}–{r.ga}
              </td>
              <td>
                <b>{r.points}</b>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function FixtureRow({
  m,
  open,
  me,
}: {
  m: Fixture;
  open: (m: Match) => void;
  me: string;
}) {
  const played = "score" in m ? (m as Match) : null;
  return (
    <button
      className={"fixture " + (m.teams.includes(me) ? "mine" : "")}
      disabled={!played}
      onClick={() => played && open(played)}
    >
      <Team t={m.teams[0]} />
      <b>
        {played ? played.score.join(" : ") : m.hour + ":00"}
        {played?.pens && <small>пен. {played.pens.join("–")}</small>}
      </b>
      <Team t={m.teams[1]} />
      {played && <ChevronRight size={14} />}
    </button>
  );
}
