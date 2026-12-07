import { useEffect, useRef, useState } from "react";
import { getMark, MEDIA, mediumByMark, Sheet, type MediumId } from "./lead";

const SIZE_MIN = 0.45;
const SIZE_MAX = 2.6;

function clampSize(n: number) {
	return Math.max(SIZE_MIN, Math.min(SIZE_MAX, n));
}

function cssColor(rgb: [number, number, number]) {
	return `rgb(${rgb[0]} ${rgb[1]} ${rgb[2]})`;
}

function ToolGlyph({ markId, erasing }: { markId: string; erasing: boolean }) {
	if (erasing) {
		return (
			<svg width="34" height="20" viewBox="0 0 34 20" className="absolute" style={{ left: -17, top: -10 }} aria-hidden="true">
				<rect x="0.5" y="0.5" width="33" height="19" fill="#f0d2cc" stroke="#101a1b" />
				<rect x="0.5" y="0.5" width="11" height="19" fill="#ddd7d0" stroke="#101a1b" />
			</svg>
		);
	}
	const mark = getMark(markId);
	const color = cssColor(mark.rgb);
	if (mark.glyph === "pencil") {
		return (
			<svg width="18" height="148" viewBox="0 0 18 148" className="absolute" style={{ left: -9, top: -146 }} aria-hidden="true">
				<path d="M3 12h12v96H3z" fill="#e0b44e" />
				<path d="M3 12h3v96H3z" fill="#f0cb73" />
				<path d="M12 12h3v96h-3z" fill="#c79632" />
				<path d="M5.2 12h1.4v96H5.2z" fill="#f6de9a" />
				<path d="M3 7h12v6H3z" fill="#d9c6b2" />
				<path d="M3 2h12v6H3z" fill="#c46b6b" />
				<path d="M3 2h12v2H3z" fill="#a45454" />
				<path d="M3 108 L9 142 L15 108 Z" fill="#f3ddc0" />
				<path d="M5.6 108 L9 136 L12.4 108 Z" fill="#e4c89a" />
				<path d="M7.5 126 L9 146 L10.5 126 Z" fill="#242220" />
			</svg>
		);
	}
	if (mark.glyph === "stick") {
		return (
			<svg width="16" height="92" viewBox="0 0 16 92" className="absolute" style={{ left: -8, top: -90 }} aria-hidden="true">
				<path d="M3 6h10v58H3z" fill="#2c2926" />
				<path d="M3 6h3v58H3z" fill="#45413c" />
				<path d="M3 2h10v6H3z" fill="#5c564e" />
				<path d="M3 64 L8 90 L13 64 Z" fill="#1a1816" />
				<path d="M5.2 70 L8 88 L10.8 70 Z" fill="#3a3632" />
			</svg>
		);
	}
	if (mark.glyph === "crayon") {
		return (
			<svg width="22" height="78" viewBox="0 0 22 78" className="absolute" style={{ left: -11, top: -76 }} aria-hidden="true">
				<path d="M4 14h14v36H4z" fill={color} />
				<path d="M4 14h3.5v36H4z" fill="#fff" opacity="0.28" />
				<path d="M4 6h14v10H4z" fill="#f3ecdf" stroke="#101a1b" strokeWidth="0.6" />
				<path d="M4 6h14v3H4z" fill="#e4d8c4" />
				<path d="M4 50 L11 76 L18 50 Z" fill={color} />
				<path d="M7 50 L11 70 L15 50 Z" fill="#000" opacity="0.12" />
			</svg>
		);
	}
	if (mark.glyph === "chalk") {
		return (
			<svg width="18" height="70" viewBox="0 0 18 70" className="absolute" style={{ left: -9, top: -68 }} aria-hidden="true">
				<path d="M3 4h12v42H3z" fill={color} stroke="#101a1b" strokeWidth="0.7" />
				<path d="M3 4h3v42H3z" fill="#fff" opacity="0.35" />
				<path d="M3 46 L9 68 L15 46 Z" fill={color} stroke="#101a1b" strokeWidth="0.7" />
			</svg>
		);
	}
	if (mark.glyph === "pen") {
		return (
			<svg width="14" height="142" viewBox="0 0 14 142" className="absolute" style={{ left: -7, top: -140 }} aria-hidden="true">
				<path d="M4 2h6v96H4z" fill="#1c2430" />
				<path d="M4 2h2v96H4z" fill="#3c4a5c" />
				<path d="M3 94h8l-4 34z" fill="#c5ccd2" />
				<path d="M6.15 116 L7 140 L7.85 116 Z" fill={color} />
			</svg>
		);
	}
	return (
		<svg width="18" height="136" viewBox="0 0 18 136" className="absolute" style={{ left: -9, top: -134 }} aria-hidden="true">
			<path d="M6 2h6v78H6z" fill="#8d5a34" />
			<path d="M6 2h2v78H6z" fill="#c4895a" />
			<path d="M4 76h10v12H4z" fill="#c4beb4" />
			<path d="M4 86h10v4H4z" fill="#8e8880" />
			<path d="M3.5 88 L9 134 L14.5 88 Z" fill={color} />
			<path d="M7 92 L9 128 L11 92 Z" fill="#fff" opacity="0.2" />
		</svg>
	);
}

