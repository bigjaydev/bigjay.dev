import type { CSSProperties } from "react";
import type { SurveyMark } from "./mesh";

type Props = {
	progress: number;
	marks: SurveyMark[];
	elev: number;
	seed: number;
	onReseed: () => void;
};

const panel: CSSProperties = {
	background: "rgba(12, 12, 14, 0.72)",
	border: "1px solid rgba(220, 40, 40, 0.45)",
	backdropFilter: "blur(8px)",
	color: "#e8e8ec",
	fontFamily: '"IBM Plex Mono", "SF Mono", ui-monospace, monospace',
	fontSize: 11,
	letterSpacing: "0.04em",
};

export default function Hud({ progress, marks, elev, seed, onReseed }: Props) {
	const pct = Math.round(progress * 100);
	const active = marks[Math.min(marks.length - 1, Math.floor(progress * marks.length))] ?? null;

	return (
		<div
			style={{
				position: "absolute",
				inset: 0,
				pointerEvents: "none",
				zIndex: 2,
				padding: 14,
				boxSizing: "border-box",
			}}
		>
			{/* Outer tactical frame */}
			<div
				style={{
					position: "absolute",
					inset: 10,
					border: "1px solid rgba(220, 36, 36, 0.75)",
					boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.04)",
					pointerEvents: "none",
				}}
			/>
			{/* Corner ticks */}
			{[
				{ t: 10, l: 10 },
				{ t: 10, r: 10 },
				{ b: 10, l: 10 },
				{ b: 10, r: 10 },
			].map((pos, i) => (
				<div
					key={i}
					style={{
						position: "absolute",
						width: 18,
						height: 18,
						borderColor: "#e11d1d",
						borderStyle: "solid",
						borderWidth: 0,
						...(pos.t != null ? { top: pos.t, borderTopWidth: 2 } : { bottom: pos.b, borderBottomWidth: 2 }),
						...(pos.l != null ? { left: pos.l, borderLeftWidth: 2 } : { right: pos.r, borderRightWidth: 2 }),
					}}
				/>
			))}

			{/* Top left readout */}
			<div style={{ ...panel, position: "absolute", top: 22, left: 22, padding: "10px 12px", minWidth: 140 }}>
				<div style={{ color: "#e11d1d", marginBottom: 6, fontSize: 10 }}>SURVEY / RIDGE</div>
				<div>SEED {seed}</div>
				<div style={{ marginTop: 4 }}>ELEV {elev.toFixed(1)} m</div>
				<div style={{ marginTop: 4, opacity: 0.7 }}>NODE {active?.label ?? "—"}</div>
			</div>

			{/* Top right tabs + panel */}
			<div style={{ position: "absolute", top: 22, right: 22, display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-end" }}>
				<div style={{ display: "flex", gap: 6, pointerEvents: "auto" }}>
					{["MESH", "LORAN", "ALT"].map((t, i) => (
						<span
							key={t}
							style={{
								...panel,
								padding: "5px 10px",
								borderColor: i === 0 ? "#e11d1d" : "rgba(220,40,40,0.35)",
								color: i === 0 ? "#fff" : "#aaa",
								cursor: "default",
							}}
						>
							{t}
						</span>
					))}
					<button
						type="button"
						onClick={onReseed}
						style={{
							...panel,
							padding: "5px 10px",
							cursor: "pointer",
							pointerEvents: "auto",
							background: "rgba(180,20,20,0.55)",
							border: "1px solid #e11d1d",
							color: "#fff",
						}}
					>
						RESEED
					</button>
				</div>
				<div style={{ ...panel, padding: "12px 14px", width: 168 }}>
					<div style={{ color: "#e11d1d", marginBottom: 8 }}>TELEMETRY</div>
					<Bar label="SCROLL" value={progress} />
					<Bar label="RELIEF" value={0.72} />
					<Bar label="CLOUD" value={0.38 + progress * 0.2} />
					<div style={{ marginTop: 10, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, opacity: 0.85 }}>
						<span>MARKS</span>
						<span style={{ textAlign: "right" }}>{marks.length}</span>
						<span>RANGE</span>
						<span style={{ textAlign: "right" }}>12.0 km</span>
					</div>
				</div>
			</div>

			{/* Mid-right list */}
			<div
				style={{
					...panel,
					position: "absolute",
					top: "38%",
					right: 22,
					padding: "10px 12px",
					width: 132,
					transform: "translateY(-50%)",
				}}
			>
				{["PEAK LINE", "SADDLE", "SCREE", "GLOW BASE", "CLOUD DECK"].map((row, i) => (
					<div
						key={row}
						style={{
							display: "flex",
							alignItems: "center",
							gap: 8,
							padding: "5px 0",
							borderBottom: i < 4 ? "1px solid rgba(255,255,255,0.06)" : "none",
							color: i === Math.floor(progress * 5) % 5 ? "#fff" : "#9a9aa2",
						}}
					>
						<span
							style={{
								width: 6,
								height: 6,
								borderRadius: "50%",
								background: i === Math.floor(progress * 5) % 5 ? "#e11d1d" : "rgba(225,29,29,0.35)",
								flexShrink: 0,
							}}
						/>
						{row}
					</div>
				))}
			</div>

			{/* Bottom scrubber */}
			<div
				style={{
					position: "absolute",
					left: 48,
					right: 48,
					bottom: 22,
					height: 28,
					display: "flex",
					alignItems: "center",
					gap: 12,
				}}
			>
				<span style={{ ...panel, padding: "4px 8px", border: "none", background: "transparent", color: "#e11d1d" }}>
					{String(pct).padStart(3, "0")}%
				</span>
				<div style={{ flex: 1, height: 2, background: "rgba(255,255,255,0.15)", position: "relative" }}>
					<div
						style={{
							position: "absolute",
							left: 0,
							top: 0,
							bottom: 0,
							width: `${pct}%`,
							background: "#e11d1d",
						}}
					/>
					{marks.slice(0, 12).map((m, i) => (
						<span
							key={m.id}
							style={{
								position: "absolute",
								left: `${(i / 11) * 100}%`,
								top: -3,
								width: 8,
								height: 8,
								borderRadius: "50%",
								background: "#e11d1d",
								boxShadow: "0 0 0 1px rgba(0,0,0,0.4)",
								transform: "translateX(-50%)",
							}}
						/>
					))}
				</div>
				<span style={{ fontFamily: panel.fontFamily, fontSize: 10, color: "#888", letterSpacing: "0.08em" }}>
					SCROLL TERRAIN
				</span>
			</div>
		</div>
	);
}

function Bar({ label, value }: { label: string; value: number }) {
	const v = Math.max(0, Math.min(1, value));
	return (
		<div style={{ marginBottom: 7 }}>
			<div style={{ display: "flex", justifyContent: "space-between", marginBottom: 3, opacity: 0.8 }}>
				<span>{label}</span>
				<span>{Math.round(v * 100)}</span>
			</div>
			<div style={{ height: 3, background: "rgba(255,255,255,0.1)" }}>
				<div style={{ width: `${v * 100}%`, height: "100%", background: "#e11d1d" }} />
			</div>
		</div>
	);
}
