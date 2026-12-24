/** Openers the selected project can actually answer. One fixed list used to
 *  offer "ingest rate by stream" to a scooter fleet that has no ingest. */

import { getFleet, type FleetKind } from "../../../shared/catalog/fleet";

const BY_KIND: Record<FleetKind, readonly string[]> = {
  two_wheeler: ["Max cell temperature by model", "Devices offline in the last hour", "Firmware update failures by cohort", "Speed for the last 24 hours"],
  truck: ["Coolant temperature by region", "Devices offline in the last hour", "Lowest tyre pressure", "Where are my trucks"],
  bess: ["Max cell temperature by region", "Devices offline in the last hour", "Firmware update failures by cohort"],
  platform: ["Ingest rate by stream", "MQTT connections", "Action dispatch latency"],
};

const QUESTIONS: Record<FleetKind, readonly string[]> = {
  two_wheeler: ["Which scooters have the hottest battery?", "How many devices are not reporting?", "Is anything wrong with my fleet?"],
  truck: ["Which trucks are over the coolant temperature limit?", "How many trucks are not reporting?", "Is anything wrong with my fleet?"],
  bess: ["Which racks have the highest max cell temperature?", "How many devices are not reporting?", "Is anything wrong with my project?"],
  platform: ["What is the ingest rate?", "How many MQTT connections are there?"],
};

/** Questions the selected project's own data can answer. */
export function questionsFor(fleetId: string): readonly string[] {
  return QUESTIONS[getFleet(fleetId)?.kind ?? "two_wheeler"];
}

export function suggestionsFor(fleetId: string): readonly string[] {
  return BY_KIND[getFleet(fleetId)?.kind ?? "two_wheeler"];
}
