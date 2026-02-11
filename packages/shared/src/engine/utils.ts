import type { MatchState, Timer } from "./types";
import type { Penalty } from "../schemas/match";

export const isPenaltyActive = (penalty: Penalty, now: number): boolean => penalty.endsAt > now;

export const pruneExpiredPenalties = (penalties: Penalty[], now: number): Penalty[] =>
  penalties.filter((penalty) => penalty.endsAt > now);

export const hasActivePenalty = (
  penalties: Penalty[],
  playerId: string,
  type?: Penalty["type"],
  now = Date.now()
) =>
  penalties.some(
    (penalty) =>
      penalty.playerId === playerId &&
      penalty.endsAt > now &&
      (!type || penalty.type === type)
  );

export const listExpiredTimers = (timers: Record<string, Timer>, now: number): Timer[] =>
  Object.values(timers).filter((timer) => timer.endsAt <= now);

export const haversineMeters = (
  a: { lat: number; lon: number },
  b: { lat: number; lon: number }
) => {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const earthRadius = 6_371_000;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.sin(dLon / 2) * Math.sin(dLon / 2) * Math.cos(lat1) * Math.cos(lat2);
  return earthRadius * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
};

export const isWithinRadius = (
  a: { lat: number; lon: number } | null,
  b: { lat: number; lon: number } | null,
  radiusMeters: number
) => {
  if (!a || !b) {
    return false;
  }
  return haversineMeters(a, b) <= radiusMeters;
};

export type DwellState = {
  startedAt: number | null;
  isInside: boolean;
  achievedAt: number | null;
};

export const updateDwellState = (params: {
  current: DwellState | null;
  now: number;
  isInsideRadius: boolean;
  requiredDwellSeconds: number;
}): DwellState => {
  const { current, now, isInsideRadius, requiredDwellSeconds } = params;
  if (!isInsideRadius) {
    return { startedAt: null, isInside: false, achievedAt: null };
  }

  const startedAt = current?.isInside && current.startedAt ? current.startedAt : now;
  const achieved =
    now - startedAt >= requiredDwellSeconds * 1000 ? current?.achievedAt ?? now : null;

  return {
    startedAt,
    isInside: true,
    achievedAt: achieved
  };
};

export const getPlayer = (state: MatchState, playerId: string) =>
  state.players.find((player) => player.playerId === playerId);

export const updatePlayerRole = (state: MatchState, playerId: string, role: string): MatchState => ({
  ...state,
  players: state.players.map((player) =>
    player.playerId === playerId ? { ...player, role: role as never } : player
  )
});

export const updatePlayerRoles = (
  state: MatchState,
  byPlayerId: Record<string, MatchState["players"][number]["role"]>
): MatchState => ({
  ...state,
  players: state.players.map((player) =>
    byPlayerId[player.playerId] ? { ...player, role: byPlayerId[player.playerId] } : player
  )
});
