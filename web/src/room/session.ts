import type { TournamentState } from "../model";

export type RoomState = {
  invite: string;
  players: string[];
  names: Record<string, string>;
  messages: { team: string; text: string; id: number; minute?: number }[];
  internet: boolean;
  team: string;
  host: boolean;
  actors: string[];
  ready: string[];
  skips: string[];
  epoch: number;
  rev: number;
  game?: TournamentState;
  mode: "lobby" | "prepare" | "live" | "interval" | "paused" | "done";
};

type Header = Omit<RoomState, "game"> & { token?: string; code?: string };
type Update = Header &
  (
    | { partial?: false; game?: TournamentState }
    | {
        partial: true;
        game: Pick<
          TournamentState,
          "team" | "squad" | "live" | "pending" | "champion"
        >;
      }
  );
export type Reply = Update | { same: true } | { closed: true };

// Delayed polls can arrive after a newer action response. A partial reply
// carries no standings or history, so it only applies within the same phase.
export function mergeRoom(
  previous: RoomState | undefined,
  reply: Update,
): RoomState | undefined {
  if (previous && reply.rev < previous.rev) return;
  if (!reply.partial) return reply;
  if (!previous?.game || previous.epoch !== reply.epoch) return;
  return { ...reply, game: { ...previous.game, ...reply.game } };
}
