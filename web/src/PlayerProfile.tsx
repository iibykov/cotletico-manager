import type { Player } from "./model";

export const labels: Record<string, string> = {
  pass: "Пас",
  vision: "Видение поля",
  finish: "Завершение",
  distance: "Дальний удар",
  dribble: "Дриблинг",
  tackle: "Отбор",
  header: "Игра головой",
  discipline: "Дисциплина",
  reflex: "Реакция вратаря",
  strength: "Сила",
  speed: "Скорость",
  stamina: "Выносливость",
};
const foot = { left: "Левая", right: "Правая", both: "Обе" };
const money = (value: number) =>
  "€" +
  (value / 1e6).toLocaleString("ru-RU", { maximumFractionDigits: 3 }) +
  " млн";
const date = (v: string) => v.split("-").reverse().join(".");

export function MarketTotal({
  players,
  label,
}: {
  players: Player[];
  label: string;
}) {
  const priced = players.flatMap((p) =>
    p.market?.value ? [p.market.value] : [],
  );
  if (!players[0]?.skills) return null;
  return (
    <div className="marketTotal">
      <small>
        {label} · {priced.length}/{players.length}
      </small>
      <strong>
        {priced.length
          ? money(priced.reduce((a, b) => a + b, 0))
          : "Нет оценок"}
      </strong>
    </div>
  );
}

const styles: Record<string, string> = {
  keeper: "Вратарь",
  creator: "Диспетчер",
  dribbler: "Дриблёр",
  runner: "Рывки за спину",
  target: "Игра на завершении",
  stopper: "Отбор мяча",
  balanced: "Универсал",
};
const personality: Record<string, string> = {
  leadership: "Лидерство",
  composure: "Хладнокровие",
  aggression: "Агрессивность",
  consistency: "Стабильность",
};
export function PlayerProfile({
  players,
  index,
  inspect,
}: {
  players: Player[];
  index: number;
  inspect: (index: number) => void;
}) {
  const p = players[index],
    m = p.market!,
    s = m.season;
  return (
    <div className="scout">
      <select
        aria-label="Профиль игрока"
        value={index}
        onChange={(e) => inspect(+e.target.value)}
      >
        {players.map((q, i) => (
          <option key={i} value={i}>
            №{q.number} · {q.name} · {q.pos}
          </option>
        ))}
      </select>
      <div className="between">
        <div>
          <h3>{p.name}</h3>
          <small>
            {[
              p.pos,
              date(p.birth!),
              m.height && m.height + " см",
              m.foot && foot[m.foot],
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </div>
        <strong className="grade" title="Общая оценка по позиции">
          {p.rating}
        </strong>
      </div>
      <div className="marketTotal">
        <small>Transfermarkt {m.date && "· " + date(m.date)}</small>
        <strong>{m.value ? money(m.value) : "Нет оценки"}</strong>
      </div>
      <div className="skillGrid">
        {Object.entries(p.skills!)
          .sort(([a], [b]) =>
            p.role === "G"
              ? Number(b === "reflex") - Number(a === "reflex")
              : 0,
          )
          .map(([k, v]) => (
            <div key={k}>
              <div className="between">
                {labels[k]}
                <b>{v}</b>
              </div>
              <div className="energy">
                <i
                  style={{
                    width: v + "%",
                    background:
                      v >= 85 ? "var(--lime)" : v >= 70 ? "#60dbb2" : "#80a49b",
                  }}
                />
              </div>
            </div>
          ))}
      </div>
      {p.traits && (
        <>
          <h4>Стиль · {styles[p.style!]}</h4>
          <div className="traits">
            {Object.entries(p.traits).map(([k, v]) => (
              <div className="between" key={k}>
                {personality[k]} <b>{v}</b>
              </div>
            ))}
          </div>
          <p className="muted mb-4">
            Игровая модель характера по возрасту, практике и навыкам.
          </p>
        </>
      )}
      <h4>Год до ЧМ · Клубные матчи</h4>
      {s ? (
        <div className="formStrip">
          {[
            [s.minutes_played, "Минут"],
            [s.goals, "Голы"],
            [s.assists, "Ассисты"],
            [s.yellow_cards, "ЖК"],
            [s.red_cards, "КК"],
          ].map(([n, k]) => (
            <div key={k}>
              <b>{n}</b>
              <small>{k}</small>
            </div>
          ))}
        </div>
      ) : (
        <p className="muted">Нет игровых минут в архиве за этот период.</p>
      )}
      <p className="muted">
        Навыки — игровые оценки по позиции, возрасту и доступным данным.{" "}
        {p.adjusted && "Часть оценок уточнена вручную. "}
        {!m.value && "Для базового уровня использован ориентир по сборной. "}
        Архив Transfermarkt на Kaggle охватывает часть соревнований.
      </p>
    </div>
  );
}
