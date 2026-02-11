import * as SecureStore from "expo-secure-store";
import type { EventLogEntry, GameAction, MatchState } from "@transit/shared";

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:3001";

export type AuthUser = {
  id: string;
  email: string;
  displayName: string;
};

export type LobbyMember = {
  id: string;
  lobbyId: string;
  userId: string;
  role: "gm" | "player" | "spectator";
  teamId: string | null;
};

export type LobbyRecord = {
  id: string;
  code: string;
  createdBy: string;
  state: "open" | "closed";
  members: LobbyMember[];
};

export type MatchRecord = {
  id: string;
  lobbyId: string | null;
  mode: "tag_across_transit" | "hide_seek" | "classic_tag";
  timezone: string;
  state: "planned" | "running" | "paused" | "completed";
  rulesetId: string;
  rulesetVersion: number;
  seed: string;
  startAt: string | null;
  endAt: string | null;
};

export type MatchSnapshot = {
  match: MatchRecord;
  state: MatchState;
  events: EventLogEntry[];
};

const buildUrl = (path: string) => `${API_URL}${path}`;

const getErrorMessage = async (response: Response) => {
  try {
    const body = (await response.json()) as { error?: string; message?: string };
    return body.error ?? body.message ?? `Request failed: ${response.status}`;
  } catch {
    return `Request failed: ${response.status}`;
  }
};

const apiFetch = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
  const response = await fetch(buildUrl(path), init);
  if (!response.ok) {
    throw new Error(await getErrorMessage(response));
  }
  return response.json() as Promise<T>;
};

const withAuthHeaders = async (base: Record<string, string> = {}) => {
  const token = await getToken();
  if (!token) {
    return base;
  }
  return {
    ...base,
    Authorization: `Bearer ${token}`
  };
};

export const getToken = async () => SecureStore.getItemAsync("auth_token");
export const setToken = async (token: string) => SecureStore.setItemAsync("auth_token", token);
export const clearToken = async () => SecureStore.deleteItemAsync("auth_token");

export const requestMagicLink = async (email: string) =>
  apiFetch<{ status: string; magicLink: string }>("/auth/request-link", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email })
  });

export const verifyMagicLink = async (token: string) =>
  apiFetch<{ token: string; user: AuthUser }>("/auth/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token })
  });

export const getMe = async () => {
  const headers = await withAuthHeaders();
  return apiFetch<AuthUser>("/auth/me", { headers });
};

export const createLobby = async () => {
  const headers = await withAuthHeaders();
  return apiFetch<LobbyRecord>("/lobbies", {
    method: "POST",
    headers
  });
};

export const joinLobby = async (code: string) => {
  const headers = await withAuthHeaders({ "Content-Type": "application/json" });
  return apiFetch<LobbyRecord>(`/lobbies/${code}/join`, {
    method: "POST",
    headers,
    body: JSON.stringify({ role: "player" })
  });
};

export const getLobby = async (code: string) => {
  const headers = await withAuthHeaders();
  return apiFetch<LobbyRecord>(`/lobbies/${code}`, { headers });
};

export const listRulesets = async () => {
  const headers = await withAuthHeaders();
  return apiFetch<Array<{ id: string; mode: MatchRecord["mode"]; name: string }>>("/rulesets", { headers });
};

export const createMatch = async (params: {
  lobbyId?: string;
  rulesetId: string;
  mode: MatchRecord["mode"];
  timezone?: string;
}) => {
  const headers = await withAuthHeaders({ "Content-Type": "application/json" });
  return apiFetch<MatchRecord>("/matches", {
    method: "POST",
    headers,
    body: JSON.stringify(params)
  });
};

export const listMatches = async (params: {
  lobbyId?: string;
  mode?: MatchRecord["mode"];
  state?: MatchRecord["state"];
  limit?: number;
} = {}) => {
  const headers = await withAuthHeaders();
  const query = new URLSearchParams();
  if (params.lobbyId) {
    query.set("lobbyId", params.lobbyId);
  }
  if (params.mode) {
    query.set("mode", params.mode);
  }
  if (params.state) {
    query.set("state", params.state);
  }
  if (params.limit) {
    query.set("limit", String(params.limit));
  }
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return apiFetch<MatchRecord[]>(`/matches${suffix}`, { headers });
};

export const getMatchSnapshot = async (matchId: string) => {
  const headers = await withAuthHeaders();
  return apiFetch<MatchSnapshot>(`/matches/${matchId}/state`, { headers });
};

export const getMatchEvents = async (matchId: string, afterSeq = 0) => {
  const headers = await withAuthHeaders();
  return apiFetch<{ events: EventLogEntry[] }>(`/matches/${matchId}/events?afterSeq=${afterSeq}`, { headers });
};

export const postAction = async (matchId: string, action: GameAction) => {
  const headers = await withAuthHeaders({ "Content-Type": "application/json" });
  return apiFetch<{ state: MatchState; events: EventLogEntry[]; noop?: boolean }>(
    `/matches/${matchId}/actions`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({ action })
    }
  );
};

export const sendLocationPing = async (
  matchId: string,
  payload: {
    lat: number;
    lon: number;
    accuracy: number;
    timestamp: number;
    source?: "gps" | "network" | "manual" | "fused";
    os?: string;
  }
) => {
  const headers = await withAuthHeaders({ "Content-Type": "application/json" });
  return apiFetch<{
    evaluation: {
      accepted: boolean;
      trustScore: number;
      flagged: boolean;
      reason?: string;
    };
    state: MatchState | null;
    events: EventLogEntry[];
  }>(`/matches/${matchId}/location-pings`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      ...payload,
      source: payload.source ?? "gps"
    })
  });
};

export const exportMatch = async (matchId: string) => {
  const headers = await withAuthHeaders();
  return apiFetch<{
    match: MatchRecord | null;
    events: Array<{ type: string; timestamp: string }>;
    ledger: Array<{ amount: number; playerId: string }>;
    locations: Array<{ userId: string; lat: number; lon: number }>;
    actions: Array<{ type: string; actorId: string }>;
  }>(`/export/${matchId}`, { headers });
};
