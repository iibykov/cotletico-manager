import { CloudRain, Wind, Sun, ThermometerSun } from "lucide-react";
import { type Weather, type Talk, type Squad } from "./model";

const messages = {
  trust: [
    "Поддержать",
    "Прибавляет уверенности, особенно если команда уступает.",
  ],
  focus: ["Сосредоточиться", "Защитники чаще мешают сопернику выйти на удар."],
  push: [
    "Зажечь команду",
    "Больше угрозы впереди, выше усталость и риск контратак.",
  ],
} as const;
export function Talks({
  choice,
  onChoose,
  busy,
}: {
  choice: Talk;
  onChoose: (t: Talk) => void;
  busy: boolean;
}) {
  return (
    <div className="talks">
      <div className="tabs">
        {(Object.keys(messages) as Talk[]).map((t) => (
          <button
            key={t}
            disabled={busy}
            className={choice === t ? "active" : ""}
            aria-pressed={choice === t}
            onClick={() => onChoose(t)}
          >
            {messages[t][0]}
          </button>
        ))}
      </div>
      <p>{messages[choice][1]}</p>
    </div>
  );
}
export function Conditions({ w }: { w?: Weather }) {
  if (!w) return null;
  const [Icon, label, detail] = {
    wind: [Wind, "Ветер", "Длинные передачи менее надёжны"],
    hot: [ThermometerSun, "Жара", "Быстрее уходит энергия"],
    rain: [CloudRain, "Дождь", "Скользкий газон, больше ошибок и повреждений"],
    clear: [Sun, "Ясно", "Обычные условия"],
  }[w.kind] as [typeof Sun, string, string];
  return (
    <span className="weather" title={detail}>
      <Icon />
      {label} · {w.temp}°C
    </span>
  );
}
export function Mood({ s }: { s: Squad }) {
  const chemistry = s.previous.length
    ? 40 +
      5 * s.xi.filter((id) => id !== null && s.previous.includes(id)).length
    : 60;
  return (
    <div className="mood">
      {[
        ["Мораль", s.morale],
        ["Сыгранность", chemistry],
      ].map(([label, val]) => (
        <div key={label}>
          <div className="between">
            {label}
            <b>{val}</b>
          </div>
          <div className="meter">
            <i style={{ width: val + "%" }} />
          </div>
        </div>
      ))}
    </div>
  );
}
