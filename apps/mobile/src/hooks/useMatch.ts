import { useMemo } from "react";
import { useGameSession } from "../state/GameSessionContext";

export const useMatch = () => {
  const session = useGameSession();

  return useMemo(() => {
    const now = Date.now();
    const userId = session.user?.id;
    const role = userId
      ? session.matchState?.players.find((player) => player.playerId === userId)?.role ?? "NONE"
      : "NONE";
    const activePenalties = userId
      ? (session.matchState?.penalties ?? []).filter(
          (penalty) => penalty.playerId === userId && penalty.endsAt > now
        )
      : [];

    const activeTimers = Object.values(session.matchState?.timers ?? {}).filter(
      (timer) => timer.endsAt > now
    );

    return {
      ...session,
      role,
      activePenalties,
      activeTimers
    };
  }, [session]);
};
