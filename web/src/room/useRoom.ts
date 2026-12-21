import { useEffect, useRef, useState } from "react";
import { api } from "../model";
import { mergeRoom, type Reply, type RoomState } from "./session";

export const local = ["localhost", "127.0.0.1"].includes(location.hostname);
export const key = (code: string) => "cotletico-room/" + code;
export function savedRooms(): {
  id: string;
  team: string;
  token: string;
  host: boolean;
  date: string;
}[] {
  return JSON.parse(localStorage.getItem("roomList") || "[]");
}
const invitation = location.hash.startsWith("#room=")
  ? location.hash.slice(6)
  : "";

export function useRoom(onPhase: (mode: RoomState["mode"]) => void) {
  const [code, setCode] = useState(invitation);
  const [token, identify] = useState(sessionStorage.getItem(key(code)) || "");
  const [room, show] = useState<RoomState>();
  const current = useRef<RoomState | undefined>(undefined);
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const [offline, disconnect] = useState("");
  const [closed, end] = useState(false);

  function close() {
    sessionStorage.removeItem(key(code));
    end(true);
  }

  function accept(v: Reply) {
    if ("closed" in v) {
      close();
      return;
    }
    if ("same" in v) return;
    const next = mergeRoom(current.current, v);
    if (!next) return;
    if (current.current?.epoch !== next.epoch) onPhase(next.mode);
    if (v.token) {
      const id = v.code || code;
      sessionStorage.setItem(key(id), v.token);
      const saved = savedRooms().filter(
        (x) => x.id !== id || x.token !== v.token,
      );
      localStorage.setItem(
        "roomList",
        JSON.stringify(
          [
            {
              id,
              team: v.team,
              token: v.token,
              host: v.host,
              date: new Date().toLocaleDateString("ru-RU"),
            },
            ...saved,
          ].slice(0, 40),
        ),
      );
      history.replaceState(null, "", "/#room=" + id);
      setCode(id);
      identify(v.token);
    }

    current.current = next;
    show(next);
    return next.game;
  }
  useEffect(() => {
    if (!token || closed) return;
    let active = true;
    let timer = 0;
    async function poll() {
      const state = current.current;
      try {
        const v = await api<Reply>("room", {
          action: "poll",
          code,
          token,
          seen: state?.rev,
          epoch: state?.epoch,
        });
        if (active) {
          disconnect("");
          accept(v);
        }
      } catch (e) {
        if (!active) return;
        const msg = (e as Error).message;
        if (
          msg.startsWith("Комната закрыта") ||
          msg.startsWith("Нужно войти")
        ) {
          close();
        } else disconnect("Связь прервалась. Восстанавливаем соединение…");
      }
      if (active)
        timer = window.setTimeout(
          poll,
          current.current?.mode === "live" ? 420 : 700,
        );
    }
    poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [code, token, closed]);
  async function send(action: string, extra?: object) {
    if (busy) return;
    wait(true);
    warn("");
    try {
      const v = await api<Reply>(
        action === "host" ? "host" : "room",
        action === "host"
          ? extra
          : {
              action,
              token,
              code,
              epoch: room?.epoch,
              seen: room?.rev,
              ...extra,
            },
      );
      if (action === "close" && "closed" in v)
        localStorage.setItem(
          "roomList",
          JSON.stringify(savedRooms().filter((x) => x.id !== code)),
        );
      return accept(v);
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }

  return {
    code,
    token,
    connecting: !!token,
    closed,
    room,
    busy,
    send,
    error: offline || error,
    warn,
  };
}
export type Connection = ReturnType<typeof useRoom>;
