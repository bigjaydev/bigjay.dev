import { readFileSync } from "node:fs";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import type { PrismaClient } from "../../../generated/prisma/client";
import { STARTERS, type ElementRecord } from "./starters";

const MODEL = "@cf/meta/llama-3.1-8b-instruct";

const globalForPrisma = globalThis as unknown as { __meldPg?: PrismaClient };

class MeldError extends Error {
	constructor(
		message: string,
		readonly status: number,
	) {
		super(message);
	}
}

function loadEnvFile() {
	// Astro and Vercel inject env vars. Read .env too, without replacing a hosted URL with a sqlite path.
	try {
		const text = readFileSync(path.join(process.cwd(), ".env"), "utf8");
		for (const line of text.split(/\r?\n/)) {
			const trimmed = line.trim();
			if (!trimmed || trimmed.startsWith("#")) continue;
			const eq = trimmed.indexOf("=");
			if (eq <= 0) continue;
			const key = trimmed.slice(0, eq).trim();
			let value = trimmed.slice(eq + 1).trim();
			if (
				(value.startsWith('"') && value.endsWith('"')) ||
				(value.startsWith("'") && value.endsWith("'"))
			) {
				value = value.slice(1, -1);
			}
			const current = process.env[key];
			const missing = current === undefined || current === "";
			const sqliteOverride = key === "DATABASE_URL" && current?.startsWith("file:");
			if (missing || sqliteOverride) process.env[key] = value;
		}
	} catch {
		// A missing .env is fine when the host already injected the variables.
	}
}

async function db() {
	if (!globalForPrisma.__meldPg) {
		loadEnvFile();
		const connectionString = process.env.DATABASE_URL;
		if (!connectionString || connectionString.startsWith("file:")) {
			throw new MeldError("Set DATABASE_URL to the Postgres connection string.", 503);
		}
		const { PrismaClient } = await import("../../../generated/prisma/client");
		const adapter = new PrismaPg({ connectionString, max: 1 });
		globalForPrisma.__meldPg = new PrismaClient({ adapter });
	}
	return globalForPrisma.__meldPg;
}

function toPublic(element: { name: string; emoji: string; starter: boolean }): ElementRecord {
	return { name: element.name, emoji: element.emoji, starter: element.starter };
}

async function listElements(): Promise<ElementRecord[]> {
	const client = await db();
	for (const starter of STARTERS) {
		await client.element.upsert({
			where: { name: starter.name },
			update: { emoji: starter.emoji, starter: true },
			create: { name: starter.name, emoji: starter.emoji, starter: true },
		});
	}
	const elements = await client.element.findMany({ orderBy: { createdAt: "asc" } });
	return elements.map(toPublic);
}

function cloudflareAuth() {
	const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
	const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
	if (!accountId || !token) {
		throw new MeldError(
			"Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN to .env, then fuse again.",
			503,
		);
	}
	return { accountId, token };
}

const EMOJI = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/u;
const DULL = new Set([
	"thing",
	"object",
	"element",
	"item",
	"result",
	"fusion",
	"mix",
	"mixture",
	"combination",
	"new",
	"unknown",
]);

function oneEmoji(value: string): string | null {
	return value.match(EMOJI)?.[0] ?? null;
}

