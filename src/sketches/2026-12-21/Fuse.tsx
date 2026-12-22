import { useEffect, useRef, useState } from "react";
import { FuseGame, type HudState } from "./game";
import { ELEMENTS, comboOf, elementById, type ElementId } from "./elements";
import "./fuse.css";

const START: HudState = {
	hp: 120,
	maxHp: 120,
	left: "fire",
	right: "ice",
	combo: "Steam",
	comboHint: "Scalding burst and knockback",
	blocks: 18,
	wave: 1,
	alive: 2,
	score: 0,
	mode: "title",
	locked: false,
	mineHint: false,
	flash: null,
};

function Loadout({
	left,
	right,
	onLeft,
	onRight,
}: {
	left: ElementId;
	right: ElementId;
	onLeft: (id: ElementId) => void;
	onRight: (id: ElementId) => void;
}) {
	const combo = comboOf(left, right);
	return (
		<div className="fuse-loadout">
			<div>
				<p>Left gauntlet · 1–5</p>
				<div className="fuse-picks">
					{ELEMENTS.map((el) => (
						<button
							key={`L-${el.id}`}
							type="button"
							className={left === el.id ? "is-on" : ""}
							style={{ ["--glove" as string]: el.color }}
							onClick={() => onLeft(el.id)}
						>
							<strong>{el.name}</strong>
							<span>{el.trait}</span>
						</button>
					))}
				</div>
			</div>
			<div className="fuse-loadout-combo">
				<span>Fusion</span>
				<strong>{combo.name}</strong>
				<em>{combo.hint}</em>
			</div>
			<div>
				<p>Right gauntlet · 6–0</p>
				<div className="fuse-picks">
					{ELEMENTS.map((el) => (
						<button
							key={`R-${el.id}`}
							type="button"
							className={right === el.id ? "is-on" : ""}
							style={{ ["--glove" as string]: el.color }}
							onClick={() => onRight(el.id)}
						>
							<strong>{el.name}</strong>
							<span>{el.trait}</span>
						</button>
					))}
				</div>
			</div>
		</div>
	);
}

function Glove({ side, id, keys }: { side: "Left" | "Right"; id: ElementId; keys: string }) {
	const el = elementById(id);
	return (
		<div className="fuse-glove" style={{ ["--glove" as string]: el.color }}>
			<span className="fuse-glove-side">{side} glove</span>
			<strong>{el.name}</strong>
			<span className="fuse-glove-keys">{keys}</span>
		</div>
	);
}

export default function Fuse() {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const gameRef = useRef<FuseGame | null>(null);
	const [hud, setHud] = useState<HudState>(START);
	const [fault, setFault] = useState<string | null>(null);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		try {
			const game = new FuseGame(canvas, setHud);
			gameRef.current = game;
			return () => {
				game.dispose();
				gameRef.current = null;
			};
		} catch {
			setFault("This sketch needs WebGL.");
		}
	}, []);

	const picking =
		hud.mode === "title" || hud.mode === "pause" || hud.mode === "dead" || hud.mode === "clear";
	const pickTitle =
		hud.mode === "pause"
			? "Paused"
			: hud.mode === "dead"
				? "Down"
				: hud.mode === "clear"
					? "Wave clear"
					: "Fuse";
	const pickBody =
		hud.mode === "pause"
			? "Swap gauntlets, then resume. Esc also returns to the fight."
			: hud.mode === "dead"
				? `Wave ${hud.wave} · score ${hud.score}. Choose gauntlets for the next round.`
				: hud.mode === "clear"
					? `Score ${hud.score}. Choose gauntlets, then face the next pack.`
					: "Choose a gauntlet for each hand. Cast alone, or fuse both for a reaction.";
	const pickAction =
		hud.mode === "pause"
			? "Resume"
			: hud.mode === "dead"
				? "Try again"
				: hud.mode === "clear"
					? "Next wave"
					: "Enter the arena";

	return (
		<div className="fuse">
			<canvas ref={canvasRef} className="fuse-canvas" />
			{fault ? <div className="fuse-fault">{fault}</div> : null}
			{hud.flash ? <div className="fuse-flash" style={{ background: hud.flash }} /> : null}

			<div className="fuse-cross" aria-hidden="true" />

			<div className="fuse-top">
				<div>
					<span>Wave {hud.wave}</span>
					<span>{hud.alive} standing</span>
				</div>
				<div className="fuse-hp">
					<div className="fuse-hp-fill" style={{ width: `${(hud.hp / hud.maxHp) * 100}%` }} />
					<span>
						{Math.ceil(hud.hp)} / {hud.maxHp}
					</span>
				</div>
				<div>
					<span>Score {hud.score}</span>
					<span>{hud.blocks} blocks</span>
				</div>
			</div>

			<div className="fuse-bottom">
				<Glove side="Left" id={hud.left} keys="LMB · 1–5 · Q" />
				<div className="fuse-combo">
					<span>Combo</span>
					<strong>{hud.combo}</strong>
					<em>{hud.comboHint}</em>
					<span className="fuse-combo-keys">Both buttons · MMB</span>
				</div>
				<Glove side="Right" id={hud.right} keys="RMB · 6–0 · E" />
			</div>

			<p className="fuse-help">
				WASD move · mouse look · Space jump · F place · G mine · Esc pause
				{hud.mineHint ? " · looking at a block" : ""}
				{hud.mode === "play" && !hud.locked ? " · click to recapture mouse" : ""}
			</p>

			{picking ? (
				<div className="fuse-overlay">
					<span className="fuse-overlay-kicker">Minecraft × Spellbreak</span>
					<strong>{pickTitle}</strong>
					<p>{pickBody}</p>
					<Loadout
						left={hud.left}
						right={hud.right}
						onLeft={(id) => gameRef.current?.setLeft(id)}
						onRight={(id) => gameRef.current?.setRight(id)}
					/>
					<button
						type="button"
						className="fuse-overlay-action"
						onClick={() =>
							hud.mode === "pause" ? gameRef.current?.resume() : gameRef.current?.begin()
						}
					>
						{pickAction}
					</button>
				</div>
			) : null}
		</div>
	);
}
