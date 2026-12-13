import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import "./meld.css";
import { STARTERS, type ElementRecord } from "./starters";

const CARD_W = 112;
const CARD_H = 92;
const MERGE_MS = 280;

type Token = {
	uid: string;
	name: string;
	emoji: string;
	x: number;
	y: number;
	pending?: boolean;
	born?: boolean;
	merging?: boolean;
	unique?: boolean;
};

type SessionFind = ElementRecord & { unique: boolean };

type DragKind = {
	name: string;
	emoji: string;
};

type ToastNote = {
	id: string;
	emoji: string;
	name: string;
};

function clamp(value: number, min: number, max: number) {
	return Math.min(Math.max(value, min), Math.max(min, max));
}

function isKind(value: unknown): value is ElementRecord {
	if (!value || typeof value !== "object") return false;
	const record = value as ElementRecord;
	return (
		typeof record.name === "string" &&
		typeof record.emoji === "string" &&
		typeof record.starter === "boolean"
	);
}

function orderKinds(list: ElementRecord[]) {
	const byName = new Map<string, ElementRecord>();
	for (const item of list) byName.set(item.name, item);
	const starters = STARTERS.map(
		(starter) => byName.get(starter.name) ?? { ...starter, starter: true },
	);
	const found = [...byName.values()].filter(
		(item) => !STARTERS.some((starter) => starter.name === item.name),
	);
	return [...starters, ...found];
}

function overlaps(a: { x: number; y: number }, b: { x: number; y: number }) {
	return (
		a.x < b.x + CARD_W - 18 &&
		a.x + CARD_W - 18 > b.x &&
		a.y < b.y + CARD_H - 16 &&
		a.y + CARD_H - 16 > b.y
	);
}