function oneName(value: string, parents: [string, string]): string | null {
	const cleaned = value
		.replace(/[_*#]/g, " ")
		.replace(/[^\p{L}\p{N}\s'-]/gu, "")
		.trim()
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 3)
		.join(" ");
	if (!cleaned || cleaned.length > 32) return null;
	const titled = cleaned.replace(/\p{L}+/gu, (word) => {
		if (word.length <= 2 && word === word.toUpperCase()) return word;
		return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
	});
	const lower = titled.toLowerCase();
	if (DULL.has(lower)) return null;
	if (parents.some((parent) => parent.toLowerCase() === lower)) return null;
	return titled;
}

function parseMaybeJson(value: string): unknown {
	const trimmed = value
		.trim()
		.replace(/^```(?:json)?\s*/i, "")
		.replace(/\s*```$/, "");
	try {
		return JSON.parse(trimmed);
	} catch {
		const match = trimmed.match(/\{[\s\S]*\}/);
		if (!match) throw new MeldError("The model did not return JSON.", 502);
		return JSON.parse(match[0]);
	}
}

function readInvented(payload: unknown): { emoji: string; name: string } {
	if (!payload || typeof payload !== "object") {
		throw new MeldError("Workers AI returned an empty response.", 502);
	}
	const root = payload as Record<string, unknown>;
	if (root.success === false) {
		const errors = root.errors as { message?: string }[] | undefined;
		throw new MeldError(errors?.[0]?.message || "Workers AI refused the fuse.", 502);
	}
	const result = (root.result ?? root) as Record<string, unknown>;
	let raw: unknown = result.response ?? result;
	if (typeof raw === "string") raw = parseMaybeJson(raw);
	if (!raw || typeof raw !== "object") {
		throw new MeldError("The model did not return an object.", 502);
	}
	const obj = raw as Record<string, unknown>;
	return {
		emoji: typeof obj.emoji === "string" ? obj.emoji : "",
		name: typeof obj.name === "string" ? obj.name : "",
	};
}

async function askModel(a: ElementRecord, b: ElementRecord, attempt: number) {
	const { accountId, token } = cloudflareAuth();
	const response = await fetch(
		`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${MODEL}`,
		{
			method: "POST",
			headers: {
				Authorization: `Bearer ${token}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				messages: [
					{
						role: "system",
						content:
							"You are the combination table of a crafting game. Two ingredients fuse into one new object. The name is one or two words in Title Case, a concrete noun. The emoji is a single emoji that depicts the result. The result must not be either ingredient. Choose the physical or mythical thing those two would actually make.",
					},
					{
						role: "user",
						content:
							attempt === 0
								? `Fuse ${a.emoji} ${a.name} with ${b.emoji} ${b.name}.`
								: `Fuse ${a.emoji} ${a.name} with ${b.emoji} ${b.name}. Answer with a different object than ${a.name} or ${b.name}.`,
					},
				],
				temperature: attempt === 0 ? 0.7 : 0.95,
				max_tokens: 120,
				response_format: {
					type: "json_schema",
					json_schema: {
						type: "object",
						properties: {
							emoji: { type: "string" },
							name: { type: "string" },
						},
						required: ["emoji", "name"],
					},
				},
			}),
			signal: AbortSignal.timeout(25_000),
		},
	);

	const payload = (await response.json().catch(() => null)) as unknown;
	if (!response.ok && payload && typeof payload === "object" && "errors" in payload) {
		return readInvented(payload);
	}
	if (!response.ok) {
		throw new MeldError(`Workers AI failed (${response.status}).`, 502);
	}
	return readInvented(payload);
}

async function invent(a: ElementRecord, b: ElementRecord) {
	loadEnvFile();
	let last = "";
	for (let attempt = 0; attempt < 2; attempt++) {
		const raw = await askModel(a, b, attempt);
		const emoji = oneEmoji(raw.emoji);
		const name = oneName(raw.name, [a.name, b.name]);
		if (emoji && name) return { emoji, name };
		last = raw.name || raw.emoji || "empty";
	}
	throw new MeldError(`The model did not return a usable element (${last}).`, 502);
}

function isUnique(error: unknown) {
	return (
		typeof error === "object" &&
		error !== null &&
		"code" in error &&
		(error as { code: string }).code === "P2002"
	);
}

async function combine(aName: string, bName: string) {
	const elements = await listElements();
	const a = elements.find((element) => element.name === aName);
	const b = elements.find((element) => element.name === bName);
	if (!a || !b) throw new MeldError("Both elements have to already exist.", 400);
	if (a.name === b.name) throw new MeldError("Pick two different elements.", 400);

	const [leftName, rightName] = [a.name, b.name].sort((left, right) => left.localeCompare(right));
	const client = await db();
	const existing = await client.combination.findUnique({
		where: { leftName_rightName: { leftName, rightName } },
		include: { result: true },
	});
	if (existing) return { element: toPublic(existing.result), cached: true, discovered: false };

	const invented = await invent(a, b);
	const prior = await client.element.findUnique({ where: { name: invented.name } });
	try {
		const element = await client.$transaction(async (tx) => {
			const result = await tx.element.upsert({
				where: { name: invented.name },
				update: {},
				create: { name: invented.name, emoji: invented.emoji, starter: false },
			});
			await tx.combination.create({
				data: { leftName, rightName, resultId: result.id },
			});
			return result;
		});
		return { element: toPublic(element), cached: false, discovered: prior === null };
	} catch (error) {
		if (!isUnique(error)) throw error;
		const again = await client.combination.findUnique({
			where: { leftName_rightName: { leftName, rightName } },
			include: { result: true },
		});
		if (!again) throw error;
		return { element: toPublic(again.result), cached: true, discovered: false };
	}
}

function readName(value: unknown) {
	if (typeof value !== "string") return null;
	const name = value.trim();
	if (!name || name.length > 40) return null;
	return name;
}

export async function handleMeld(method: string, rawBody: string | null) {
	try {
		if (method === "OPTIONS") return { status: 204, body: null };
		if (method === "GET") {
			return { status: 200, body: { elements: await listElements() } };
		}
		if (method !== "POST") return { status: 405, body: { error: "Use GET or POST." } };

		let parsed: unknown;
		try {
			parsed = JSON.parse(rawBody || "");
		} catch {
			return { status: 400, body: { error: "Expected a JSON body." } };
		}
		const record = parsed as { a?: unknown; b?: unknown };
		const a = readName(record.a);
		const b = readName(record.b);
		if (!a || !b) return { status: 400, body: { error: "Name both elements." } };

		const result = await combine(a, b);
		return { status: 200, body: result };
	} catch (error) {
		const status = error instanceof MeldError ? error.status : 500;
		const message = error instanceof Error ? error.message : "Fuse failed.";
		return { status, body: { error: message } };
	}
}
