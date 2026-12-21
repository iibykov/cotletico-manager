import { db, type Match, type Moment } from "../model";

export function variants(m: Match, e: Moment, n: number) {
  // A stable rotation for each fixture. Reopening or rewinding does not roll new lines.
  let key = m.commentaryKey ?? m.number * 271 + m.teams.join("").length;
  for (const ch of e.kind) key = Math.imul(key ^ ch.charCodeAt(0), 16777619);
  const offset = (key ^ (key >>> 16)) >>> 0;
  return (...options: string[]) => options[(offset + n) % options.length];
}

export function matchCall(
  m: Match,
  e: Moment,
  index: number,
  pick: (...lines: string[]) => string,
) {
  const { side, kind } = e;
  const ps = db.teams[m.teams[side]].players;
  const rivals = db.teams[m.teams[1 - side]].players;
  const short = e.player == null ? "" : ps[e.player]?.short || "";
  const player = short.charAt(0).toUpperCase() + short.slice(1);
  const partner = e.other == null ? "" : ps[e.other]?.short;
  const opponent = e.rival == null ? "" : rivals[e.rival].short;
  const keeper = e.keeper == null ? "Вратарь" : rivals[e.keeper].short;
  switch (kind) {
    case "wall":
      return pick(
        `Стенка! ${player} в касание возвращает мяч. ${partner} уже на ходу.`,
        `${player} и ${partner} разыгрывают короткую стенку. Быстро работают в тесноте.`,
        `Отдал и открылся! ${partner} получает ответный пас. На подыгрыше — ${short}.`,
        `${player} не стал придерживать мяч. В одно касание обратно, и ${partner} продолжает атаку.`,
        `Снова с мячом ${partner}. Помогла стенка, подыграл ${short}.`,
        `В два паса вышли из-под опеки. ${player} возвращает, ${partner} открывается под ответную передачу.`,
        `Короткий розыгрыш в паре. ${player} успел вернуть мяч, ${partner} сделал рывок.`,
        `${player} оставляет мяч партнёру. Именно этого ждал ${partner}, когда начинал комбинацию.`,
      );
    case "through":
      return pick(
        `${player} нашёл коридор между защитниками! На передачу открылся ${partner}.`,
        `Тонкий пас вразрез. Как вовремя пошёл в рывок ${partner}!`,
        `${player} поднимает голову. Тут же передача на ход, первым у мяча ${partner}.`,
        `Есть адресат у проникающей передачи! ${partner} успевает к мячу у последней линии.`,
        `${player} разрезает оборону одним пасом. ${partner} принимает мяч на ходу.`,
        `Флаг внизу. ${partner} дождался передачи и вовремя стартовал.`,
        `Защитники оглядываются. ${player} уже отправил мяч в свободную зону, там ${partner}.`,
        `${partner} показал, куда давать пас. ${player} понял с полуслова.`,
      );
    case "cutback":
      return pick(
        `${player} доходит до лицевой и катит назад. Под удар открывается ${partner}.`,
        `Прострел из глубины штрафной! ${partner} принимает передачу с края.`,
        `Защита ждала навес. ${player} отыграл назад в центр, там свободен ${partner}.`,
      );
    case "diagonal":
      return pick(
        `${player} переводит игру на другой фланг. Мяч у ноги, принимает ${partner}.`,
        `Диагональ через полполя! ${partner} получил мяч с запасом пространства.`,
        `Меняется направление атаки. ${player} увидел партнёра на другом краю — это ${partner}.`,
        `Вся линия обороны смещается поперёк поля. ${player} перевёл на противоположную бровку.`,
      );
    case "layoff":
      return pick(
        `На штрафном хитрят. ${player} катит в сторону, на мяче ${partner}.`,
        `Стенка подпрыгнула зря. ${player} разыгрывает штрафной коротко. ${partner} принимает пас.`,
        `Домашняя заготовка! ${partner} открывается сбоку под розыгрыш штрафного.`,
      );
    case "mistake":
      return pick(
        `${player} далеко отпустил мяч. ${opponent} тут как тут!`,
        `Потеря у своих ворот! ${player} замешкался, ${opponent} отобрал мяч.`,
        `${opponent} обокрал соперника на его половине. Ошибся ${short}.`,
        `Не получилось спокойно выйти из обороны. ${player} теряет мяч под давлением.`,
      );
    case "sweep":
      return pick(
        `${player} вовремя выходит из ворот. ${opponent} уже готовился к удару!`,
        `На перехвате сам голкипер. ${player} забирает мяч у ног соперника.`,
        `${opponent} пытался проскочить, но ${short} сократил угол и добрался до мяча.`,
        `Вратарь читает игру. ${player} первым оказался у мяча и погасил опасность.`,
      );
    case "rebound":
      return ps[e.player!].role === "G"
        ? pick(
            `${player} со второй попытки накрывает мяч.`,
            `Успел! ${player} забирает отскок прямо перед соперником.`,
          )
        : pick(
            `Кто на подборе? ${player} первым у отскочившего мяча.`,
            `Мяч остался в игре, его подбирает ${short}.`,
            `После рикошета на мяче ${short}. Борьба продолжается!`,
            `${player} лучше всех прочитал отскок и успел к мячу.`,
          );
    case "offside":
      if (player)
        return pick(
          `${player} поторопился с рывком. Лайнсмен поднял флажок.`,
          `Пас отдавал ${partner}. В момент передачи ${short} уже был вне игры.`,
          `Шаг за линию, и свисток. В офсайде ${short}.`,
        );
      break;
    case "corner":
      if (e.routine && e.routine !== "auto") {
        const target =
          e.routine === "near" ? "на ближнюю штангу" : "на дальнюю штангу";
        return e.routine === "short"
          ? pick(
              `${player} коротко разыгрывает угловой.`,
              `Двое у флажка. ${player} отдаёт ближнему.`,
              `Подачу пока отложили. Короткий пас от угловой отметки.`,
            )
          : pick(
              `${player} подаёт ${target}.`,
              `С углового мяч летит ${target}. Подачу выполнил ${short}.`,
              `Рывок ${target}! Именно туда и направляет мяч ${short}.`,
            );
      }
      break;
  }
  if (e.xg == null || e.frame == null || e.direction == null) return;
  if (e.context !== "play") {
    if (kind === "woodwork" && m.events[index + 1]?.kind === "rebound")
      return pick(
        `${player} попадает в штангу! Мяч отскакивает обратно в поле.`,
        `Каркас ворот! Бил ${short}. Кто первым подберёт мяч?`,
      );
    if (kind === "save" && m.events[index + 1]?.kind === "rebound")
      return pick(
        `${player} пробил в створ! ${keeper} отбивает, но не может забрать мяч.`,
        `${keeper} на месте! Парирует удар, на добивание уже можно успеть.`,
      );
    return;
  }
  const previous = m.events.slice(0, index);
  const own = previous.filter(
    (q) => q.side === side && q.kind === "goal" && q.player === e.player,
  ).length;
  const range = Math.round(Math.hypot(105 - e.x!, 34 - e.y!));
  const corner = e.direction === 1 ? "правый" : "левый";
  const run = e.receive
    ? Math.round(Math.hypot(e.receive[0] - e.x!, e.receive[1] - e.y!))
    : 0;
  const build =
    run >= 4
      ? pick(
          `${player} прошёл с мячом ${run} м`,
          `${player} на скорости смещается под удар`,
          `${player} делает ещё несколько касаний`,
          `${player} улучшает позицию`,
        )
      : e.combo === "rebound"
        ? `${player} успевает на добивание`
        : e.combo === "wall"
          ? `${player} получает обратный пас`
          : e.combo === "cross"
            ? `${player} замыкает подачу`
            : e.combo === "through"
              ? `${player} выходит под разрезающий пас`
              : e.combo === "layoff"
                ? `${player} принимает пас со штрафного`
                : pick(
                    `${player} на мяче`,
                    `${player} готовит удар`,
                    `${player} в ударной позиции`,
                  );
  const parried = m.events[index + 1]?.kind === "rebound";
  const take = variants(m, { ...e, kind: "finish" + kind }, index);
  if (kind === "goal") {
    const tally = [0, 0];
    for (const q of previous)
      if (["goal", "own"].includes(q.kind)) tally[q.side]++;
    const lead = ++tally[side] - tally[1 - side];
    const impact =
      own === 2
        ? "Хет-трик!"
        : own === 1
          ? "Дубль!"
          : previous.some(
                (q) =>
                  q.kind === "sub" && q.player === e.player && q.side === side,
              )
            ? "Вот так замена!"
            : lead === 0
              ? "Счёт снова равный!"
              : lead === 1
                ? e.minute >= 85
                  ? "Впереди в самой концовке!"
                  : "Команда выходит вперёд!"
                : "";
    return (
      take(
        `Гол! ${build}. Удар точно в ${corner} угол.`,
        `Гол! ${build}. Удар с ${range} м, и ${keeper} не успевает к мячу.`,
        `В сетке! ${build}. ${keeper} тянется за мячом, но удар слишком точен.`,
        `Гол! ${build}. Мяч пересёк линию ворот, трибуны на ногах!`,
      ) +
      ` ${tally.join("–")}. ${impact}` +
      (partner ? ` Пас отдал ${partner}.` : "")
    );
  }
  if (kind === "save")
    return (
      take(
        `${build}. Удар в ${corner} угол! ${keeper} выручает.`,
        `${build}. Удар с ${range} м. ${keeper} успевает сложиться.`,
        `${keeper} спасает команду! ${build}, удар в створ.`,
        `${build}. С ${range} м проверяет реакцию вратаря. ${keeper} на месте.`,
        `${build}, удар! ${keeper} успел подставить руки.`,
      ) + (parried ? " Мяч ещё в игре!" : "")
    );
  if (kind === "wide")
    return take(
      `${build}. Удар с ${range} м, мяч ушёл за лицевую.`,
      `${build}. Метит в ${corner} угол. Немного не хватило точности.`,
      `${build}. Трибуны ахнули! Мяч прошёл рядом со стойкой.`,
      `${keeper} провожает мяч взглядом. ${build} — мимо.`,
      `${build}. В створ с ${range} м не попал.`,
      `${build}. Не удалось как следует приложиться, будет удар от ворот.`,
      `${build}. Удар! Мяч проходит за пределами створа.`,
      `${build}. В этот раз болельщики за воротами увидели мяч ближе, чем вратарь.`,
    );
  if (kind === "woodwork")
    return pick(
      `Штанга! ${build}. Слышно, как мяч ударился о стойку.`,
      `${build}. Мяч попадает в каркас ворот. Звенит штанга!`,
    );
}
