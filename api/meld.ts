import { handleMeld } from "../src/sketches/2026-12-13/store";

export const config = {
	runtime: "nodejs",
};

async function respond(request: Request) {
	const raw = request.method === "POST" ? await request.text() : null;
	const result = await handleMeld(request.method, raw);
	return new Response(result.body == null ? null : JSON.stringify(result.body), {
		status: result.status,
		headers: {
			"Content-Type": "application/json; charset=utf-8",
			"Cache-Control": "no-store",
		},
	});
}

export function GET(request: Request) {
	return respond(request);
}

export function POST(request: Request) {
	return respond(request);
}
