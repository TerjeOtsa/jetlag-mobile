import { describe, expect, it } from "vitest";
import {
  applyCoinEntry,
  createLedgerState,
  getBalance,
  validateLedgerInvariant
} from "../src/ledger/coinLedger";

const entry = (overrides: Partial<{
  txId: string;
  playerId: string;
  amount: number;
  matchId: string;
  reason: string;
  timestamp: number;
}>) => ({
  txId: overrides.txId ?? "tx_1",
  matchId: overrides.matchId ?? "match_1",
  playerId: overrides.playerId ?? "player_1",
  amount: overrides.amount ?? 100,
  reason: overrides.reason ?? "test",
  timestamp: overrides.timestamp ?? Date.now()
});

describe("coin ledger", () => {
  it("applies entries and updates balances", () => {
    let state = createLedgerState();
    state = applyCoinEntry(state, entry({ amount: 100 }));
    state = applyCoinEntry(state, entry({ txId: "tx_2", amount: -30 }));
    expect(getBalance(state, "player_1")).toBe(70);
    expect(validateLedgerInvariant(state)).toBe(true);
  });

  it("rejects negative balance when not allowed", () => {
    let state = createLedgerState();
    state = applyCoinEntry(state, entry({ amount: 20 }));
    expect(() => applyCoinEntry(state, entry({ txId: "tx_2", amount: -50 }))).toThrow(
      "Negative coin balance not allowed"
    );
  });

  it("is idempotent by txId", () => {
    let state = createLedgerState();
    state = applyCoinEntry(state, entry({ txId: "tx_dup", amount: 40 }));
    state = applyCoinEntry(state, entry({ txId: "tx_dup", amount: 999 }));
    expect(getBalance(state, "player_1")).toBe(40);
  });
});
