/**
 * How a query and its answer cross the network.
 *
 * A map's history is typed arrays, which plain JSON would write out as objects
 * keyed by index, several times their size. They travel as base64 instead, which
 * also keeps NaN (the "nothing to show" marker) exactly.
 */

import type { QueryResponse, TrackData } from "./types.js";

type Packed<T> = Omit<T, "lat" | "lon" | "value" | "size" | "reporting"> & {
  lat: string;
  lon: string;
  value: string;
  size: string | null;
  reporting: string;
};
export type WireResponse = QueryResponse extends infer R ? (R extends { track?: TrackData } ? Omit<R, "track"> & { track?: Packed<TrackData> } : R) : never;

function toBase64(array: Float32Array | Uint8Array): string {
  const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
  let binary = "";
  // In chunks: one spread of a megabyte array overflows the call stack.
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const floats = (text: string) => new Float32Array(fromBase64(text).buffer);

export function encodeResponse(response: QueryResponse): WireResponse {
  if (response.status !== "ok" || !response.track) return response as WireResponse;
  const t = response.track;
  return {
    ...response,
    track: { ...t, lat: toBase64(t.lat), lon: toBase64(t.lon), value: toBase64(t.value), size: t.size && toBase64(t.size), reporting: toBase64(t.reporting) },
  };
}

export function decodeResponse(wire: WireResponse): QueryResponse {
  if (wire.status !== "ok" || !wire.track) return wire as QueryResponse;
  const t = wire.track;
  return {
    ...wire,
    track: { ...t, lat: floats(t.lat), lon: floats(t.lon), value: floats(t.value), size: t.size === null ? null : floats(t.size), reporting: fromBase64(t.reporting) },
  };
}

/** The catalog version is part of the address, so a shared cached answer is
 *  never one computed for an older catalog. */
export const queryUrl = (request: object, catalogVersion: number | null): string =>
  `/api/query?v=${catalogVersion ?? 0}&q=${encodeURIComponent(JSON.stringify(request))}`;
