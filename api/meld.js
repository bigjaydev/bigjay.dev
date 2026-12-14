var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// generated/prisma/enums.ts
var enums_exports = {};
var init_enums = __esm({
  "generated/prisma/enums.ts"() {
    "use strict";
  }
});

// generated/prisma/internal/class.ts
import * as runtime from "@prisma/client/runtime/client";
async function decodeBase64AsWasm(wasmBase64) {
  const { Buffer: Buffer2 } = await import("node:buffer");
  const wasmArray = Buffer2.from(wasmBase64, "base64");
  return new WebAssembly.Module(wasmArray);
}
function getPrismaClientClass(dirname2) {
  config.dirname = dirname2;
  return runtime.getPrismaClient(config);
}
var config;
var init_class = __esm({
  "generated/prisma/internal/class.ts"() {
    "use strict";
    config = {
      "generator": {
        "name": "client",
        "provider": {
          "fromEnvVar": null,
          "value": "prisma-client"
        },
        "output": {
          "value": "D:\\dev\\current-projects\\bigjay.dev\\generated\\prisma",
          "fromEnvVar": null
        },
        "config": {
          "engineType": "client"
        },
        "binaryTargets": [
          {
            "fromEnvVar": null,
            "value": "windows",
            "native": true
          }
        ],
        "previewFeatures": [],
        "sourceFilePath": "D:\\dev\\current-projects\\bigjay.dev\\prisma\\schema.prisma",
        "isCustomOutput": true
      },
      "relativePath": "../../prisma",
      "clientVersion": "6.19.3",
      "engineVersion": "c2990dca591cba766e3b7ef5d9e8a84796e47ab7",
      "datasourceNames": [
        "db"
      ],
      "activeProvider": "postgresql",
      "postinstall": false,
      "inlineDatasources": {
        "db": {
          "url": {
            "fromEnvVar": "DATABASE_URL",
            "value": null
          }
        }
      },
      "inlineSchema": 'generator client {\n  provider   = "prisma-client"\n  output     = "../generated/prisma"\n  engineType = "client"\n}\n\ndatasource db {\n  provider = "postgresql"\n  url      = env("DATABASE_URL")\n}\n\nmodel Element {\n  id           String        @id @default(cuid())\n  name         String        @unique\n  emoji        String\n  starter      Boolean       @default(false)\n  createdAt    DateTime      @default(now())\n  combinations Combination[]\n}\n\nmodel Combination {\n  id        String   @id @default(cuid())\n  leftName  String\n  rightName String\n  resultId  String\n  result    Element  @relation(fields: [resultId], references: [id])\n  createdAt DateTime @default(now())\n\n  @@unique([leftName, rightName])\n}\n',
      "inlineSchemaHash": "9bc9226c6f29eae089b1a1854f9439b587cd61d26856f625c9af285cece93e03",
      "copyEngine": true,
      "runtimeDataModel": {
        "models": {},
        "enums": {},
        "types": {}
      },
      "dirname": ""
    };
    config.runtimeDataModel = JSON.parse('{"models":{"Element":{"fields":[{"name":"id","kind":"scalar","type":"String"},{"name":"name","kind":"scalar","type":"String"},{"name":"emoji","kind":"scalar","type":"String"},{"name":"starter","kind":"scalar","type":"Boolean"},{"name":"createdAt","kind":"scalar","type":"DateTime"},{"name":"combinations","kind":"object","type":"Combination","relationName":"CombinationToElement"}],"dbName":null},"Combination":{"fields":[{"name":"id","kind":"scalar","type":"String"},{"name":"leftName","kind":"scalar","type":"String"},{"name":"rightName","kind":"scalar","type":"String"},{"name":"resultId","kind":"scalar","type":"String"},{"name":"result","kind":"object","type":"Element","relationName":"CombinationToElement"},{"name":"createdAt","kind":"scalar","type":"DateTime"}],"dbName":null}},"enums":{},"types":{}}');
    config.engineWasm = void 0;
    config.compilerWasm = {
      getRuntime: async () => await import("@prisma/client/runtime/query_compiler_bg.postgresql.mjs"),
      getQueryCompilerWasmModule: async () => {
        const { wasm } = await import("@prisma/client/runtime/query_compiler_bg.postgresql.wasm-base64.mjs");
        return await decodeBase64AsWasm(wasm);
      }
    };
  }
});

