import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { io, Socket } from "socket.io-client";
import type { EventLogEntry, GameAction, MatchState as EngineMatchState } from "@transit/shared";
import {
  clearToken,
  createLobby,
  createMatch,
  exportMatch,
  getMe,
  getMatchSnapshot,
  getToken,
  getLobby,
  joinLobby,
  listMatches,
  listRulesets,
  postAction,
  requestMagicLink,
  sendLocationPing,
  setToken,
  verifyMagicLink
} from "../services/api";
import type { AuthUser, LobbyRecord, MatchRecord } from "../services/api";

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:3001";

type PresenceRecord = {
  playerId?: string;
  socketId?: string;
  status: string;
  lastPingAt?: number;
};

type GameSessionContextValue = {
  user: AuthUser | null;
  lobby: LobbyRecord | null;
  matches: MatchRecord[];
  activeMatch: MatchRecord | null;
  matchState: EngineMatchState | null;
  events: EventLogEntry[];
  presence: PresenceRecord[];
  exportSummary: {
    eventCount: number;
    ledgerCount: number;
    locationCount: number;
    actionCount: number;
  } | null;
  busy: boolean;
  status: string | null;
  error: string | null;
  signInWithEmail: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  createLobbySession: () => Promise<void>;
  joinLobbySession: (code: string) => Promise<void>;
  refreshLobby: () => Promise<void>;
  loadMatches: () => Promise<void>;
  quickCreateMatch: (mode?: MatchRecord["mode"]) => Promise<void>;
  selectMatch: (matchId: string) => Promise<void>;
  refreshActiveMatch: () => Promise<void>;
  dispatchAction: (type: GameAction["type"], payload?: Record<string, unknown>) => Promise<void>;
  sendMatchPing: (payload: { lat: number; lon: number; accuracy: number; timestamp: number }) => Promise<void>;
  refreshExport: () => Promise<void>;
  clearStatus: () => void;
};

const GameSessionContext = createContext<GameSessionContextValue | null>(null);

const parseTokenFromMagicLink = (magicLink: string) => {
  try {
    const url = new URL(magicLink);
    return url.searchParams.get("token");
  } catch {
    const split = magicLink.split("token=");
    return split[1] ?? null;
  }
};

const createAction = (
  type: GameAction["type"],
  actorId: string,
  matchId: string,
  payload: Record<string, unknown> = {}
): GameAction => {
  const nonce = Math.random().toString(36).slice(2, 10);
  const timestamp = Date.now();
  return {
    id: `act_${timestamp}_${nonce}`,
    type,
    matchId,
    actorId,
    idempotencyKey: `idem_${timestamp}_${nonce}`,
    timestamp,
    payload: payload as never
  };
};

