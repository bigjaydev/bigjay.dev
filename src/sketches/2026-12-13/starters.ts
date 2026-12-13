export const STARTERS = [
	{ name: "Water", emoji: "💧" },
	{ name: "Fire", emoji: "🔥" },
	{ name: "Earth", emoji: "🌍" },
	{ name: "Air", emoji: "💨" },
	{ name: "Spark", emoji: "✨" },
] as const;

export type ElementRecord = {
	name: string;
	emoji: string;
	starter: boolean;
};