// generated/prisma/internal/prismaNamespace.ts
var prismaNamespace_exports = {};
__export(prismaNamespace_exports, {
  AnyNull: () => AnyNull,
  CombinationScalarFieldEnum: () => CombinationScalarFieldEnum,
  DbNull: () => DbNull,
  Decimal: () => Decimal2,
  ElementScalarFieldEnum: () => ElementScalarFieldEnum,
  JsonNull: () => JsonNull,
  ModelName: () => ModelName,
  NullTypes: () => NullTypes,
  PrismaClientInitializationError: () => PrismaClientInitializationError2,
  PrismaClientKnownRequestError: () => PrismaClientKnownRequestError2,
  PrismaClientRustPanicError: () => PrismaClientRustPanicError2,
  PrismaClientUnknownRequestError: () => PrismaClientUnknownRequestError2,
  PrismaClientValidationError: () => PrismaClientValidationError2,
  QueryMode: () => QueryMode,
  SortOrder: () => SortOrder,
  Sql: () => Sql2,
  TransactionIsolationLevel: () => TransactionIsolationLevel,
  defineExtension: () => defineExtension,
  empty: () => empty2,
  getExtensionContext: () => getExtensionContext,
  join: () => join2,
  prismaVersion: () => prismaVersion,
  raw: () => raw2,
  sql: () => sql
});
import * as runtime2 from "@prisma/client/runtime/client";
var PrismaClientKnownRequestError2, PrismaClientUnknownRequestError2, PrismaClientRustPanicError2, PrismaClientInitializationError2, PrismaClientValidationError2, sql, empty2, join2, raw2, Sql2, Decimal2, getExtensionContext, prismaVersion, NullTypes, DbNull, JsonNull, AnyNull, ModelName, TransactionIsolationLevel, ElementScalarFieldEnum, CombinationScalarFieldEnum, SortOrder, QueryMode, defineExtension;
var init_prismaNamespace = __esm({
  "generated/prisma/internal/prismaNamespace.ts"() {
    "use strict";
    init_class();
    PrismaClientKnownRequestError2 = runtime2.PrismaClientKnownRequestError;
    PrismaClientUnknownRequestError2 = runtime2.PrismaClientUnknownRequestError;
    PrismaClientRustPanicError2 = runtime2.PrismaClientRustPanicError;
    PrismaClientInitializationError2 = runtime2.PrismaClientInitializationError;
    PrismaClientValidationError2 = runtime2.PrismaClientValidationError;
    sql = runtime2.sqltag;
    empty2 = runtime2.empty;
    join2 = runtime2.join;
    raw2 = runtime2.raw;
    Sql2 = runtime2.Sql;
    Decimal2 = runtime2.Decimal;
    getExtensionContext = runtime2.Extensions.getExtensionContext;
    prismaVersion = {
      client: "6.19.3",
      engine: "c2990dca591cba766e3b7ef5d9e8a84796e47ab7"
    };
    NullTypes = {
      DbNull: runtime2.objectEnumValues.classes.DbNull,
      JsonNull: runtime2.objectEnumValues.classes.JsonNull,
      AnyNull: runtime2.objectEnumValues.classes.AnyNull
    };
    DbNull = runtime2.objectEnumValues.instances.DbNull;
    JsonNull = runtime2.objectEnumValues.instances.JsonNull;
    AnyNull = runtime2.objectEnumValues.instances.AnyNull;
    ModelName = {
      Element: "Element",
      Combination: "Combination"
    };
    TransactionIsolationLevel = runtime2.makeStrictEnum({
      ReadUncommitted: "ReadUncommitted",
      ReadCommitted: "ReadCommitted",
      RepeatableRead: "RepeatableRead",
      Serializable: "Serializable"
    });
    ElementScalarFieldEnum = {
      id: "id",
      name: "name",
      emoji: "emoji",
      starter: "starter",
      createdAt: "createdAt"
    };
    CombinationScalarFieldEnum = {
      id: "id",
      leftName: "leftName",
      rightName: "rightName",
      resultId: "resultId",
      createdAt: "createdAt"
    };
    SortOrder = {
      asc: "asc",
      desc: "desc"
    };
    QueryMode = {
      default: "default",
      insensitive: "insensitive"
    };
    defineExtension = runtime2.Extensions.defineExtension;
  }
});

