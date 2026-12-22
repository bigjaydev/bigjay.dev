export type ElementId = "fire" | "earth" | "ice" | "lightning" | "poison";

export type ComboId =
	| "inferno"
	| "quake"
	| "blizzard"
	| "storm"
	| "miasma"
	| "steam"
	| "magma"
	| "plasma"
	| "combustion"
	| "glacier"
	| "shatter"
	| "mire"
	| "shock"
	| "cryotoxin"
	| "neuroshock";

export const ELEMENTS: {
	id: ElementId;
	name: string;
	color: string;
	glow: string;
	trait: string;
}[] = [
	{
		id: "fire",
		name: "Fire",
		color: "#ff6a2a",
		glow: "#ffb070",
		trait: "Burns, melts ice, ignites poison",
	},
	{
		id: "earth",
		name: "Earth",
		color: "#c4a574",
		glow: "#ead7b0",
		trait: "Heavy knockback, breaks stone",
	},
	{
		id: "ice",
		name: "Ice",
		color: "#6ec8ff",
		glow: "#c8f0ff",
		trait: "Slows, freezes, snuffs flame",
	},
	{
		id: "lightning",
		name: "Lightning",
		color: "#c9a6ff",
		glow: "#efe4ff",
		trait: "Instant hit, chains through ice and poison",
	},
	{
		id: "poison",
		name: "Poison",
		color: "#7dce4a",
		glow: "#c8f59a",
		trait: "Lingering clouds and damage over time",
	},
];

export const ELEMENT_INDEX: Record<ElementId, number> = {
	fire: 0,
	earth: 1,
	ice: 2,
	lightning: 3,
	poison: 4,
};

const COMBOS: Record<string, { id: ComboId; name: string; hint: string }> = {
	"fire+fire": { id: "inferno", name: "Inferno", hint: "Heavy fireball that melts cover" },
	"earth+earth": { id: "quake", name: "Quake", hint: "Ground slam that breaks blocks" },
	"ice+ice": { id: "blizzard", name: "Blizzard", hint: "Freezing cone" },
	"lightning+lightning": { id: "storm", name: "Storm", hint: "Chain lightning" },
	"poison+poison": { id: "miasma", name: "Miasma", hint: "Wide toxic cloud" },
	"fire+ice": { id: "steam", name: "Steam", hint: "Scalding burst and knockback" },
	"earth+fire": { id: "magma", name: "Magma", hint: "Lava glob and burning pool" },
	"fire+lightning": { id: "plasma", name: "Plasma", hint: "Piercing beam" },
	"fire+poison": { id: "combustion", name: "Combustion", hint: "Ignites toxin into a blast" },
	"earth+ice": { id: "glacier", name: "Glacier", hint: "Raises an ice wall" },
	"earth+lightning": { id: "shatter", name: "Shatter", hint: "Explodes nearby blocks" },
	"earth+poison": { id: "mire", name: "Mire", hint: "Toxic mud that slows" },
	"ice+lightning": { id: "shock", name: "Shock", hint: "Stun burst, worse if frozen" },
	"ice+poison": { id: "cryotoxin", name: "Cryotoxin", hint: "Freezing poison cloud" },
	"lightning+poison": { id: "neuroshock", name: "Neuroshock", hint: "Toxin conducts the bolt" },
};

function pairKey(a: ElementId, b: ElementId) {
	return a < b ? `${a}+${b}` : `${b}+${a}`;
}

export function comboOf(a: ElementId, b: ElementId) {
	return COMBOS[pairKey(a, b)];
}

export function elementById(id: ElementId) {
	return ELEMENTS[ELEMENT_INDEX[id]];
}

export function cycleElement(id: ElementId, dir: number): ElementId {
	const i = ELEMENT_INDEX[id];
	return ELEMENTS[(i + dir + ELEMENTS.length) % ELEMENTS.length].id;
}

export const LEFT_KEYS: Record<string, ElementId> = {
	Digit1: "fire",
	Digit2: "earth",
	Digit3: "ice",
	Digit4: "lightning",
	Digit5: "poison",
};

export const RIGHT_KEYS: Record<string, ElementId> = {
	Digit6: "fire",
	Digit7: "earth",
	Digit8: "ice",
	Digit9: "lightning",
	Digit0: "poison",
};
