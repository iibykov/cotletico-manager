import { createRoot } from "react-dom/client";
import { useEffect, useState, useRef } from "react";
import {
  ChartNoAxesCombined,
  Newspaper,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  ChevronRight,
  FastForward,
  History,
  House,
  Users,
  Medal,
  Play,
  Settings2,
  Shirt,
  Table2,
  Trophy,
  Waypoints,
  X,
  LoaderCircle,
} from "lucide-react";
import "@fontsource-variable/manrope";
import "@fontsource-variable/oswald";
import "./style.css";
import {
  type Game,
  type Screen,
  type Match,
  type Save,
  api,
  db,
  init,
  initialLanguage,
  selectEdition,
  selectLanguage,
  type Language,
  name,
  clock,
} from "./model";
import { Team, Table } from "./ui";
import { Choose, Hub, Leaders, Calendar, Bracket } from "./Tournament";
import { Rooms } from "./Room";
import { local } from "./room/useRoom";
import { MatchView } from "./Match";
import { News } from "./News";
import { Center } from "./analysis/Center";
import { SquadView } from "./Squad";

function App() {
  const [page, setPage] = useState<Screen>("home");
  const [g, update] = useState<Game>();
  const [saves, history] = useState<Save[]>([]);
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const lock = useRef(false);
  const [language, setLanguage] = useState<Language>(initialLanguage);
  const [engine, chooseEngine] = useState(
    localStorage.getItem("engine") || "spatial",
  );
  const [settings, show] = useState(false);
  const [replay, review] = useState<Match>();
  const [speed, setSpeed] = useState(
    Number(localStorage.getItem("speed")) || 1,
  );
  const [seed, input] = useState(localStorage.getItem("seed") || "");
  const [autoplay, autostart] = useState(false);
  const refresh = () =>
    api<Save[]>("games")
      .then(history)
      .catch((e) => warn(e.message));
  useEffect(() => {
    refresh();
  }, []);
  useEffect(() => {
    localStorage.setItem("speed", String(speed));
    localStorage.setItem("seed", seed);
  }, [speed, seed]);
  function go(p: Screen) {
    if (p === "home" || p === "history") refresh();
    if (p === "home") void selectEdition(2022, language);
    setPage(p);
    review(undefined);
    if (p !== "match") autostart(false);
    window.scrollTo(0, 0);
  }
  async function request(url: string, body?: object) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    warn("");
    try {
      const res = await api<Game>(url, body);
      await selectEdition(res.edition, language);
      const next = { ...g, ...res } as Game;
      update(next);
      return next;
    } catch (e) {
      warn((e as Error).message);
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  async function start(team: string | null) {
    if (
      await request("games", {
        team,
        engine,
        ...(seed !== "" ? { seed: Number(seed) } : {}),
      })
    )
      go("hub");
  }
  async function load(id: number) {
    const result = await request("games/" + id);
    if (result) go(result.live ? "match" : "hub");
  }
  async function send(action: string, extra?: object) {
    const v = await request("games/" + g!.id, {
      action,
      rev: g!.rev,
      ...extra,
    });
    if (v && action === "start") autostart(true);
    return v;
  }
  function open(m: Match) {
    go("match");
    review(m);
  }
  const c = { g: g!, go, send, open, busy };
  const active = saves.find((s) => !s.champion);
  const playing = !!g && !["home", "choose", "history"].includes(page);
  const nav = [
    ["hub", "Обзор", House],
    ["squad", "Состав", Shirt],
    ["calendar", "Календарь", CalendarDays],
    ["tables", "Группы", Table2],
    ["bracket", "Плей-офф", Waypoints],
    ["leaders", "Лидеры", Medal],
    ["analysis", "Аналитика", ChartNoAxesCombined],
    ["press", "Газета", Newspaper],
  ] as const;
  const home = page === "home";
  return (
    <div className={home ? "home" : "app"}>
      <header>
        <div className="shell bar">
          <button
            className="brand"
            onClick={() => go("home")}
            aria-label="Главное меню"
          >
            <img src="/crest.svg?v=2" />
            COTLETICO <span>MANAGER</span>
          </button>
          {playing && (
            <nav>
              {nav
                .filter(
                  ([id]) =>
                    (id !== "analysis" || g.engine === "spatial") &&
                    (id !== "squad" ||
                      (!g.champion &&
                        (g.live || g.pending[0]).teams.includes(g.team))),
                )
                .map(([id, label, Icon]) => (
                  <button
                    key={id}
                    className={id === page ? "active" : ""}
                    onClick={() => go(id)}
                  >
                    <Icon />
                    {label}
                  </button>
                ))}
            </nav>
          )}
          <div className="tools">
            {!playing && !home && (
              <button className="link" onClick={() => go("home")}>
                <ArrowLeft />
                Меню
              </button>
            )}
            {playing && g.live && page !== "match" && (
              <button className="link" onClick={() => go("match")}>
                {clock(g.live)} В матч
              </button>
            )}
            {home && (
              <button onClick={() => go("history")}>
                <History />
                История
              </button>
            )}
            <button aria-label="Настройки" onClick={() => show(true)}>
              <Settings2 />
              {home && <span>Настройки</span>}
            </button>
          </div>
        </div>
      </header>
      {home ? (
        <main className="shell hero">
          <div className="eyebrow">
            <span /> Чемпионат мира · Катар 2022 · v{db.shapes ? "2.2" : "2.0"}
          </div>
          <h1>
            COTLETICO
            <br />
            <em>MANAGER</em>
          </h1>
          <div className="menu">
            {active && (
              <button
                className="primary"
                disabled={busy}
                onClick={() => load(active.id)}
              >
                <Play fill="currentColor" />
                Продолжить · {name(active.team!)}
                <ArrowRight />
              </button>
            )}
            <button
              className={active ? "secondary" : "primary"}
              disabled={busy}
              onClick={() => go("choose")}
            >
              <Trophy />
              Новая игра
              <ArrowRight />
            </button>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => start(null)}
            >
              <FastForward />
              Быстрая симуляция
              <ChevronRight />
            </button>
            <button
              className="secondary"
              onClick={() => (location.hash = "friends")}
            >
              <Users />
              Играть с друзьями
              <ChevronRight />
            </button>
          </div>
        </main>
      ) : (
        <main className="shell content">
          {page === "choose" && <Choose start={start} busy={busy} />}
          {page === "history" && (
            <>
              <h1>История турниров</h1>
              {saves.some((x) => x.champion) && (
                <section className="panel pad mb-5">
                  <h3>Зал славы</h3>
                  <p className="muted">
                    Завершено турниров ·{" "}
                    {saves.filter((s) => s.champion).length}　Ваши титулы ·{" "}
                    {
                      saves.filter((s) => s.team && s.champion === s.team)
                        .length
                    }
                  </p>
                  {Array.from(new Set(saves.map((s) => s.champion))).map(
                    (t) =>
                      t && (
                        <div className="row" key={t}>
                          <Team t={t} />
                          <strong className="lime ml-auto">
                            {saves.filter((s) => s.champion === t).length} 🏆
                          </strong>
                        </div>
                      ),
                  )}
                </section>
              )}
              <div className="stack">
                {!saves.length && (
                  <div className="panel pad">
                    <h3>Пока нет сохранений</h3>
                    <button
                      className="primary mt-5"
                      onClick={() => go("choose")}
                    >
                      Новая игра <ArrowRight />
                    </button>
                  </div>
                )}
                {saves.map((s) => (
                  <button
                    key={s.id}
                    disabled={busy}
                    className="save panel pad"
                    onClick={() => load(s.id)}
                  >
                    {s.team ? <Team t={s.team} /> : <b>Симуляция</b>}
                    <small>
                      {new Date(s.updated * 1000).toLocaleString("ru-RU")}
                    </small>
                    {s.champion ? (
                      <span className="lime team">
                        <Trophy size={18} />
                        {name(s.champion)}
                      </span>
                    ) : (
                      <span>Сыграно {s.played} / 64</span>
                    )}
                    <ChevronRight />
                  </button>
                ))}
              </div>
            </>
          )}
          {page === "press" && <News {...c} />}
          {page === "analysis" && <Center {...c} />}
          {page === "hub" && <Hub {...c} />}
          {page === "squad" && <SquadView {...c} />}
          {page === "match" && (replay || g?.live) && (
            <MatchView
              key={replay ? "report" : "live"}
              {...c}
              replay={replay}
              autoplay={autoplay}
              settings={settings}
              speed={speed}
              setSpeed={setSpeed}
            />
          )}
          {page === "calendar" && <Calendar {...c} />}
          {page === "bracket" && <Bracket {...c} />}
          {page === "leaders" && <Leaders {...c} />}
          {page === "tables" && (
            <>
              <h1>Групповой этап</h1>
              <div className="cols">
                {Object.keys(db.groups).map((k) => (
                  <Table key={k} g={g!} k={k} />
                ))}
              </div>
            </>
          )}
        </main>
      )}
      {home ? (
        <footer className="shell">
          <span>32 сборные</span>
          <i /> <span>64 матча</span>
          <i />
          <span>1 кубок</span>
        </footer>
      ) : (
        playing && (
          <footer className="shell">
            <span>Катар 2022 · №{g.id}</span>
            <span className="ml-auto">Автосохранение · Seed {g.seed}</span>
          </footer>
        )
      )}
      {settings && (
        <div className="overlay" onClick={() => show(false)}>
          <div
            className="panel pad dialog"
            role="dialog"
            aria-label="Настройки"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="between">
              <h2>Настройки</h2>
              <button aria-label="Закрыть" onClick={() => show(false)}>
                <X />
              </button>
            </div>
            <label className="slider block">
              Имена футболистов
              <select
                value={language}
                onChange={(e) => {
                  const next = e.target.value as Language;
                  selectLanguage(next);
                  localStorage.setItem("playerNames", next);
                  setLanguage(next);
                }}
              >
                <option value="auto">
                  По языку браузера ({navigator.language})
                </option>
                <option value="ru">Русский</option>
                <option value="original">Оригинальное написание</option>
              </select>
            </label>
            <label className="slider block">
              Движок новых турниров
              <select
                value={engine}
                onChange={(e) => {
                  chooseEngine(e.target.value);
                  localStorage.setItem("engine", e.target.value);
                }}
              >
                <option value="spatial">
                  {db.shapes ? "2.2" : "2.0"} · Живой футбол
                </option>
                <option value="classic">Классический</option>
              </select>
            </label>
            <label className="slider block">
              Скорость трансляции
              <select
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
              >
                {[1, 2, 4, 8].map((n) => (
                  <option key={n} value={n}>
                    ×{n}
                  </option>
                ))}
              </select>
            </label>
            <label className="slider block">
              Seed для новых турниров
              <input
                placeholder="Случайный"
                value={seed}
                onChange={(e) =>
                  input(e.target.value.replace(/\D/g, "").slice(0, 9))
                }
              />
            </label>
            <p className="muted">
              Одинаковое число позволяет переиграть турнир с теми же начальными
              условиями. Оставьте поле пустым для случайного старта.
            </p>
            <details className="credits">
              <summary>Об игре и источниках данных</summary>
              <p>
                Бесплатный футбольный менеджер. Рыночные оценки и клубная
                статистика взяты из архива Transfermarkt на{" "}
                <a
                  href="https://www.kaggle.com/datasets/davidcariboo/player-scores"
                  target="_blank"
                  rel="noreferrer"
                >
                  Kaggle · David Cariboo
                </a>
                . Учтены оценки и матчи до 20 ноября 2022 года. Навыки
                рассчитаны авторами игры.
              </p>
              <p>
                Заявки ЧМ-2022 взяты из{" "}
                <a
                  href="https://github.com/jfjelstul/worldcup"
                  target="_blank"
                  rel="noreferrer"
                >
                  The Fjelstul World Cup Database
                </a>
                , © 2023 Joshua C. Fjelstul, Ph.D. Выборка с переводами имён
                доступна по{" "}
                <a
                  href="https://creativecommons.org/licenses/by-sa/4.0/"
                  target="_blank"
                  rel="noreferrer"
                >
                  CC BY-SA 4.0
                </a>
                .
              </p>
              <p>
                Старые карьеры продолжаются с исходными составами и рейтингами.
              </p>
            </details>
            <button className="primary full mt-5" onClick={() => show(false)}>
              Готово <ArrowRight />
            </button>
          </div>
        </div>
      )}
      {busy && page !== "match" && (
        <div className="loader">
          <LoaderCircle className="animate-spin" />
        </div>
      )}
      {error && (
        <button className="error" onClick={() => warn("")}>
          {error}
          <X />
        </button>
      )}
    </div>
  );
}
const root = createRoot(document.getElementById("root")!);
window.addEventListener("hashchange", () => location.reload());
init()
  .then(() =>
    root.render(
      location.hash === "#friends" ||
        location.hash.startsWith("#room=") ||
        !local ? (
        <Rooms />
      ) : (
        <App />
      ),
    ),
  )
  .catch(() =>
    root.render(
      <div className="pad">
        Сервер игры недоступен.{" "}
        <button onClick={() => location.reload()}>Повторить</button>
      </div>,
    ),
  );