// generated/prisma/client.ts
var client_exports = {};
__export(client_exports, {
  $Enums: () => enums_exports,
  Prisma: () => prismaNamespace_exports,
  PrismaClient: () => PrismaClient
});
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import "@prisma/client/runtime/client";
var PrismaClient;
var init_client = __esm({
  "generated/prisma/client.ts"() {
    "use strict";
    init_enums();
    init_class();
    init_prismaNamespace();
    init_enums();
    init_enums();
    globalThis["__dirname"] = path.dirname(fileURLToPath(import.meta.url));
    PrismaClient = getPrismaClientClass(__dirname);
  }
});

// src/sketches/2026-12-13/store.ts
import { readFileSync } from "node:fs";
import path2 from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";

// src/sketches/2026-12-13/starters.ts
var STARTERS = [
  { name: "Water", emoji: "\u{1F4A7}" },
  { name: "Fire", emoji: "\u{1F525}" },
  { name: "Earth", emoji: "\u{1F30D}" },
  { name: "Air", emoji: "\u{1F4A8}" },
  { name: "Spark", emoji: "\u2728" }
];

// src/sketches/2026-12-13/store.ts
var MODEL = "@cf/meta/llama-3.1-8b-instruct";
var globalForPrisma = globalThis;
var MeldError = class extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
  status;
};
function loadEnvFile() {
  try {
    const text = readFileSync(path2.join(process.cwd(), ".env"), "utf8");
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if (value.startsWith('"') && value.endsWith('"') || value.startsWith("'") && value.endsWith("'")) {
        value = value.slice(1, -1);
      }
      const current = process.env[key];
      const missing = current === void 0 || current === "";
      const sqliteOverride = key === "DATABASE_URL" && current?.startsWith("file:");
      if (missing || sqliteOverride) process.env[key] = value;
    }
  } catch {
  }
}
async function db() {
  if (!globalForPrisma.__meldPg) {
    loadEnvFile();
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString || connectionString.startsWith("file:")) {
      throw new MeldError("Set DATABASE_URL to the Postgres connection string.", 503);
    }
    const { PrismaClient: PrismaClient2 } = await Promise.resolve().then(() => (init_client(), client_exports));
    const adapter = new PrismaPg({ connectionString, max: 1 });
    globalForPrisma.__meldPg = new PrismaClient2({ adapter });
  }
  return globalForPrisma.__meldPg;
}
function toPublic(element) {
  return { name: element.name, emoji: element.emoji, starter: element.starter };
}
async function listElements() {
  const client = await db();
  for (const starter of STARTERS) {
    await client.element.upsert({
      where: { name: starter.name },
      update: { emoji: starter.emoji, starter: true },
      create: { name: starter.name, emoji: starter.emoji, starter: true }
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
      503
    );
  }
  return { accountId, token };
}
var EMOJI = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/u;
var DULL = /* @__PURE__ */ new Set([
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
  "unknown"
]);
function oneEmoji(value) {
  return value.match(EMOJI)?.[0] ?? null;
}
function oneName(value, parents) {
  const cleaned = value.replace(/[_*#]/g, " ").replace(/[^\p{L}\p{N}\s'-]/gu, "").trim().split(/\s+/).filter(Boolean).slice(0, 3).join(" ");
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
function parseMaybeJson(value) {
  const trimmed = value.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (!match) throw new MeldError("The model did not return JSON.", 502);
    return JSON.parse(match[0]);
  }
}
function readInvented(payload) {
  if (!payload || typeof payload !== "object") {
    throw new MeldError("Workers AI returned an empty response.", 502);
  }
  const root = payload;
  if (root.success === false) {
    const errors = root.errors;
    throw new MeldError(errors?.[0]?.message || "Workers AI refused the fuse.", 502);
  }
  const result = root.result ?? root;
  let raw3 = result.response ?? result;
  if (typeof raw3 === "string") raw3 = parseMaybeJson(raw3);
  if (!raw3 || typeof raw3 !== "object") {
    throw new MeldError("The model did not return an object.", 502);
  }
  const obj = raw3;
  return {
    emoji: typeof obj.emoji === "string" ? obj.emoji : "",
    name: typeof obj.name === "string" ? obj.name : ""
  };
}
async function askModel(a, b, attempt) {
  const { accountId, token } = cloudflareAuth();
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${MODEL}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        messages: [
          {
            role: "system",
            content: "You are the combination table of a crafting game. Two ingredients fuse into one new object. The name is one or two words in Title Case, a concrete noun. The emoji is a single emoji that depicts the result. The result must not be either ingredient. Choose the physical or mythical thing those two would actually make."
          },
          {
            role: "user",
            content: attempt === 0 ? `Fuse ${a.emoji} ${a.name} with ${b.emoji} ${b.name}.` : `Fuse ${a.emoji} ${a.name} with ${b.emoji} ${b.name}. Answer with a different object than ${a.name} or ${b.name}.`
          }
        ],
        temperature: attempt === 0 ? 0.7 : 0.95,
        max_tokens: 120,
        response_format: {
          type: "json_schema",
          json_schema: {
            type: "object",
            properties: {
              emoji: { type: "string" },
              name: { type: "string" }
            },
            required: ["emoji", "name"]
          }
        }
      }),
      signal: AbortSignal.timeout(25e3)
    }
  );
  const payload = await response.json().catch(() => null);
  if (!response.ok && payload && typeof payload === "object" && "errors" in payload) {
    return readInvented(payload);
  }
  if (!response.ok) {
    throw new MeldError(`Workers AI failed (${response.status}).`, 502);
  }
  return readInvented(payload);
}
async function invent(a, b) {
  loadEnvFile();
  let last = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw3 = await askModel(a, b, attempt);
    const emoji = oneEmoji(raw3.emoji);
    const name = oneName(raw3.name, [a.name, b.name]);
    if (emoji && name) return { emoji, name };
    last = raw3.name || raw3.emoji || "empty";
  }
  throw new MeldError(`The model did not return a usable element (${last}).`, 502);
}
function isUnique(error) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}
async function combine(aName, bName) {
  const elements = await listElements();
  const a = elements.find((element) => element.name === aName);
  const b = elements.find((element) => element.name === bName);
  if (!a || !b) throw new MeldError("Both elements have to already exist.", 400);
  if (a.name === b.name) throw new MeldError("Pick two different elements.", 400);
  const [leftName, rightName] = [a.name, b.name].sort((left, right) => left.localeCompare(right));
  const client = await db();
  const existing = await client.combination.findUnique({
    where: { leftName_rightName: { leftName, rightName } },
    include: { result: true }
  });
  if (existing) return { element: toPublic(existing.result), cached: true, discovered: false };
  const invented = await invent(a, b);
  const prior = await client.element.findUnique({ where: { name: invented.name } });
  try {
    const element = await client.$transaction(async (tx) => {
      const result = await tx.element.upsert({
        where: { name: invented.name },
        update: {},
        create: { name: invented.name, emoji: invented.emoji, starter: false }
      });
      await tx.combination.create({
        data: { leftName, rightName, resultId: result.id }
      });
      return result;
    });
    return { element: toPublic(element), cached: false, discovered: prior === null };
  } catch (error) {
    if (!isUnique(error)) throw error;
    const again = await client.combination.findUnique({
      where: { leftName_rightName: { leftName, rightName } },
      include: { result: true }
    });
    if (!again) throw error;
    return { element: toPublic(again.result), cached: true, discovered: false };
  }
}
function readName(value) {
  if (typeof value !== "string") return null;
  const name = value.trim();
  if (!name || name.length > 40) return null;
  return name;
}
async function handleMeld(method, rawBody) {
  try {
    if (method === "OPTIONS") return { status: 204, body: null };
    if (method === "GET") {
      return { status: 200, body: { elements: await listElements() } };
    }
    if (method !== "POST") return { status: 405, body: { error: "Use GET or POST." } };
    let parsed;
    try {
      parsed = JSON.parse(rawBody || "");
    } catch {
      return { status: 400, body: { error: "Expected a JSON body." } };
    }
    const record = parsed;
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

// src/sketches/2026-12-13/function-entry.ts
var config2 = {
  runtime: "nodejs",
  maxDuration: 60
};
async function respond(request) {
  try {
    const raw3 = request.method === "POST" ? await request.text() : null;
    const result = await handleMeld(request.method, raw3);
    const body = result.body == null ? null : JSON.stringify(result.body);
    return new Response(body, {
      status: result.status,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store"
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Fuse failed.";
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store"
      }
    });
  }
}
async function handler(request) {
  return respond(request);
}
var function_entry_default = {
  fetch: handler
};
function GET(request) {
  return respond(request);
}
function POST(request) {
  return respond(request);
}
export {
  GET,
  POST,
  config2 as config,
  function_entry_default as default
};
