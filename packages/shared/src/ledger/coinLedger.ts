import type { CoinLedgerEntry, CoinLedgerState } from "../schemas/ledger";

export type LedgerState = CoinLedgerState;

export const createLedgerState = (allowNegative = false): LedgerState => ({
  balances: {},
  transactions: [],
  allowNegative
});

export const getBalance = (state: LedgerState, playerId: string): number =>
  state.balances[playerId] ?? 0;

export const canSpend = (state: LedgerState, playerId: string, amount: number): boolean =>
  getBalance(state, playerId) >= amount;

export const validateLedgerInvariant = (state: LedgerState): boolean => {
  if (state.allowNegative) {
    return true;
  }
  return Object.values(state.balances).every((balance) => balance >= 0);
};

export const applyCoinEntry = (
  state: LedgerState,
  entry: CoinLedgerEntry,
  allowNegativeOverride?: boolean
): LedgerState => {
  const alreadyApplied = state.transactions.some((transaction) => transaction.txId === entry.txId);
  if (alreadyApplied) {
    return state;
  }

  const allowNegative = allowNegativeOverride ?? state.allowNegative;
  const nextBalance = getBalance(state, entry.playerId) + entry.amount;
  if (!allowNegative && nextBalance < 0) {
    throw new Error("Negative coin balance not allowed");
  }

  return {
    balances: {
      ...state.balances,
      [entry.playerId]: nextBalance
    },
    transactions: [...state.transactions, entry],
    allowNegative
  };
};
