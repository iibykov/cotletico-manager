import { useState } from "react";
import { ArrowLeft, X } from "lucide-react";
import { db, date, type Screen, type Match, type Talk } from "./model";
import { Conditions, Mood } from "./Coaching";
import { MatchView } from "./Match";
import { News } from "./News";
import { Center } from "./analysis/Center";
import { SquadView } from "./Squad";
import { Hub, Leaders, Calendar, Bracket } from "./Tournament";
import { Versus, Team, FixtureRow, Table } from "./ui";

import { Social } from "./room/Social";
import { RoomEntry } from "./room/RoomEntry";
import { Lobby, Members, LinkCheck } from "./room/Lobby";
import { Decisions } from "./room/Decisions";
import { local, useRoom } from "./room/useRoom";

export function Rooms() {
  const [page, setPage] = useState<Screen>("hub");
  const [report, review] = useState<Match>();
  const [talk, choose] = useState<Talk>("trust");
  function go(to: Screen) {
    setPage(to);
    review(undefined);
    window.scrollTo(0, 0);
  }
  function open(m: Match) {
    go("match");
    review(m);
  }

  const connection = useRoom((mode) => {
    if (mode === "prepare" || mode === "interval") choose("trust");
    go("hub");
  });
  const { room, closed, busy, send, error, warn } = connection;
  const g = room?.game;
  const fixture = g && (g.live || g.pending[0]);
  const c = { g: g!, send, open, go, busy };
  const controls = room && g && fixture && (
    <Decisions
      room={room}
      g={g}
      send={send}
      busy={busy}
      go={go}
      talk={talk}
      choose={choose}
    />
  );
  const last = g?.results
    .slice()
    .reverse()
    .find((x) => x.teams.some((t) => room!.players.includes(t)));
  const nav = [
    ["hub", g?.live ? "В матч" : "Обзор"],
    ["calendar", "Календарь"],
    ["tables", "Группы"],
    ["bracket", "Плей-офф"],
    ["leaders", "Лидеры"],
    ["analysis", "Аналитика"],
    ["press", "Газета"],
  ] as const;
  return (
    <div className="app">
      <header>
        <div className="shell bar">
          <div className="brand">
            <img src="/crest.svg?v=2" />
            COTLETICO <span>MANAGER</span>
          </div>
          {g && !closed && (
            <nav>
              {nav.map(([id, label]) => (
                <button
                  key={id}
                  className={page === id ? "active" : ""}
                  onClick={() => go(id)}
                >
                  {label}
                </button>
              ))}
            </nav>
          )}
          {local && (
            <button className="link" onClick={() => location.assign("/")}>
              <ArrowLeft />
              Меню
            </button>
          )}
        </div>
      </header>
      <main className="shell content">
        {closed ? (
          <>
            <h1>Комната закрыта</h1>
            <p>
              Если турнир сохранён, ведущий может снова открыть его в разделе
              «Играть с друзьями».
            </p>
          </>
        ) : !room ? (
          <RoomEntry {...connection} />
        ) : !g ? (
          <Lobby room={room} send={send} busy={busy} warn={warn} />
        ) : (
          <>
            <div className="between mb-4">
              <Team t={room.team} />
              <small>
                {room.players.length} в турнире · {g.results.length} / 64
              </small>
            </div>
            {page === "press" ? (
              <News {...c} />
            ) : page === "analysis" ? (
              <Center {...c} />
            ) : page === "squad" ? (
              <SquadView {...c} />
            ) : page === "calendar" ? (
              <Calendar {...c} />
            ) : page === "bracket" ? (
              <Bracket {...c} />
            ) : page === "tables" ? (
              <div className="cols">
                {Object.keys(db.groups).map((k) => (
                  <Table key={k} k={k} g={g} />
                ))}
              </div>
            ) : page === "leaders" ? (
              <Leaders {...c} />
            ) : report || g.live ? (
              <MatchView
                key={report ? "review" + report.number : "live"}
                {...c}
                replay={report}
                room={controls}
                paused={room.mode === "paused"}
              />
            ) : g.champion ? (
              <Hub {...c} />
            ) : (
              fixture && (
                <div className="cols">
                  <section className="panel pad stack">
                    <div className="meta">
                      {fixture.stage} · {date(fixture)}{" "}
                      <Conditions w={fixture.weather} />
                    </div>
                    <Versus m={fixture} />
                    {controls}
                  </section>
                  <aside className="stack">
                    {last && (
                      <section className="panel">
                        <h3 className="pad">Последний матч друзей</h3>
                        <FixtureRow m={last} open={open} me={g.team} />
                      </section>
                    )}
                    <section className="panel pad">
                      <h3>Ваша сборная</h3>
                      <Mood s={g.squad} />
                    </section>
                  </aside>
                </div>
              )
            )}
            <details className="panel pad mt-5">
              <summary className="cursor-pointer">Участники турнира</summary>
              <div className="mt-4">
                <Members room={room} send={send} />
              </div>
            </details>
          </>
        )}
        {!closed && room?.internet && room.host && room.game && (
          <LinkCheck invite={room.invite} />
        )}
        {!closed && room && <Social room={room} connection={connection} />}
        {!closed && room?.host && (
          <button
            className="secondary mt-5 mx-auto"
            disabled={busy}
            onClick={async () => {
              await send("suspend");
            }}
          >
            Сохранить и выйти всем
          </button>
        )}
        {!closed && room?.host && (
          <button
            className="link mt-5 mx-auto"
            onClick={() => {
              if (
                window.confirm(
                  "Закрыть комнату для всех и удалить её сохранение?",
                )
              )
                send("close");
            }}
          >
            Закрыть комнату
          </button>
        )}
        {error && (
          <button className="error" onClick={() => warn("")}>
            {error}
            <X />
          </button>
        )}
      </main>
    </div>
  );
}
