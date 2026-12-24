/**
 * Runs /api/assistant under `npm run dev`.
 *
 * Vercel runs the files in api/ in production, but Vite's dev server knows
 * nothing about them, so locally the ask bar would always fall back to its
 * local grammar. This is a dev-only Vite plugin that answers /api/assistant with
 * the very same handler, reading the keys from .env.local (which git ignores).
 * It never ships: it is not part of the production build, and it only forwards
 * to the handler, so the handler's own checks still apply.
 */

import type { Plugin } from "vite";
import { loadEnv } from "vite";

interface NodeRequestLike {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  originalUrl?: string;
  url?: string;
  [Symbol.asyncIterator](): AsyncIterator<Uint8Array | string>;
}

interface NodeResponseLike {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: Uint8Array | string): void;
}

/** Node's request as a Fetch API Request, which is what the handler takes. */
export async function toWebRequest(req: NodeRequestLike): Promise<Request> {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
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

export function assistantDevPlugin(): Plugin {
  return {
    name: "assistant-api-dev",
    apply: "serve",
    configureServer(server) {
      // Keys from .env.local reach the handler through process.env, as they do on
      // Vercel. Anything already in the environment wins, and none of it is sent
      // to the browser (only VITE_-prefixed values ever are).
      const fromFiles = loadEnv(server.config.mode, server.config.envDir || server.config.root, "");
      for (const [name, value] of Object.entries(fromFiles)) if (process.env[name] === undefined) process.env[name] = value;

      server.middlewares.use("/api/assistant", (req, res) => {
        void (async () => {
          try {
            const handler = (await server.ssrLoadModule("/api/assistant.ts")).default as (r: Request) => Promise<Response>;
            await writeWebResponse(res, await handler(await toWebRequest(req as unknown as NodeRequestLike)));
          } catch (error) {
            server.config.logger.error(`/api/assistant failed: ${error instanceof Error ? error.message : String(error)}`);
            res.statusCode = 500;
            res.setHeader("content-type", "application/json");
            res.end(JSON.stringify({ error: "handler failed" }));
          }
        })();
      });
    },
  };
}
