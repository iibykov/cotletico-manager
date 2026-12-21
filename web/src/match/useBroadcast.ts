import { useEffect, useState } from "react";
import type { Controls, Match } from "../model";
import { replayDuration } from "../pitch/trajectory";
import { finalWhistle, type AudioHandle } from "./StadiumSound";

export type SoloProps = Controls & {
  speed: number;
  setSpeed: (n: number) => void;
  autoplay: boolean;
  settings: boolean;
  audio: AudioHandle;
};

// Room matches are advanced by the server and never mount this hook.
export function useBroadcast({
  g,
  send,
  busy,
  open,
  speed,
  settings,
  autoplay,
  audio,
}: SoloProps) {
  const [running, run] = useState(autoplay);
  // Delay only the broadcast. The saved match already contains the referee's decision.
  const [review, setReview] = useState<Match>();
  const m = review || g.live!;
  useEffect(() => {
    if (!review || settings) return;
    const timeout = setTimeout(() => setReview(undefined), 2200);
    return () => clearTimeout(timeout);
  }, [review, settings]);
  useEffect(() => {
    if (m.halftime || !running || busy || settings || review) return;
    const timer = setTimeout(
      async () => {
        const v = await send("tick", { steps: speed === 8 ? 4 : 1 });
        if (!v) {
          run(false);
          return;
        }
        if (v.live) {
          const index = v.live.events.findIndex(
            (e, j) => j >= m.events.length && e.kind === "var",
          );
          if (index >= 0) {
            const events = v.live.events.slice(0, index + 1);
            const score = [0, 0];
            for (const e of events)
              if (["goal", "own"].includes(e.kind)) score[e.side]++;
            setReview({
              ...m,
              minute: events[index].minute,
              added: events[index].added,
              events,
              score,
            });
          }
        }
        if (
          v.live?.events
            .slice(m.events.length)
            .some((e) => e.kind === "injury" && m.teams[e.side] === g.team)
        )
          run(false);
        if (!v.live) {
          run(false);
          const report = v.results.find((x) => x.number === m.number)!;
          finalWhistle(audio, report, m.events.length);
          open(report);
        }
      },
      Math.max(
        speed === 8 ? 440 : (m.track != null ? 2850 : 900) / speed,
        m.events.at(-1)?.minute === m.minute &&
          m.events.at(-1)?.added === m.added &&
          ["own", "goal", "woodwork", "clearance"].includes(
            m.events.at(-1)?.kind || "",
          )
          ? replayDuration(m.events.at(-1)!)
          : 0,
      ),
    );
    return () => clearTimeout(timer);
  }, [running, busy, speed, m, settings, review]);
  return { m, running, run, review };
}
