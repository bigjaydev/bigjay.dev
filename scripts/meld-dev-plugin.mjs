/**
 * Vite middleware so `astro dev` serves /api/meld from the sketch store.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";

const storePath = path
	.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/sketches/2026-12-13/store.ts")
	.replace(/\\/g, "/");

function readBody(req) {
	return new Promise((resolve, reject) => {
		const chunks = [];
		req.on("data", (chunk) => chunks.push(chunk));
		req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
		req.on("error", reject);
	});
}

function attach(server) {
	server.middlewares.use(async (req, res, next) => {
		const urlPath = (req.url ?? "").split("?")[0];
		if (urlPath !== "/api/meld") {
			next();
			return;
		}

		try {
			const mod = await server.ssrLoadModule(storePath);
			const raw = req.method === "POST" ? await readBody(req) : null;
			const result = await mod.handleMeld(req.method ?? "GET", raw);
			res.statusCode = result.status;
			res.setHeader("Content-Type", "application/json; charset=utf-8");
			res.setHeader("Cache-Control", "no-store");
			res.end(result.body == null ? "" : JSON.stringify(result.body));
		} catch (err) {
			res.statusCode = 500;
			res.setHeader("Content-Type", "application/json; charset=utf-8");
			res.end(
				JSON.stringify({
					error: err instanceof Error ? err.message : "meld failed",
				}),
			);
		}
	});
}

export function meldDevPlugin() {
	return {
		name: "meld-dev",
		configureServer(server) {
			attach(server);
		},
		configurePreviewServer(server) {
			attach(server);
		},
	};
}
