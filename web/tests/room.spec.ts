import { expect, test } from "@playwright/test";
import { mergeRoom, type RoomState } from "../src/room/session";

test("late room replies never replace a newer match or erase previous results", async ({
  request,
}) => {
  const host = await (
    await request.post("/api/host", { data: { team: "Qatar" } })
  ).json();
  const send = async (action: string, extra = {}) =>
    (
      await request.post("/api/room", {
        data: {
          action,
          code: host.code,
          token: host.token,
          epoch: host.epoch,
          ...extra,
        },
      })
    ).json();
  try {
    await send("join", { team: "Ecuador" });
    const prep: RoomState = await send("begin");
    const ready = await send("ready", { epoch: prep.epoch, seen: prep.rev });
    expect(ready.partial).toBe(true);
    const next = mergeRoom(prep, ready)!;
    expect(next.game?.results).toBe(prep.game?.results);
    expect(next.game?.tables).toBe(prep.game?.tables);
    expect(next.ready).toEqual(["Qatar"]);
    expect(mergeRoom(next, prep)).toBeUndefined();
    expect(mergeRoom(undefined, ready)).toBeUndefined();
    expect(
      mergeRoom({ ...prep, epoch: prep.epoch + 1 }, ready),
    ).toBeUndefined();
  } finally {
    await send("close");
  }
});
