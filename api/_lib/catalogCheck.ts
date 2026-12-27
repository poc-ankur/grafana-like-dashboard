/**
 * Whether what was read from the database is a catalog the app can run on. A
 * hand edit the database accepts (a text where a number belongs) would
 * otherwise reach every user.
 */

import { z } from "zod";
import type { CatalogSnapshot } from "../../src/shared/catalog/snapshot.js";

const text = z.string().min(1);
const number = z.number().finite();
const deviceClasses = z.array(text).min(1);

const snapshotSchema = z.object({
  fleets: z
    .array(
      z.looseObject({
        id: text,
        name: text,
        region: text,
        operator: text,
        size: number,
        kind: z.enum(["two_wheeler", "truck", "bess", "platform"]),
        mix: z.tuple([number, number, number, number]),
      }),
    )
    .min(1),
  devices: z.array(
    z.looseObject({
      id: text,
      fleetId: text,
      region: text,
      model: text,
      firmware: text,
      health: z.enum(["live", "degraded", "stale", "dead"]),
      silentForSec: number.min(0),
      deviceClass: text,
      cohort: z.enum(["A", "B", "C", "D"]),
    }),
  ),
  streams: z
    .array(
      z.looseObject({
        name: text,
        label: text,
        cadenceSec: number.positive(),
        deviceClasses,
        fields: z.array(z.looseObject({ key: text, label: text, kind: z.enum(["numeric", "enum", "text"]) })).min(1),
      }),
    )
    .min(1),
  routes: z.record(z.string(), z.array(z.tuple([number, number])).min(2)),
  rollouts: z.record(z.string(), z.looseObject({ targetVersion: text, rollbackShare: number })),
});

/** The first thing wrong with it, or null. */
export function catalogProblem(snapshot: CatalogSnapshot): string | null {
  const result = snapshotSchema.safeParse(snapshot);
  if (!result.success) {
    const issue = result.error.issues[0]!;
    return `${issue.path.join(".")}: ${issue.message}`;
  }
  const projects = new Set(snapshot.fleets.map((f) => f.id));
  const orphan = snapshot.devices.find((d) => !projects.has(d.fleetId));
  return orphan ? `device ${orphan.id} belongs to no project` : null;
}
