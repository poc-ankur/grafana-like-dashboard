/**
 * The contract between the app and a model: what is sent, and the few things it
 * may answer. Used on both sides of /api/assistant, so neither can drift.
 *
 * Both schemas are closed: a key that is not named here is dropped, on the way
 * out and on the way back. The model chooses an intent and nothing else. It is
 * never asked for a figure, and nothing here could carry one.
 *
 * Imports are limited to small data modules, because the edge function bundles
 * this file. The two lists below repeat panelSpec's for that reason;
 * api/_lib/assistant.test.ts fails if they drift.
 */

import { z } from "zod";
import { GUIDE_IDS } from "../../../shared/help/guideIds.js";
import { getDevice } from "../../../shared/catalog/fleet.js";
import { VIZ_IDS } from "../../../shared/charts/vizIds.js";
import { RANGES, type RangeKey } from "../../../shared/time.js";

export const AGGREGATIONS = ["avg", "min", "max", "sum", "count", "last", "p95"] as const;
export const GROUPINGS = ["fleet", "region", "model", "firmware", "cohort", "device"] as const;
/** Rollout cohorts, a device metadata tag (src/shared/catalog/fleet.ts). */
export const COHORTS = ["A", "B", "C", "D"] as const;
export const VIEWS = ["orbit", "ledger", "topology", "board"] as const;
export const QUESTIONS = ["over", "highest", "lowest", "level", "why", "silent", "health"] as const;

/* -------------------------------------------------------- what is sent */

export const MAX_HISTORY = 8;
export const MAX_MESSAGE_CHARS = 400;
export const MAX_PANELS = 20;
const MAX_NAME_CHARS = 80;

/** Device ids are not sent, wherever they were typed: in a message, in a panel's
 *  title, or as "truck 42". "Truck 24 hours" is a time, not a device. */
const DEVICE_ID = /\b[a-z]{2,}(?:-[a-z0-9]+)*-\d+\b/gi;
const DEVICE_NUMBER = /\b(device|truck|scooter|vehicle|bike|rack|unit)\s+(?:no\.?\s*|number\s+)?#?\d{1,6}\b(?!\s*(?:h|hrs?|hours?|m|mins?|minutes?|d|days?|w|weeks?|%|°))/gi;
/** Ids with no number, such as a service's: only the catalog knows those. */
const DASHED = /\b[a-z0-9]+(?:-[a-z0-9]+)+\b/gi;

export const redactDevices = (text: string): string =>
  text
    .replace(DEVICE_ID, "[a device]")
    .replace(DEVICE_NUMBER, "[a device]")
    .replace(DASHED, (word) => (getDevice(word.toUpperCase()) ? "[a device]" : word));

/** Redacted by the schema itself, so no caller on either side can forget to. */
const said = (max: number) =>
  // Cut first as well: the patterns then never run over a long hostile string,
  // and an id cut in two still loses its number.
  z.string().transform((text) => redactDevices(text.trim().slice(0, max)).slice(0, max));
const rangeKey = z.enum(RANGES.map((r) => r.key) as [RangeKey, ...RangeKey[]]);

export const modelRequestSchema = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), text: said(MAX_MESSAGE_CHARS) }))
    .min(1)
    .max(MAX_HISTORY)
    .refine((all) => all.at(-1)?.role === "user" && all.at(-1)?.text !== "", "the last message must be the user's"),
  /** The panel "it" means. */
  panel: z
    .object({
      title: said(MAX_NAME_CHARS),
      onDashboard: z.boolean(),
      viz: z.enum(VIZ_IDS),
      stream: said(60),
      field: said(60),
      aggregation: z.enum(AGGREGATIONS),
      groupBy: z.enum(GROUPINGS).nullable(),
      cohort: z.enum(COHORTS).nullable(),
    })
    .nullable(),
  panels: z.array(said(MAX_NAME_CHARS)).max(MAX_PANELS),
  scope: z.object({
    project: said(MAX_NAME_CHARS),
    kind: z.enum(["two_wheeler", "truck", "bess", "platform"]),
    range: rangeKey,
    /** That one is picked, never which. */
    deviceSelected: z.boolean(),
  }),
});
export type ModelRequest = z.infer<typeof modelRequestSchema>;

/* ---------------------------------------------------- what may come back */

/** A model's string: short, and absent when it is anything else. */
const word = (max: number) =>
  z
    .string()
    .transform((s) => s.trim().slice(0, max))
    .pipe(z.string().min(1))
    .optional()
    .catch(undefined);
const oneOf = <const T extends readonly [string, ...string[]]>(values: T) => z.enum(values).optional().catch(undefined);
const oneOfOrNone = <const T extends readonly [string, ...string[]]>(values: T) => z.enum(values).nullish().catch(undefined);
/** No wording: the app has its own name for each reading, and a sentence from the
 *  model could state a figure. */
const option = z.object({ stream: word(60), field: word(60) });

const intentSchema = z.discriminatedUnion("intent", [
  z.object({
    intent: z.literal("create"),
    title: word(80),
    viz: word(30),
    stream: word(60),
    field: word(60),
    aggregation: oneOf(AGGREGATIONS),
    groupBy: oneOfOrNone(GROUPINGS),
    // As the model wrote it: "cohort b" is corrected, and said so, in the app.
    cohort: z.string().transform((s) => s.slice(0, 20)).nullish().catch(undefined),
    range: rangeKey.optional().catch(undefined),
  }),
  z.object({
    intent: z.literal("refine"),
    panel: word(80),
    title: word(80),
    viz: oneOf(VIZ_IDS),
    stream: word(60),
    field: word(60),
    aggregation: oneOf(AGGREGATIONS),
    groupBy: oneOfOrNone(GROUPINGS),
    cohort: oneOfOrNone(COHORTS),
    range: rangeKey.optional().catch(undefined),
  }),
  z.object({
    intent: z.literal("ask"),
    ask: z.enum(QUESTIONS),
    stream: word(60),
    field: word(60),
    groupBy: oneOfOrNone(GROUPINGS),
    cohort: oneOfOrNone(COHORTS),
    range: rangeKey.optional().catch(undefined),
  }),
  z.object({ intent: z.literal("investigate"), panel: word(80) }),
  z.object({ intent: z.literal("scope"), range: rangeKey.optional().catch(undefined), project: word(80), region: word(80), allRegions: z.literal(true).optional().catch(undefined), allDevices: z.literal(true).optional().catch(undefined) }),
  z.object({ intent: z.literal("open_dashboard"), name: word(80) }),
  z.object({ intent: z.literal("switch_view"), view: z.enum(VIEWS) }),
  z.object({ intent: z.literal("delete"), panel: word(80) }),
  z.object({ intent: z.literal("clarify"), options: z.array(option).max(20), ask: oneOf(QUESTIONS) }),
  z.object({ intent: z.literal("help") }),
  // How to use the app. One id from a fixed list, never an explanation of its own.
  z.object({ intent: z.literal("guide"), id: z.enum(GUIDE_IDS as [string, ...string[]]) }),
  z.object({ intent: z.literal("none") }),
]);
export type Intent = z.infer<typeof intentSchema>;

/** Null for anything that is not exactly one known intent. */
export function parseIntent(value: unknown): Intent | null {
  const parsed = intentSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
