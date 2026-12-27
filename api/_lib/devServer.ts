/**
 * Runs the files in api/ under `npm run dev`.
 *
 * Vercel runs them in production, but Vite's dev server knows nothing about
 * them. This is a dev-only Vite plugin that answers /api/<name> with the very
 * same handler, reading settings from .env.local (which git ignores). With no
 * DATABASE_URL it gives them an in-process Postgres under .data/, so the app
 * works from a fresh checkout. It never ships: it is not part of the production
 * build, and it only forwards to the handlers, whose own checks still apply.
 */

import type { Plugin, ViteDevServer } from "vite";
import { loadEnv } from "vite";
import { fault } from "./http.js";

interface NodeRequestLike {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  originalUrl?: string;
  url?: string;
  [Symbol.asyncIterator](): AsyncIterator<Uint8Array | string>;
}

interface NodeResponseLike {
  statusCode: number;
  setHeader(name: string, value: string | string[]): void;
  end(body?: Uint8Array | string): void;
}

/** Node's request as a Fetch API Request, which is what the handlers take. */
export async function toWebRequest(req: NodeRequestLike): Promise<Request> {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value !== undefined && !name.startsWith(":")) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
  }

  let body: string | undefined;
  if (req.method && req.method !== "GET" && req.method !== "HEAD") {
    const chunks: Uint8Array[] = [];
    for await (const chunk of req) chunks.push(typeof chunk === "string" ? new TextEncoder().encode(chunk) : chunk);
    body = new TextDecoder().decode(Buffer.concat(chunks));
  }

  const host = headers.get("host") ?? "localhost";
  return new Request(`http://${host}${req.originalUrl ?? req.url ?? "/"}`, { method: req.method, headers, body });
}

/** A Fetch API Response written out through Node's response. */
export async function writeWebResponse(res: NodeResponseLike, response: Response): Promise<void> {
  res.statusCode = response.status;
  response.headers.forEach((value, name) => res.setHeader(name, value));
  res.end(new Uint8Array(await response.arrayBuffer()));
}

/** The endpoint a path asks for, or null. Folders starting with _ are not routes. */
export function routeName(path: string): string | null {
  return /^\/api\/([a-z][a-z-]*)(?:\?|$)/.exec(path)?.[1] ?? null;
}

type Handler = (request: Request) => Promise<Response>;

/** The edge function exports a function; the Node ones export { fetch }. */
export function handlerOf(module: { default?: unknown }): Handler {
  const exported = module.default;
  return typeof exported === "function" ? (exported as Handler) : (exported as { fetch: Handler }).fetch;
}

async function startLocalDb(server: ViteDevServer): Promise<void> {
  const mode = process.env.BYTEPRISM_LOCAL_DB;
  if (!mode && process.env.DATABASE_URL) return;
  const local = (await server.ssrLoadModule("/db/local.ts")) as typeof import("../../db/local.js");
  const { setDb } = (await server.ssrLoadModule("/api/_lib/db.ts")) as typeof import("./db.js");
  setDb(await local.createLocalDb(mode === "memory" ? undefined : ".data/db"), { local: true });
}

export function apiDevPlugin(): Plugin {
  return {
    name: "api-dev",
    apply: "serve",
    configureServer(server) {
      // Settings from .env.local reach the handlers through process.env, as
      // they do on Vercel. Anything already in the environment wins, and none of
      // it is sent to the browser (only VITE_-prefixed values ever are).
      const fromFiles = loadEnv(server.config.mode, server.config.envDir || server.config.root, "");
      for (const [name, value] of Object.entries(fromFiles)) if (process.env[name] === undefined) process.env[name] = value;

      // Started by the first request that needs it, and only once.
      let database: Promise<void> | null = null;

      server.middlewares.use((req, res, next) => {
        const name = routeName(req.url ?? "");
        if (!name) return next();
        void (async () => {
          try {
            await (database ??= startLocalDb(server));
            const handler = handlerOf(await server.ssrLoadModule(`/api/${name}.ts`));
            await writeWebResponse(res, await handler(await toWebRequest(req as unknown as NodeRequestLike)));
          } catch (error) {
            await writeWebResponse(res, fault(name, 500, "server_fault", "handler failed", error));
          }
        })();
      });
    },
  };
}