function wait(ms: number) {
	if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || ms <= 0) {
		return Promise.resolve();
	}
	return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export default function Meld() {
	const stageRef = useRef<HTMLDivElement>(null);
	const tokensRef = useRef<Token[]>([]);
	const busyRef = useRef(false);
	const [tokens, setTokens] = useState<Token[]>([]);
	const [kinds, setKinds] = useState<ElementRecord[]>(
		STARTERS.map((starter) => ({ ...starter, starter: true })),
	);
	const [status, setStatus] = useState("Drag an element from the side onto another.");
	const [hot, setHot] = useState<string | null>(null);
	const [raised, setRaised] = useState<string | null>(null);
	const [ghost, setGhost] = useState<(DragKind & { x: number; y: number }) | null>(null);
	const [found, setFound] = useState<SessionFind[]>([]);
	const [toasts, setToasts] = useState<ToastNote[]>([]);

	function commit(next: Token[] | ((prev: Token[]) => Token[])) {
		const value = typeof next === "function" ? next(tokensRef.current) : next;
		tokensRef.current = value;
		setTokens(value);
	}

	useEffect(() => {
		const controller = new AbortController();
		fetch("/api/meld", { signal: controller.signal, cache: "no-store" })
			.then(async (res) => {
				const data = (await res.json().catch(() => null)) as {
					elements?: unknown;
					error?: string;
				} | null;
				if (!res.ok) throw new Error(data?.error || "The catalog is offline.");
				if (!Array.isArray(data?.elements)) return;
				const incoming = data.elements.filter(isKind).filter((item) => item.starter);
				setKinds((prev) => orderKinds([...prev.filter((item) => item.starter), ...incoming]));
			})
			.catch((error: unknown) => {
				if (error instanceof DOMException && error.name === "AbortError") return;
				setStatus(error instanceof Error ? error.message : "The catalog is offline.");
			});
		return () => controller.abort();
	}, []);

	function stageBox() {
		const stage = stageRef.current;
		if (!stage) return null;
		const rect = stage.getBoundingClientRect();
		return { rect, width: rect.width, height: rect.height };
	}

	function remember(element: ElementRecord, discovered: boolean) {
		if (element.starter) return;
		setFound((prev) => {
			const existing = prev.find((item) => item.name === element.name);
			if (!existing) return [...prev, { ...element, unique: discovered }];
			if (!discovered || existing.unique) return prev;
			return prev.map((item) => (item.name === element.name ? { ...item, unique: true } : item));
		});
	}

	function pushToast(element: ElementRecord) {
		const id = crypto.randomUUID();
		setToasts((prev) => [...prev.slice(-2), { id, emoji: element.emoji, name: element.name }]);
		window.setTimeout(() => {
			setToasts((prev) => prev.filter((toast) => toast.id !== id));
		}, 3400);
	}

	async function fuse(
		a: DragKind,
		b: DragKind,
		at: { x: number; y: number },
		consumed: string[],
		restore: Token[],
	) {
		if (a.name === b.name) {
			setStatus("Those are the same element.");
			return;
		}
		if (busyRef.current) {
			setStatus("Still fusing the last pair.");
			return;
		}
		const box = stageBox();
		if (!box) return;
		busyRef.current = true;
		const x = clamp(at.x, 16, box.width - CARD_W - 16);
		const y = clamp(at.y, 16, box.height - CARD_H - 16);
		const uid = crypto.randomUUID();
		commit((prev) => [
			...prev.map((token) =>
				consumed.includes(token.uid) ? { ...token, x, y, merging: true } : token,
			),
			{ uid, name: "Fusing", emoji: `${a.emoji}${b.emoji}`, x, y, pending: true },
		]);
		setStatus(`Fusing ${a.name} and ${b.name}.`);
		try {
			const res = await Promise.all([
				fetch("/api/meld", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					cache: "no-store",
					body: JSON.stringify({ a: a.name, b: b.name }),
				}),
				wait(MERGE_MS),
			]).then(([response]) => response);
			const data = (await res.json().catch(() => null)) as {
				element?: ElementRecord;
				discovered?: boolean;
				error?: string;
			} | null;
			if (!res.ok || !data?.element || !isKind(data.element)) {
				throw new Error(data?.error || "The fuse did not return an element.");
			}
			const element = data.element;
			const discovered = data.discovered === true;
			commit((prev) => [
				...prev.filter((token) => !consumed.includes(token.uid) && token.uid !== uid),
				{ uid, name: element.name, emoji: element.emoji, x, y, born: true, unique: discovered },
			]);
			remember(element, discovered);
			setStatus(`${a.name} + ${b.name} → ${element.name}`);
			if (discovered) pushToast(element);
		} catch (error) {
			commit((prev) => [
				...prev.filter((token) => !consumed.includes(token.uid) && token.uid !== uid),
				...restore,
			]);
			setStatus(error instanceof Error ? error.message : "The fuse failed.");
		} finally {
			busyRef.current = false;
		}
	}

	function hitToken(token: { x: number; y: number; uid?: string }) {
		let best: Token | null = null;
		let bestDistance = Number.POSITIVE_INFINITY;
		for (const other of tokensRef.current) {
			if (other.uid === token.uid || other.pending || other.merging) continue;
			if (!overlaps(token, other)) continue;
			const dx = other.x - token.x;
			const dy = other.y - token.y;
			const distance = dx * dx + dy * dy;
			if (distance < bestDistance) {
				best = other;
				bestDistance = distance;
			}
		}
		return best;
	}

	function tokenAtPoint(x: number, y: number) {
		const stack = document.elementsFromPoint(x, y);
		for (const node of stack) {
			if (!(node instanceof HTMLElement)) continue;
			const card = node.closest("[data-uid]");
			if (!(card instanceof HTMLElement)) continue;
			const uid = card.dataset.uid;
			const token = tokensRef.current.find((item) => item.uid === uid);
			if (token && !token.pending && !token.merging) return token;
		}
		return null;
	}

	function onTokenPointerDown(event: ReactPointerEvent, token: Token) {
		if (event.button !== 0 || token.pending || token.merging) return;
		event.preventDefault();
		event.stopPropagation();
		const origin = { x: token.x, y: token.y };
		const pointer = { x: event.clientX, y: event.clientY };
		const point = { x: token.x, y: token.y };
		setRaised(token.uid);
		setGhost(null);

		const move = (ev: PointerEvent) => {
			const box = stageBox();
			if (!box) return;
			point.x = clamp(origin.x + (ev.clientX - pointer.x), 16, box.width - CARD_W - 16);
			point.y = clamp(origin.y + (ev.clientY - pointer.y), 16, box.height - CARD_H - 16);
			commit((prev) =>
				prev.map((item) => (item.uid === token.uid ? { ...item, x: point.x, y: point.y } : item)),
			);
			setHot(hitToken({ ...point, uid: token.uid })?.uid ?? null);
		};

		const end = () => {
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", end);
			window.removeEventListener("pointercancel", end);
			setRaised(null);
			const target = hitToken({ ...point, uid: token.uid });
			setHot(null);
			if (!target) return;
			const home = tokensRef.current.find((item) => item.uid === token.uid) ?? token;
			void fuse(
				token,
				target,
				{ x: (point.x + target.x) / 2, y: (point.y + target.y) / 2 },
				[token.uid, target.uid],
				[
					{ ...home, x: origin.x, y: origin.y, merging: false },
					{ ...target, merging: false },
				],
			);
		};

		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", end);
		window.addEventListener("pointercancel", end);
	}

	function onChipPointerDown(event: ReactPointerEvent, kind: ElementRecord) {
		if (event.button !== 0) return;
		event.preventDefault();
		setGhost({ name: kind.name, emoji: kind.emoji, x: event.clientX, y: event.clientY });

		const move = (ev: PointerEvent) => {
			setGhost({ name: kind.name, emoji: kind.emoji, x: ev.clientX, y: ev.clientY });
			setHot(tokenAtPoint(ev.clientX, ev.clientY)?.uid ?? null);
		};

		const end = (ev: PointerEvent) => {
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", end);
			window.removeEventListener("pointercancel", end);
			setGhost(null);
			setHot(null);
			const box = stageBox();
			if (!box) return;
			const { rect } = box;
			const inside =
				ev.clientX >= rect.left &&
				ev.clientX <= rect.right &&
				ev.clientY >= rect.top &&
				ev.clientY <= rect.bottom;
			if (!inside) return;
			const target = tokenAtPoint(ev.clientX, ev.clientY);
			if (target) {
				void fuse(
					kind,
					target,
					{ x: target.x, y: target.y },
					[target.uid],
					[{ ...target, merging: false }],
				);
				return;
			}
			commit((prev) => [
				...prev,
				{
					uid: crypto.randomUUID(),
					name: kind.name,
					emoji: kind.emoji,
					x: clamp(ev.clientX - rect.left - CARD_W / 2, 16, box.width - CARD_W - 16),
					y: clamp(ev.clientY - rect.top - CARD_H / 2, 16, box.height - CARD_H - 16),
				},
			]);
		};

		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", end);
		window.addEventListener("pointercancel", end);
	}

	const starters = kinds.filter((kind) => kind.starter);
	const dragging = raised !== null || ghost !== null;

	return (
		<div className={dragging ? "meld is-dragging" : "meld"}>
			<header className="meld-bar">
				<div>
					<p className="meld-title">Meld</p>
					<p className="meld-status" role="status">
						{status}
					</p>
				</div>
			</header>

			<div className="meld-body">
				<div className="meld-stage" ref={stageRef}>
					<div className="meld-marks" aria-hidden="true">
						<span />
						<span />
						<span />
						<span />
					</div>
					{tokens.length === 0 ? (
						<p className="meld-empty-stage">Drop two elements here and stack one on the other.</p>
					) : null}
					{tokens.map((token) => {
						const className = [
							"meld-card",
							token.uid === raised ? "is-raised" : "",
							token.uid === hot ? "is-hot" : "",
							token.pending ? "is-pending" : "",
							token.merging ? "is-merging" : "",
							token.born ? "is-born" : "",
							token.unique ? "is-unique" : "",
						]
							.filter(Boolean)
							.join(" ");
						return (
							<div
								key={token.uid}
								className={className}
								data-uid={token.uid}
								style={{ left: token.x, top: token.y }}
								onPointerDown={(event) => onTokenPointerDown(event, token)}
								role="button"
								tabIndex={0}
								aria-label={token.merging ? "Merging" : `Drag ${token.name}`}
							>
								<span className="meld-emoji" aria-hidden="true">
									{token.emoji}
								</span>
								<span className="meld-name">{token.name}</span>
							</div>
						);
					})}
					<div className="meld-toasts" aria-live="polite">
						{toasts.map((toast) => (
							<div key={toast.id} className="meld-toast" role="status">
								<span className="meld-toast-emoji" aria-hidden="true">
									{toast.emoji}
								</span>
								<span>
									<span className="meld-toast-kicker">New combination</span>
									<span className="meld-toast-name">{toast.name}</span>
								</span>
							</div>
						))}
					</div>
				</div>

				<aside className="meld-side" aria-label="Elements">
					<p className="meld-side-label">Elements</p>
					{starters.map((kind) => (
						<button
							key={kind.name}
							type="button"
							className="meld-chip"
							onPointerDown={(event) => onChipPointerDown(event, kind)}
						>
							<span className="meld-chip-emoji" aria-hidden="true">
								{kind.emoji}
							</span>
							{kind.name}
						</button>
					))}
					<p className="meld-side-label is-found">Found</p>
					{found.length === 0 ? <p className="meld-empty">nothing yet</p> : null}
					{found.map((kind) => (
						<button
							key={kind.name}
							type="button"
							className={kind.unique ? "meld-chip is-unique" : "meld-chip"}
							onPointerDown={(event) => onChipPointerDown(event, kind)}
						>
							<span className="meld-chip-emoji" aria-hidden="true">
								{kind.emoji}
							</span>
							{kind.name}
							{kind.unique ? <span className="meld-chip-new">New</span> : null}
						</button>
					))}
				</aside>
			</div>

			{ghost ? (
				<div className="meld-ghost" style={{ left: ghost.x, top: ghost.y }} aria-hidden="true">
					<span className="meld-emoji">{ghost.emoji}</span>
					<span className="meld-name">{ghost.name}</span>
				</div>
			) : null}
		</div>
	);
}
