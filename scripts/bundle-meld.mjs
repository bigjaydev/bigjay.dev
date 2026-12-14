/**
 * Vercel compiles api/meld.ts on its own and does not ship imports from src/.
 * Bundle the handler into api/meld.js so the lambda has no local imports.
 */
import esbuild from "esbuild";

await esbuild.build({
	entryPoints: ["src/sketches/2026-12-13/function-entry.ts"],
	bundle: true,
	platform: "node",
	format: "esm",
	outfile: "api/meld.js",
	external: ["@prisma/adapter-pg", "@prisma/client", "@prisma/client/*", "pg"],
});
