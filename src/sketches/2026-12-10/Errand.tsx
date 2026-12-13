import { useEffect, useRef, useState } from "react";
import "./errand.css";
import {
	COLOR,
	COMMANDS,
	act,
	boot,
	dirName,
	levels,
	type ColorName,
	type Engine,
	type Instr,
	type Level,
	type Phase,
	type Program,
	type World,
} from "./logic";

const TICK_MS = 380;

type Draft = { main: Instr[]; f: Instr[]; focus: "main" | "f" };

const emptyDraft = (): Draft => ({ main: [], f: [], focus: "main" });

function cargoColor(world: World): string | null {
	if (world.carried === null) return null;
	const parcel = world.parcels.find((item) => item.id === world.carried);
	return parcel ? COLOR[parcel.color] : null;
}

function callerIndex(engine: Engine, program: Program): number | null {
	if (engine.stack.length < 2) return null;
	const parent = engine.stack[engine.stack.length - 2];
	if (!parent || parent.track !== "main") return null;
	const index = parent.pc - 1;
	if (program.main[index] !== "f") return null;
	return index;
}

export default function Errand() {
	const [index, setIndex] = useState(0);
	const [drafts, setDrafts] = useState<Draft[]>(() => levels.map(emptyDraft));
	const [engine, setEngine] = useState<Engine>(() => boot(levels[0]!));
	const [cleared, setCleared] = useState<boolean[]>(() => levels.map(() => false));

	const level = levels[index]!;
	const draft = drafts[index] ?? emptyDraft();
	const program: Program = { main: draft.main, f: draft.f };
	const programRef = useRef(program);
	programRef.current = program;

	const api = useRef({
		run: () => {},
		step: () => {},
		reset: () => {},
		backspace: () => {},
	});

	useEffect(() => {
		if (engine.phase !== "won") return;
		setCleared((prev) => {
			if (prev[index]) return prev;
			const next = [...prev];
			next[index] = true;
			return next;
		});
	}, [engine.phase, index]);

	useEffect(() => {
		if (engine.phase !== "running") return;
		const id = window.setTimeout(() => {
			setEngine((current) =>
				current.phase === "running" ? act(current, programRef.current) : current,
			);
		}, TICK_MS);
		return () => window.clearTimeout(id);
	}, [engine]);

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			const tag = (event.target as HTMLElement | null)?.tagName;
			if (tag === "INPUT" || tag === "TEXTAREA") return;
			if (event.key === "Enter") {
				event.preventDefault();
				api.current.run();
			} else if (event.key === "Backspace") {
				event.preventDefault();
				api.current.backspace();
			} else if (event.key === "Escape") {
				event.preventDefault();
				api.current.reset();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	function go(next: number) {
		setIndex(next);
		setEngine(boot(levels[next]!));
	}

	function setFocus(focus: "main" | "f") {
		setDrafts((all) => all.map((item, i) => (i === index ? { ...item, focus } : item)));
	}

	function append(instr: Instr) {
		setDrafts((all) =>
			all.map((item, i) => {
				if (i !== index) return item;
				const track = item.focus;
				const slots = track === "main" ? level.mainSlots : level.funcSlots;
				if (slots === 0 || item[track].length >= slots) return item;
				return { ...item, [track]: [...item[track], instr] };
			}),
		);
		setEngine(boot(level));
	}

	function removeAt(track: "main" | "f", slot: number) {
		setDrafts((all) =>
			all.map((item, i) =>
				i === index ? { ...item, [track]: item[track].filter((_, n) => n !== slot) } : item,
			),
		);
		setEngine(boot(level));
	}

	function run() {
		setEngine((current) => {
			if (current.phase === "paused") return { ...current, phase: "running" };
			return { ...boot(level), phase: "running" };
		});
	}

	function step() {
		setEngine((current) => {
			const base = current.phase === "paused" ? current : boot(level);
			return act({ ...base, phase: "paused" }, program);
		});
	}

	function reset() {
		setEngine(boot(level));
	}

	api.current = {
		run,
		step,
		reset,
		backspace: () => {
			const track = draft.focus;
			if (draft[track].length === 0) return;
			removeAt(track, draft[track].length - 1);
		},
	};

	const banner = engine.phase === "won" || engine.phase === "lost" ? engine.message : level.hint;
	const caller = callerIndex(engine, program);

	return (
		<div className="bg-bg-canvas text-fg-default flex h-dvh min-h-0 flex-col lg:flex-row">
			<div className="[container-type:size] flex min-h-0 min-w-0 flex-1 items-center justify-center p-4 sm:p-8">
				<Board
					level={level}
					world={engine.world}
					phase={engine.phase}
					lossKey={
						engine.phase === "lost" ? `${engine.message}-${engine.cursor?.index ?? "x"}` : ""
					}
				/>
			</div>

			<aside className="border-border-strong bg-bg-page flex max-h-[48dvh] w-full shrink-0 flex-col gap-5 overflow-y-auto border-t px-5 py-5 lg:max-h-none lg:w-[24rem] lg:border-t-0 lg:border-l">
				<div>
					<p className="font-meta text-fg-muted text-[11px]">
						Errand · {String(index + 1).padStart(2, "0")} / {String(levels.length).padStart(2, "0")}
					</p>
					<h2 className="font-display mt-2 text-4xl leading-none">{level.name}</h2>
					<p
						className="mt-3 min-h-[3.25rem] text-sm leading-relaxed"
						aria-live="polite"
						style={{
							color:
								engine.phase === "won"
									? COLOR.teal
									: engine.phase === "lost"
										? COLOR.rust
										: "var(--color-fg-muted)",
						}}
					>
						{banner}
					</p>
					{engine.phase === "won" && index < levels.length - 1 ? (
						<button
							type="button"
							onClick={() => go(index + 1)}
							className="border-border-strong font-meta hover:bg-bg-hover mt-3 h-11 w-full border text-[11px]"
						>
							Next errand
						</button>
					) : null}
				</div>

				<div className="flex gap-1.5" role="tablist" aria-label="Levels">
					{levels.map((item, i) => (
						<button
							key={item.name}
							type="button"
							role="tab"
							aria-selected={i === index}
							onClick={() => go(i)}
							className={`font-meta h-8 min-w-8 border px-2 text-[11px] ${
								i === index
									? "border-border-strong bg-fg-default text-bg-page"
									: "border-border-subtle text-fg-muted hover:border-border-strong hover:text-fg-default"
							}`}
						>
							{cleared[i] ? "✓" : i + 1}
							<span className="sr-only">
								{item.name}
								{cleared[i] ? ", delivered" : ""}
							</span>
						</button>
					))}
				</div>

				<div className="grid grid-cols-3 gap-1.5">
					{COMMANDS.filter((command) => level.palette.includes(command.id)).map((command) => {
						const slots = draft.focus === "main" ? level.mainSlots : level.funcSlots;
						const full = draft[draft.focus].length >= slots;
						return (
							<button
								key={command.id}
								type="button"
								title={full ? `${draft.focus === "main" ? "Main" : "F"} is full` : command.title}
								onClick={() => append(command.id)}
								className="border-border-strong hover:bg-bg-hover font-meta h-11 border text-[11px] disabled:opacity-40"
								disabled={full || engine.phase === "running"}
							>
								{command.label}
							</button>
						);
					})}
				</div>

				<div className="flex flex-col gap-3">
					<Track
						name="Main"
						slots={level.mainSlots}
						list={draft.main}
						focused={draft.focus === "main"}
						cursor={engine.cursor?.track === "main" ? engine.cursor.index : null}
						caller={caller}
						onFocus={() => setFocus("main")}
						onRemove={(slot) => removeAt("main", slot)}
						disabled={engine.phase === "running"}
					/>
					{level.funcSlots > 0 ? (
						<Track
							name="F"
							slots={level.funcSlots}
							list={draft.f}
							focused={draft.focus === "f"}
							cursor={engine.cursor?.track === "f" ? engine.cursor.index : null}
							caller={null}
							onFocus={() => setFocus("f")}
							onRemove={(slot) => removeAt("f", slot)}
							disabled={engine.phase === "running"}
						/>
					) : null}
				</div>

				<div className="mt-auto grid grid-cols-3 gap-1.5 pt-2">
					<button
						type="button"
						onClick={run}
						className="bg-fg-default text-bg-page font-meta h-11 text-[11px]"
					>
						{engine.phase === "won" ? "Again" : "Run"}
					</button>
					<button
						type="button"
						onClick={step}
						disabled={engine.phase === "running"}
						className="border-border-strong hover:bg-bg-hover font-meta h-11 border text-[11px] disabled:opacity-40"
					>
						Step
					</button>
					<button
						type="button"
						onClick={reset}
						className="border-border-strong hover:bg-bg-hover font-meta h-11 border text-[11px]"
					>
						Reset
					</button>
				</div>

				<p className="font-meta text-fg-muted text-[10px] leading-relaxed">
					Click a row to write into it. Click a filled slot to pull it out. Enter runs. Backspace
					removes.
				</p>
			</aside>
		</div>
	);
}

function Track({
	name,
	slots,
	list,
	focused,
	cursor,
	caller,
	onFocus,
	onRemove,
	disabled,
}: {
	name: string;
	slots: number;
	list: Instr[];
	focused: boolean;
	cursor: number | null;
	caller: number | null;
	onFocus: () => void;
	onRemove: (index: number) => void;
	disabled: boolean;
}) {
	const blanks = Math.max(0, slots - list.length);
	return (
		<div className={`border p-2 ${focused ? "border-border-strong" : "border-border-subtle"}`}>
			<button
				type="button"
				onClick={onFocus}
				className="font-meta flex w-full items-baseline justify-between text-left text-[11px]"
			>
				<span>{name}</span>
				<span className="text-fg-muted">
					{list.length}/{slots}
				</span>
			</button>
			<div className="mt-2 flex flex-wrap gap-1">
				{list.map((instr, i) => {
					const hot = cursor === i;
					const called = caller === i && !hot;
					return (
						<button
							key={`${instr}-${i}`}
							type="button"
							disabled={disabled}
							onClick={() => {
								onFocus();
								onRemove(i);
							}}
							className={`font-meta h-9 min-w-9 border px-1.5 text-[10px] ${
								hot
									? "border-steel-900 bg-steel-900 text-fg-on-media"
									: called
										? "border-border-strong bg-steel-200 text-fg-default"
										: "border-border-strong bg-bg-surface text-fg-default"
							}`}
						>
							{COMMANDS.find((command) => command.id === instr)?.label}
						</button>
					);
				})}
				{Array.from({ length: blanks }, (_, i) => (
					<button
						key={`blank-${i}`}
						type="button"
						aria-label={`Empty ${name} slot`}
						onClick={onFocus}
						className="border-border-subtle h-9 min-w-9 border border-dashed"
					/>
				))}
			</div>
		</div>
	);
}

function Board({
	level,
	world,
	phase,
	lossKey,
}: {
	level: Level;
	world: World;
	phase: Phase;
	lossKey: string;
}) {
	const { w, h } = world;
	const frame =
		phase === "won" ? COLOR.teal : phase === "lost" ? COLOR.rust : "var(--color-steel-900)";

	return (
		<div
			key={level.name}
			className="relative shadow-[5px_5px_0_#152731]"
			style={{
				width: `min(100cqi, calc(100cqb * ${w} / ${h}))`,
				aspectRatio: `${w} / ${h}`,
				border: `2px solid ${frame}`,
				background: "var(--color-steel-200)",
			}}
		>
			<div
				className="grid h-full w-full"
				style={{ gridTemplateColumns: `repeat(${w}, 1fr)`, gridTemplateRows: `repeat(${h}, 1fr)` }}
				role="img"
				aria-label={`Floor robot facing ${dirName(world.dir)}. ${level.name}.`}
			>
				{Array.from({ length: h }, (_, y) =>
					Array.from({ length: w }, (_, x) => {
						const wall = world.walls.has(`${x},${y}`);
						const pad = world.pads.find((item) => item.x === x && item.y === y);
						const home = world.home.x === x && world.home.y === y;
						const filled =
							pad !== undefined &&
							world.parcels.some(
								(parcel) =>
									parcel.id !== world.carried &&
									parcel.x === x &&
									parcel.y === y &&
									parcel.color === pad.color,
							);
						return (
							<div
								key={`${x}-${y}`}
								className={`relative ${wall ? "bg-steel-900" : "bg-bg-surface"}`}
								style={wall ? undefined : { boxShadow: "inset 0 0 0 1px #d8dde0" }}
							>
								{pad ? (
									<div
										className="absolute"
										style={{
											inset: "18%",
											border: `2px ${filled ? "solid" : "dashed"} ${COLOR[pad.color]}`,
										}}
									/>
								) : null}
								{home && !wall ? (
									<svg
										viewBox="0 0 20 20"
										className="text-steel-300 pointer-events-none absolute inset-[28%]"
										style={{ transform: `rotate(${world.home.dir * 90}deg)` }}
										aria-hidden="true"
									>
										<polygon points="10,2 16,15 10,12 4,15" fill="currentColor" />
									</svg>
								) : null}
							</div>
						);
					}),
				)}
			</div>

			{world.parcels
				.filter((parcel) => parcel.id !== world.carried)
				.map((parcel) => {
					const seated = world.pads.some(
						(pad) => pad.x === parcel.x && pad.y === parcel.y && pad.color === parcel.color,
					);
					return (
						<div
							key={parcel.id}
							className={`errand-mover pointer-events-none absolute top-0 left-0 flex justify-center ${
								seated ? "z-30 items-end pb-[8%]" : "z-10 items-center"
							}`}
							style={{
								width: `${100 / w}%`,
								height: `${100 / h}%`,
								transform: `translate(${parcel.x * 100}%, ${parcel.y * 100}%)`,
							}}
						>
							<Crate color={parcel.color} />
						</div>
					);
				})}

			<div
				className="errand-mover pointer-events-none absolute top-0 left-0 z-20"
				style={{
					width: `${100 / w}%`,
					height: `${100 / h}%`,
					transform: `translate(${world.x * 100}%, ${world.y * 100}%) rotate(${world.dir * 90}deg)`,
				}}
			>
				<div
					key={lossKey}
					className={`flex h-full w-full items-center justify-center ${lossKey ? "errand-shake" : ""}`}
				>
					<Robot cargo={cargoColor(world)} />
				</div>
			</div>
		</div>
	);
}

function Crate({ color }: { color: ColorName }) {
	return (
		<div
			className="relative h-[52%] w-[52%] shadow-[2px_2px_0_#101a1b]"
			style={{ background: COLOR[color] }}
		>
			<div className="absolute inset-x-0 top-1/2 h-px bg-black/30" />
			<div className="absolute inset-y-0 left-1/2 w-px bg-black/30" />
		</div>
	);
}

function Robot({ cargo }: { cargo: string | null }) {
	return (
		<svg viewBox="0 0 64 64" className="h-[78%] w-[78%]" aria-hidden="true">
			<polygon points="32,3 48,20 16,20" fill="#60828e" />
			<rect x="13" y="20" width="38" height="32" rx="4" fill="#152731" />
			<rect x="7" y="26" width="7" height="22" rx="2" fill="#8fb0b9" />
			<rect x="50" y="26" width="7" height="22" rx="2" fill="#8fb0b9" />
			<rect x="24" y="27" width="16" height="4" rx="1" fill="#d5e0e6" />
			{cargo ? (
				<rect x="21" y="34" width="22" height="13" rx="2" fill={cargo} />
			) : (
				<rect x="22" y="36" width="20" height="8" rx="1" fill="#344a58" />
			)}
		</svg>
	);
}
