import { z } from "zod";
import { CoinsSchema, IdSchema, TimestampMsSchema } from "./common";

export const CoinLedgerEntrySchema = z.object({
  txId: z.string().min(3),
  matchId: IdSchema,
  playerId: IdSchema,
  amount: CoinsSchema,
  reason: z.string().min(2).max(140),
  timestamp: TimestampMsSchema,
  relatedEventId: z.string().min(3).optional(),
  idempotencyKey: z.string().min(6).optional()
});

export const CoinLedgerStateSchema = z.object({
  balances: z.record(z.string(), z.number().int()),
  transactions: z.array(CoinLedgerEntrySchema),
  allowNegative: z.boolean().default(false)
});

export type CoinLedgerEntry = z.infer<typeof CoinLedgerEntrySchema>;
export type CoinLedgerState = z.infer<typeof CoinLedgerStateSchema>;