export default function Pencil() {
	const sheetEl = useRef<HTMLDivElement>(null);
	const paperRef = useRef<HTMLCanvasElement>(null);
	const leadRef = useRef<HTMLCanvasElement>(null);
	const cursorRef = useRef<HTMLDivElement>(null);
	const sheetRef = useRef<Sheet | null>(null);
	const ui = useRef({ mark: "hb", erasing: false, size: 1.1 });

	const [mark, setMark] = useState("hb");
	const [erasing, setErasing] = useState(false);
	const [size, setSize] = useState(1.1);
	const [canUndo, setCanUndo] = useState(false);
	const [canRedo, setCanRedo] = useState(false);
	const [drawn, setDrawn] = useState(false);

	ui.current = { mark, erasing, size };
	const active = getMark(mark);
	const family = mediumByMark(mark);

	useEffect(() => {
		const paper = paperRef.current;
		const lead = leadRef.current;
		const sheetNode = sheetEl.current;
		if (!paper || !lead || !sheetNode) return;

		const sheet = new Sheet(paper, lead, (history) => {
			setCanUndo(history.canUndo);
			setCanRedo(history.canRedo);
			setDrawn(history.drawn);
		});
		sheet.mark = ui.current.mark;
		sheet.erasing = ui.current.erasing;
		sheet.size = ui.current.size;
		sheetRef.current = sheet;

		const placeCursor = (x: number, y: number, show: boolean) => {
			const el = cursorRef.current;
			if (!el) return;
			const tilt = ui.current.erasing ? -18 : getMark(ui.current.mark).tilt;
			el.style.transform = `translate(${x}px, ${y}px) rotate(${tilt}deg)`;
			el.style.opacity = show ? "1" : "0";
		};

		const local = (event: PointerEvent) => {
			const rect = lead.getBoundingClientRect();
			return {
				x: event.clientX - rect.left,
				y: event.clientY - rect.top,
				t: event.timeStamp,
				pressure: event.pressure,
				pen: event.pointerType === "pen",
				show: event.pointerType !== "touch",
			};
		};

		let pointerId: number | null = null;

		const onDown = (event: PointerEvent) => {
			if (event.button !== 0 && event.button !== 2) return;
			event.preventDefault();
			pointerId = event.pointerId;
			lead.setPointerCapture(event.pointerId);
			const point = local(event);
			placeCursor(point.x, point.y, point.show);
			sheet.mark = ui.current.mark;
			sheet.erasing = ui.current.erasing;
			sheet.size = ui.current.size;
			sheet.down(point.x, point.y, point.t, point.pressure, point.pen, event.button === 2);
		};

		const onMove = (event: PointerEvent) => {
			const point = local(event);
			if (pointerId === null || event.pointerId === pointerId) {
				placeCursor(point.x, point.y, point.show);
			}
			if (pointerId === null || event.pointerId !== pointerId) return;
			const coalesced = event.getCoalescedEvents?.() ?? [];
			const events = coalesced.length > 0 ? coalesced : [event];
			for (const sample of events) {
				const next = local(sample);
				sheet.move(next.x, next.y, next.t, next.pressure, next.pen);
			}
		};

		const onUp = (event: PointerEvent) => {
			if (pointerId === null || event.pointerId !== pointerId) return;
			pointerId = null;
			const point = local(event);
			placeCursor(point.x, point.y, point.show);
			sheet.move(point.x, point.y, point.t, point.pressure, point.pen);
			sheet.up();
		};

		const onLeave = (event: PointerEvent) => {
			if (pointerId !== null) return;
			placeCursor(local(event).x, local(event).y, false);
		};

		const onContext = (event: Event) => event.preventDefault();

		lead.addEventListener("pointerdown", onDown);
		lead.addEventListener("pointermove", onMove);
		lead.addEventListener("pointerup", onUp);
		lead.addEventListener("pointercancel", onUp);
		lead.addEventListener("pointerleave", onLeave);
		lead.addEventListener("contextmenu", onContext);

		const watch = new ResizeObserver(() => {
			const rect = sheetNode.getBoundingClientRect();
			sheet.resize(rect.width, rect.height);
		});
		watch.observe(sheetNode);
		const rect = sheetNode.getBoundingClientRect();
		sheet.resize(rect.width, rect.height);

		return () => {
			watch.disconnect();
			lead.removeEventListener("pointerdown", onDown);
			lead.removeEventListener("pointermove", onMove);
			lead.removeEventListener("pointerup", onUp);
			lead.removeEventListener("pointercancel", onUp);
			lead.removeEventListener("pointerleave", onLeave);
			lead.removeEventListener("contextmenu", onContext);
			sheet.destroy();
			if (sheetRef.current === sheet) sheetRef.current = null;
		};
	}, []);

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			const sheet = sheetRef.current;
			if (!sheet) return;
			const target = event.target as HTMLElement | null;
			if (target && (target.tagName === "TEXTAREA" || (target.tagName === "INPUT" && (target as HTMLInputElement).type !== "range"))) {
				return;
			}
			const key = event.key.toLowerCase();
			if ((event.ctrlKey || event.metaKey) && key === "z") {
				event.preventDefault();
				if (event.shiftKey) sheet.redo();
				else sheet.undo();
				return;
			}
			if ((event.ctrlKey || event.metaKey) && key === "y") {
				event.preventDefault();
				sheet.redo();
				return;
			}
			if (event.key === "[") setSize((value) => clampSize(value - 0.08));
			if (event.key === "]") setSize((value) => clampSize(value + 0.08));
			if (key === "e") {
				sheet.erasing = true;
				setErasing(true);
				return;
			}
			const medium = MEDIA.find((item) => item.key === key);
			if (medium) {
				const next = medium.marks.includes(sheet.mark) ? sheet.mark : medium.marks[0];
				sheet.mark = next;
				sheet.erasing = false;
				setMark(next);
				setErasing(false);
				return;
			}
			const variant = Number(event.key) - 1;
			if (variant >= 0 && variant < 9) {
				const group = mediumByMark(sheet.mark);
				const next = group.marks[variant];
				if (!next) return;
				sheet.mark = next;
				sheet.erasing = false;
				setMark(next);
				setErasing(false);
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	useEffect(() => {
		const sheet = sheetRef.current;
		if (!sheet) return;
		sheet.mark = mark;
		sheet.erasing = erasing;
		sheet.size = size;
		const el = cursorRef.current;
		if (!el) return;
		const tilt = erasing ? -18 : getMark(mark).tilt;
		el.style.transform = el.style.transform.replace(/rotate\([^)]+\)/, `rotate(${tilt}deg)`);
	}, [mark, erasing, size]);

	const chooseMedium = (id: MediumId) => {
		const medium = MEDIA.find((item) => item.id === id);
		if (!medium) return;
		const next = medium.marks.includes(mark) ? mark : medium.marks[0];
		setMark(next);
		setErasing(false);
	};

	const point = (erasing ? 9 : active.radius) * size;

	return (
		<div className="text-fg-default w-full touch-none select-none" style={{ height: "100dvh", position: "relative" }}>
			<div ref={sheetEl} className="overflow-hidden bg-[#f6f1e6] shadow-[0_16px_40px_rgba(16,26,27,0.12),inset_0_0_0_1px_rgba(16,26,27,0.14)]" style={{ position: "absolute", inset: "0.75rem" }}>
				<canvas ref={paperRef} className="pointer-events-none absolute inset-0 h-full w-full" />
				<canvas
					ref={leadRef}
					aria-label="Drawing"
					className="absolute inset-0 z-[1] h-full w-full touch-none"
					style={{ cursor: "none" }}
				/>
				{!drawn && (
					<p
						className="font-display pointer-events-none absolute z-10 m-0 w-72 text-center text-[15px] leading-relaxed text-[#8d8376]"
						style={{ top: "46%", left: "42%", transform: "translate(-50%, -50%)" }}
					>
						Drag to draw. The palette floats on the right.
					</p>
				)}
				<div
					ref={cursorRef}
					className="pointer-events-none absolute top-0 left-0 z-20 opacity-0"
					style={{ transformOrigin: "0 0", filter: "drop-shadow(1px 2px 1px rgba(16,26,27,0.28))" }}
				>
					<ToolGlyph markId={mark} erasing={erasing} />
				</div>

				<aside
					aria-label="Drawing tools"
					className="absolute z-30 flex flex-col border border-neutral-950 bg-[#fffcf7] shadow-[0_18px_40px_rgba(16,26,27,0.18)]"
					style={{
						right: "0.9rem",
						top: "50%",
						transform: "translateY(-50%)",
						width: "11.25rem",
						maxHeight: "calc(100% - 1.4rem)",
					}}
				>
					<div className="border-b border-neutral-950 px-3 py-2.5">
						<p className="font-meta text-fg-muted m-0 text-[10px]">Palette</p>
						<p className="font-display m-0 mt-1 text-xl leading-none">{erasing ? "Eraser" : family.name}</p>
						<p className="text-fg-muted m-0 mt-1.5 text-[11px] leading-snug">{erasing ? "Lifts a mark. A right-drag erases too." : family.hint}</p>
					</div>

					<div className="flex flex-col p-1.5">
						{MEDIA.map((medium) => {
							const on = !erasing && family.id === medium.id;
							return (
								<button
									key={medium.id}
									type="button"
									title={`${medium.name} (${medium.key.toUpperCase()})`}
									aria-pressed={on}
									onClick={() => chooseMedium(medium.id)}
									className={`flex cursor-pointer items-center gap-2 px-2 py-1.5 text-left ${on ? "bg-neutral-950 text-white" : "hover:bg-neutral-100"}`}
								>
									<span
										className="inline-block h-3.5 w-3.5 shrink-0 border border-current"
										style={{ background: medium.pip, boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.45)" }}
									/>
									<span className="font-meta text-[10px]">{medium.name}</span>
								</button>
							);
						})}
						<button
							type="button"
							title="Eraser (E)"
							aria-pressed={erasing}
							onClick={() => setErasing((value) => !value)}
							className={`mt-1 flex cursor-pointer items-center gap-2 border-t border-neutral-950 px-2 py-1.5 text-left ${erasing ? "bg-neutral-950 text-white" : "hover:bg-neutral-100"}`}
						>
							<span className="inline-block h-3.5 w-3.5 shrink-0 border border-current bg-[#f0d2cc]" />
							<span className="font-meta text-[10px]">Eraser</span>
						</button>
					</div>

					<div className="border-t border-neutral-950 px-3 py-2.5">
						<p className="font-meta text-fg-muted m-0 mb-2 text-[10px]">{family.variant === "chip" ? "Color" : "Kind"}</p>
						{family.variant === "text" ? (
							<div className="flex flex-wrap gap-1">
								{family.marks.map((id) => {
									const item = getMark(id);
									const on = !erasing && mark === id;
									return (
										<button
											key={id}
											type="button"
											title={item.title}
											aria-pressed={on}
											onClick={() => {
												setMark(id);
												setErasing(false);
											}}
											className={`font-meta cursor-pointer border border-neutral-950 px-1.5 py-1 text-[10px] ${on ? "bg-neutral-950 text-white" : "bg-white hover:bg-neutral-100"}`}
										>
											{item.name}
										</button>
									);
								})}
							</div>
						) : (
							<div className="flex flex-wrap gap-1.5">
								{family.marks.map((id) => {
									const item = getMark(id);
									const on = !erasing && mark === id;
									return (
										<button
											key={id}
											type="button"
											title={item.title}
											aria-label={item.name}
											aria-pressed={on}
											onClick={() => {
												setMark(id);
												setErasing(false);
											}}
											className="h-6 w-6 cursor-pointer"
											style={{
												background: cssColor(item.rgb),
												boxShadow: on
													? "0 0 0 1px #fffcf7, 0 0 0 2px #101a1b"
													: "inset 0 0 0 1px rgba(16,26,27,0.45)",
											}}
										/>
									);
								})}
							</div>
						)}
					</div>

					<label className="flex items-center gap-2 border-t border-neutral-950 px-3 py-2.5">
						<span className="font-meta text-[10px] text-neutral-700">Size</span>
						<input
							type="range"
							min={SIZE_MIN}
							max={SIZE_MAX}
							step={0.01}
							value={size}
							aria-label="Stroke size"
							onChange={(event) => setSize(Number(event.target.value))}
							className="w-full accent-neutral-950"
						/>
						<span
							className="inline-block shrink-0 rounded-full border border-neutral-950"
							style={{
								width: Math.max(8, Math.min(22, point * 1.6)),
								height: Math.max(8, Math.min(22, point * 1.6)),
								background: erasing ? "#f0d2cc" : cssColor(active.rgb),
							}}
						/>
					</label>

					<div className="font-meta mt-auto flex border-t border-neutral-950 text-[10px]">
						<button
							type="button"
							title="Undo (Ctrl+Z)"
							disabled={!canUndo}
							onClick={() => sheetRef.current?.undo()}
							className="flex-1 cursor-pointer border-r border-neutral-950 px-2 py-2 hover:bg-neutral-100 disabled:cursor-default disabled:opacity-30"
						>
							Undo
						</button>
						<button
							type="button"
							title="Redo (Ctrl+Shift+Z)"
							disabled={!canRedo}
							onClick={() => sheetRef.current?.redo()}
							className="flex-1 cursor-pointer border-r border-neutral-950 px-2 py-2 hover:bg-neutral-100 disabled:cursor-default disabled:opacity-30"
						>
							Redo
						</button>
						<button
							type="button"
							onClick={() => sheetRef.current?.clear()}
							className="flex-1 cursor-pointer px-2 py-2 hover:bg-neutral-100"
						>
							Clear
						</button>
					</div>
				</aside>
			</div>
		</div>
	);
}