export const GameSessionProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [lobby, setLobby] = useState<LobbyRecord | null>(null);
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [activeMatch, setActiveMatch] = useState<MatchRecord | null>(null);
  const [matchState, setMatchState] = useState<EngineMatchState | null>(null);
  const [events, setEvents] = useState<EventLogEntry[]>([]);
  const [presence, setPresence] = useState<PresenceRecord[]>([]);
  const [exportSummary, setExportSummary] = useState<GameSessionContextValue["exportSummary"]>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const socketRef = useRef<Socket | null>(null);

  const runTask = useCallback(async <T,>(task: () => Promise<T>) => {
    setBusy(true);
    setError(null);
    try {
      return await task();
    } catch (taskError) {
      const message = (taskError as Error).message;
      setError(message);
      throw taskError;
    } finally {
      setBusy(false);
    }
  }, []);

  const refreshActiveMatch = useCallback(async () => {
    if (!activeMatch?.id) {
      return;
    }
    const snapshot = await getMatchSnapshot(activeMatch.id);
    setActiveMatch(snapshot.match);
    setMatchState(snapshot.state);
    setEvents(snapshot.events);
  }, [activeMatch?.id]);

  const loadMatchesForLobby = useCallback(async () => {
    const loaded = await listMatches({ lobbyId: lobby?.id ?? undefined, limit: 30 });
    setMatches(loaded);
    if (activeMatch?.id) {
      const existing = loaded.find((item) => item.id === activeMatch.id) ?? null;
      setActiveMatch(existing);
    } else if (loaded.length > 0) {
      setActiveMatch(loaded[0]);
    }
  }, [activeMatch?.id, lobby?.id]);

  useEffect(() => {
    void (async () => {
      const token = await getToken();
      if (!token) {
        return;
      }
      try {
        const me = await getMe();
        setUser(me);
      } catch {
        await clearToken();
      }
    })();
  }, []);

  useEffect(() => {
    if (!activeMatch?.id) {
      return;
    }
    void refreshActiveMatch().catch(() => undefined);
  }, [activeMatch?.id, refreshActiveMatch]);

  useEffect(() => {
    if (!activeMatch?.id) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      return;
    }

    const socket = io(API_URL, {
      transports: ["websocket"]
    });
    socketRef.current = socket;

    const stateEvent = `match:${activeMatch.id}:state`;
    const streamEvent = `match:${activeMatch.id}:event`;
    const presenceEvent = `match:${activeMatch.id}:presence`;

    socket.on("connect", () => {
      socket.emit("join_match", activeMatch.id);
    });
    socket.on(stateEvent, (nextState: EngineMatchState) => {
      setMatchState(nextState);
    });
    socket.on(streamEvent, (event: EventLogEntry) => {
      setEvents((current) => [...current, event].slice(-200));
    });
    socket.on(presenceEvent, (record: PresenceRecord) => {
      setPresence((current) => [...current, record].slice(-50));
    });

    socket.on("match_event", (event: EventLogEntry) => {
      setEvents((current) => [...current, event].slice(-200));
    });
    socket.on("match_state", (nextState: EngineMatchState) => {
      setMatchState(nextState);
    });

    return () => {
      socket.emit("leave_match", activeMatch.id);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [activeMatch?.id]);

  const signInWithEmail = useCallback(
    async (email: string) => {
      await runTask(async () => {
        setStatus("Requesting magic link...");
        const magic = await requestMagicLink(email);
        const loginToken = parseTokenFromMagicLink(magic.magicLink);
        if (!loginToken) {
          throw new Error("Magic link token missing");
        }
        const verified = await verifyMagicLink(loginToken);
        await setToken(verified.token);
        setUser(verified.user);
        setStatus(`Signed in as ${verified.user.email}`);
      });
    },
    [runTask]
  );

  const signOut = useCallback(async () => {
    await runTask(async () => {
      await clearToken();
      setUser(null);
      setLobby(null);
      setMatches([]);
      setActiveMatch(null);
      setMatchState(null);
      setEvents([]);
      setPresence([]);
      setExportSummary(null);
      setStatus("Signed out");
    });
  }, [runTask]);

  const createLobbySession = useCallback(async () => {
    await runTask(async () => {
      const created = await createLobby();
      setLobby(created);
      setStatus(`Lobby created: ${created.code}`);
    });
  }, [runTask]);

  const joinLobbySession = useCallback(
    async (code: string) => {
      await runTask(async () => {
        const joined = await joinLobby(code);
        setLobby(joined);
        setStatus(`Joined lobby ${joined.code}`);
      });
    },
    [runTask]
  );

  const refreshLobby = useCallback(async () => {
    if (!lobby?.code) {
      return;
    }
    await runTask(async () => {
      const updated = await getLobby(lobby.code);
      setLobby(updated);
    });
  }, [lobby?.code, runTask]);

  const loadMatches = useCallback(async () => {
    await runTask(async () => {
      await loadMatchesForLobby();
      setStatus("Matches loaded");
    });
  }, [loadMatchesForLobby, runTask]);

  const quickCreateMatch = useCallback(
    async (mode: MatchRecord["mode"] = "tag_across_transit") => {
      await runTask(async () => {
        const rulesets = await listRulesets();
        const selectedRuleset = rulesets.find((item) => item.mode === mode) ?? rulesets[0];
        if (!selectedRuleset) {
          throw new Error("No rulesets available");
        }
        const createdMatch = await createMatch({
          lobbyId: lobby?.id ?? undefined,
          rulesetId: selectedRuleset.id,
          mode,
          timezone: "UTC"
        });
        setMatches((current) => [createdMatch, ...current.filter((item) => item.id !== createdMatch.id)]);
        setActiveMatch(createdMatch);
        const snapshot = await getMatchSnapshot(createdMatch.id);
        setMatchState(snapshot.state);
        setEvents(snapshot.events);
        setStatus(`Match created (${createdMatch.mode})`);
      });
    },
    [lobby?.id, runTask]
  );

  const selectMatch = useCallback(
    async (matchId: string) => {
      await runTask(async () => {
        const fromList = matches.find((item) => item.id === matchId) ?? null;
        if (fromList) {
          setActiveMatch(fromList);
        } else {
          const snapshot = await getMatchSnapshot(matchId);
          setActiveMatch(snapshot.match);
          setMatchState(snapshot.state);
          setEvents(snapshot.events);
        }
      });
    },
    [matches, runTask]
  );

  const dispatchAction = useCallback(
    async (type: GameAction["type"], payload: Record<string, unknown> = {}) => {
      if (!user?.id || !activeMatch?.id) {
        throw new Error("Sign in and select a match first");
      }
      await runTask(async () => {
        const action = createAction(type, user.id, activeMatch.id, payload);
        const response = await postAction(activeMatch.id, action);
        setMatchState(response.state);
        if (response.events.length > 0) {
          setEvents((current) => [...current, ...response.events].slice(-200));
        }
        setStatus(response.noop ? `Duplicate ignored: ${type}` : `Action applied: ${type}`);
      });
    },
    [activeMatch?.id, runTask, user?.id]
  );

  const sendMatchPing = useCallback(
    async (payload: { lat: number; lon: number; accuracy: number; timestamp: number }) => {
      if (!activeMatch?.id) {
        throw new Error("Select a match first");
      }
      await runTask(async () => {
        const response = await sendLocationPing(activeMatch.id, payload);
        if (response.state) {
          setMatchState(response.state);
        }
        if (response.events.length > 0) {
          setEvents((current) => [...current, ...response.events].slice(-200));
        }
        setStatus(
          response.evaluation.accepted
            ? "Location ping accepted"
            : `Location ping rejected: ${response.evaluation.reason ?? "unknown"}`
        );
      });
    },
    [activeMatch?.id, runTask]
  );

  const refreshExport = useCallback(async () => {
    if (!activeMatch?.id) {
      return;
    }
    await runTask(async () => {
      const snapshot = await exportMatch(activeMatch.id);
      setExportSummary({
        eventCount: snapshot.events.length,
        ledgerCount: snapshot.ledger.length,
        locationCount: snapshot.locations.length,
        actionCount: snapshot.actions.length
      });
      setStatus("Replay export refreshed");
    });
  }, [activeMatch?.id, runTask]);

  const clearStatus = useCallback(() => {
    setStatus(null);
    setError(null);
  }, []);

  const value = useMemo<GameSessionContextValue>(
    () => ({
      user,
      lobby,
      matches,
      activeMatch,
      matchState,
      events,
      presence,
      exportSummary,
      busy,
      status,
      error,
      signInWithEmail,
      signOut,
      createLobbySession,
      joinLobbySession,
      refreshLobby,
      loadMatches,
      quickCreateMatch,
      selectMatch,
      refreshActiveMatch: () => runTask(refreshActiveMatch),
      dispatchAction,
      sendMatchPing,
      refreshExport,
      clearStatus
    }),
    [
      user,
      lobby,
      matches,
      activeMatch,
      matchState,
      events,
      presence,
      exportSummary,
      busy,
      status,
      error,
      signInWithEmail,
      signOut,
      createLobbySession,
      joinLobbySession,
      refreshLobby,
      loadMatches,
      quickCreateMatch,
      selectMatch,
      runTask,
      refreshActiveMatch,
      dispatchAction,
      sendMatchPing,
      refreshExport,
      clearStatus
    ]
  );

  return <GameSessionContext.Provider value={value}>{children}</GameSessionContext.Provider>;
};

export const useGameSession = () => {
  const context = useContext(GameSessionContext);
  if (!context) {
    throw new Error("useGameSession must be used within GameSessionProvider");
  }
  return context;
};
