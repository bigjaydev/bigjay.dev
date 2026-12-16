export type Track = {
	title: string;
	author: string;
	thumb: string;
	buffer: AudioBuffer;
};

const ID = /^[\w-]{11}$/;
const MAX_SECONDS = 6 * 60;
const MAX_BYTES = 8_000_000;

type Format = {
	itag?: string | number;
	type?: string;
	bitrate?: string | number;
	url?: string;
	contentLength?: string | number;
	clen?: string | number;
};

type VideoInfo = {
	title?: string;
	author?: string;
	lengthSeconds?: number | string;
	error?: string;
	adaptiveFormats?: Format[];
	videoThumbnails?: { url?: string; quality?: string }[];
};

export function videoId(input: string): string | null {
	const text = input.trim();
	if (ID.test(text)) return text;
	let url: URL;
	try {
		url = new URL(text);
	} catch {
		return null;
	}
	const host = url.hostname.replace(/^www\./, "");
	if (host === "youtu.be") {
		const id = url.pathname.split("/").filter(Boolean)[0] ?? "";
		return ID.test(id) ? id : null;
	}
	if (
		host === "youtube.com" ||
		host === "m.youtube.com" ||
		host === "music.youtube.com" ||
		host === "youtube-nocookie.com"
	) {
		const fromQuery = url.searchParams.get("v");
		if (fromQuery && ID.test(fromQuery)) return fromQuery;
		const parts = url.pathname.split("/").filter(Boolean);
		const head = parts[0];
		const id = parts[1] ?? "";
		if ((head === "shorts" || head === "embed" || head === "live") && ID.test(id)) return id;
	}
	return null;
}

async function instanceHosts(signal: AbortSignal): Promise<string[]> {
	const fallback = ["yt.chocolatemoo53.com"];
	try {
		const res = await fetch("https://api.invidious.io/instances.json?sort_by=health", { signal });
		if (!res.ok) return fallback;
		const rows: unknown = await res.json();
		if (!Array.isArray(rows)) return fallback;
		const hosts: string[] = [];
		for (const row of rows) {
			if (
				!Array.isArray(row) ||
				typeof row[0] !== "string" ||
				!row[1] ||
				typeof row[1] !== "object"
			) {
				continue;
			}
			const meta = row[1] as { api?: boolean | null; cors?: boolean | null; type?: string };
			if (meta.api && meta.cors && meta.type === "https") hosts.push(row[0]);
		}
		return hosts.length ? hosts : fallback;
	} catch (error) {
		if (signal.aborted) throw error;
		return fallback;
	}
}

function pickFormat(formats: Format[]): Format | null {
	const audio = formats.filter(
		(format) => format.url && String(format.type || "").startsWith("audio/webm"),
	);
	const ranked = audio
		.filter((format) => {
			const bitrate = Number(format.bitrate);
			return bitrate >= 48_000 && bitrate <= 160_000;
		})
		.sort((a, b) => Number(b.bitrate) - Number(a.bitrate));
	return ranked[0] ?? audio[0] ?? null;
}

function thumbOf(info: VideoInfo): string {
	const thumbs = info.videoThumbnails ?? [];
	const preferred =
		thumbs.find((thumb) => thumb.quality === "medium") ??
		thumbs.find((thumb) => thumb.quality === "high") ??
		thumbs[0];
	return preferred?.url ?? "";
}

async function readBytes(
	url: string,
	signal: AbortSignal,
	onProgress: (ratio: number) => void,
): Promise<ArrayBuffer> {
	const res = await fetch(url, { signal });
	if (!res.ok || !res.body) throw new Error("The audio stream refused the download.");
	const total = Number(res.headers.get("content-length")) || 0;
	const reader = res.body.getReader();
	const chunks: Uint8Array[] = [];
	let got = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		if (!value) continue;
		got += value.byteLength;
		if (got > MAX_BYTES) {
			await reader.cancel();
			throw new Error("That video is too long to turn into a chart.");
		}
		chunks.push(value);
		if (total > 0) onProgress(Math.min(1, got / total));
	}
	const bytes = new Uint8Array(got);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return bytes.buffer;
}

async function loadFromHost(
	host: string,
	id: string,
	ctx: AudioContext,
	signal: AbortSignal,
	onStatus: (status: string) => void,
): Promise<Track> {
	onStatus("Finding a stream…");
	const res = await fetch(`https://${host}/api/v1/videos/${id}?local=true`, { signal });
	if (!res.ok) throw new Error("The video lookup failed.");
	const info = (await res.json()) as VideoInfo;
	if (info.error) throw new Error(info.error);
	const seconds = Number(info.lengthSeconds);
	if (Number.isFinite(seconds) && seconds > MAX_SECONDS) {
		throw new Error("Pick a video under 6 minutes.");
	}
	const format = pickFormat(info.adaptiveFormats ?? []);
	if (!format?.url) throw new Error("That video has no audio stream.");

	onStatus("Downloading audio…");
	const bytes = await readBytes(format.url, signal, (ratio) => {
		onStatus(`Downloading audio… ${Math.round(ratio * 100)}%`);
	});

	onStatus("Decoding audio…");
	const buffer = await ctx.decodeAudioData(bytes.slice(0));
	return {
		title: info.title?.trim() || "Untitled",
		author: info.author?.trim() || "",
		thumb: thumbOf(info),
		buffer,
	};
}

export async function loadTrack(
	pageUrl: string,
	ctx: AudioContext,
	onStatus: (status: string) => void,
	signal: AbortSignal,
): Promise<Track> {
	const id = videoId(pageUrl);
	if (!id) throw new Error("That doesn't look like a YouTube link.");
	const hosts = await instanceHosts(signal);
	let last = "Couldn't open that video. Try another link.";
	for (const host of hosts.slice(0, 3)) {
		try {
			return await loadFromHost(host, id, ctx, signal, onStatus);
		} catch (error) {
			if (signal.aborted) throw error;
			last = error instanceof Error && error.message ? error.message : last;
		}
	}
	throw new Error(last);
}
