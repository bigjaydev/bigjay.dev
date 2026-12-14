import { handleMeld } from "../src/sketches/2026-12-13/store";

export const config = {
	runtime: "nodejs",
	maxDuration: 60,
};

async function respond(request: Request) {
	try {
		const raw = request.method === "POST" ? await request.text() : null;
		const result = await handleMeld(request.method, raw);
		const body = result.body == null ? null : JSON.stringify(result.body);
		return new Response(body, {
			status: result.status,
			headers: {
				"Content-Type": "application/json; charset=utf-8",
				"Cache-Control": "no-store",
			},
		});
	} catch (error) {
		const message = error instanceof Error ? error.message : "Fuse failed.";
		return new Response(JSON.stringify({ error: message }), {
			status: 500,
			headers: {
				"Content-Type": "application/json; charset=utf-8",
				"Cache-Control": "no-store",
			},
		});
	}
}

// Vercel calls either the method exports or the fetch handler.
async function handler(request: Request) {
	return respond(request);
}

export default {
	fetch: handler,
};

export function GET(request: Request) {
	return respond(request);
}

export function POST(request: Request) {
	return respond(request);
}
