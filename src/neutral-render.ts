// PLT-84: render a stack-neutral convention record. Legacy records may have a pinned Bun realization; catalog v2
// records use canonical core data and deliberately carry no Bun-specific realization.
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, readdirSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { parseDocument } from "yaml";
import { CONVENTIONS_ROOT } from "./convention-package.ts";
import type { StructureProfile } from "./profile.ts";

export const ROOT = CONVENTIONS_ROOT;
export const NEUTRAL_DIR = join(ROOT, "conventions-neutral");

/** Sidecar fields whose reader is the agent (conventions-sidecar/README.md, "Format"). */
export const AGENT_FIELDS = ["title", "given", "when", "then", "prefer", "avoid", "unless", "why"] as const;

export type NeutralRecord = {
  schema: "pi-atdd/neutral-convention/v0"; rule_id: string; legacyId: string;
  core: Record<string, unknown>;
  profileRequirements: { key: string; meaning: string; bunValue: string }[];
  proposedKeys: unknown[]; bunOnly: unknown[]; classification: unknown[];
  realizations?: { bun: { sidecar: string; sha256: string; part?: string } };
  audit: Record<string, unknown>;
};

const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");

export class NeutralCatalogError extends Error {}
type CatalogV2 = { rules: { dir: string; suffix: string; count: number }; relationships: string; selectors: string; profiles: string; aliases: string; sha256: string };
const safePath = (value: unknown, field: string): string => {
  if (typeof value !== "string" || !value || isAbsolute(value) || value.split(/[\\/]/).includes(".."))
    throw new NeutralCatalogError("invalid catalog v2 path: " + field);
  return value;
};
function parseYamlFile(path: string): Record<string, unknown> {
  const doc = parseDocument(readFileSync(path, "utf8"), { strict: true, uniqueKeys: true });
  if (doc.errors.length) throw new NeutralCatalogError(path + ": " + doc.errors.map(e => e.message).join("; "));
  const value: unknown = doc.toJS({ maxAliasCount: 100 });
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new NeutralCatalogError(path + ": expected YAML object");
  return value as Record<string, unknown>;
}
export function loadCatalogV2(root: string): { catalog: CatalogV2; ruleFiles: string[] } | null {
  const catalogPath = join(root, "catalog.json");
  if (!existsSync(catalogPath)) return null;
  let value: unknown;
  try { value = JSON.parse(readFileSync(catalogPath, "utf8")); }
  catch (error) { throw new NeutralCatalogError("invalid catalog.json: " + String(error)); }
  const raw = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  if (raw.schema !== "atdd-conventions/catalog/v2" || typeof raw.version !== "string" || !raw.version)
    throw new NeutralCatalogError("invalid catalog v2 schema or version");
  const rules = raw.rules && typeof raw.rules === "object" && !Array.isArray(raw.rules) ? raw.rules as Record<string, unknown> : {};
  const catalog: CatalogV2 = { rules: { dir: safePath(rules.dir, "rules.dir"), suffix: safePath(rules.suffix, "rules.suffix"), count: rules.count as number },
    relationships: safePath(raw.relationships, "relationships"), selectors: safePath(raw.selectors, "selectors"),
    profiles: safePath(raw.profiles, "profiles"), aliases: safePath(raw.aliases, "aliases"), sha256: String(raw.sha256 ?? "") };
  if (catalog.rules.suffix !== ".yaml" || !Number.isSafeInteger(catalog.rules.count) || catalog.rules.count < 0 ||
      catalog.relationships !== "relationships.yaml" || !/^[a-f0-9]{64}$/.test(catalog.sha256))
    throw new NeutralCatalogError("invalid catalog v2 rules metadata, relationships path or sha256");
  const base = resolve(root), ruleRoot = resolve(base, catalog.rules.dir), relRoot = relative(base, ruleRoot);
  if (relRoot.startsWith("..") || isAbsolute(relRoot) || !existsSync(ruleRoot) || !lstatSync(ruleRoot).isDirectory())
    throw new NeutralCatalogError("invalid catalog v2 rules directory");
  const ruleFiles: string[] = [];
  const walk = (dir: string) => { for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isSymbolicLink()) throw new NeutralCatalogError("symlink in catalog v2 rules: " + path);
    if (entry.isDirectory()) walk(path);
    else if (entry.isFile() && entry.name.endsWith(catalog.rules.suffix)) ruleFiles.push(path);
  } };
  walk(ruleRoot);
  ruleFiles.sort((a, b) => {
    const left = relative(base, a).replaceAll("\\", "/"), right = relative(base, b).replaceAll("\\", "/");
    return left < right ? -1 : left > right ? 1 : 0;
  });
  if (ruleFiles.length !== catalog.rules.count) throw new NeutralCatalogError("catalog v2 rule count mismatch");
  const relationshipPath = resolve(base, catalog.relationships);
  if (relative(base, relationshipPath).startsWith("..") || !existsSync(relationshipPath)) throw new NeutralCatalogError("invalid catalog v2 relationships path");
  const files = [...ruleFiles, relationshipPath];
  const hash = createHash("sha256");
  for (const path of files) {
    const name = Buffer.from(relative(base, path).replaceAll("\\", "/")), bytes = readFileSync(path);
    const n = Buffer.alloc(8), m = Buffer.alloc(8); n.writeBigUInt64BE(BigInt(name.length)); m.writeBigUInt64BE(BigInt(bytes.length));
    hash.update(n).update(name).update(m).update(bytes);
  }
  if (hash.digest("hex") !== catalog.sha256) throw new NeutralCatalogError("catalog v2 digest mismatch");
  return { catalog, ruleFiles };
}
function normalizeNeutralRecord(doc: Record<string, unknown>, file: string, suffix: string): NeutralRecord {
  const id = typeof doc.rule_id === "string" ? doc.rule_id : "";
  if (!id || id !== file.slice(0, -suffix.length).split(/[\\/]/).at(-1)) throw new NeutralCatalogError(file + ": rule_id does not match filename");
  const content = doc.content && typeof doc.content === "object" && !Array.isArray(doc.content) ? doc.content as Record<string, unknown> : {};
  const core = doc.core && typeof doc.core === "object" && !Array.isArray(doc.core) ? doc.core as Record<string, unknown> : { statement: doc.statement, content };
  return { schema: "pi-atdd/neutral-convention/v0", rule_id: id, legacyId: typeof doc.legacyId === "string" ? doc.legacyId : id, core,
    profileRequirements: Array.isArray(doc.profileRequirements) ? doc.profileRequirements as NeutralRecord["profileRequirements"] : [],
    proposedKeys: Array.isArray(doc.proposedKeys) ? doc.proposedKeys : [], bunOnly: Array.isArray(doc.bunOnly) ? doc.bunOnly : [],
    classification: Array.isArray(doc.classification) ? doc.classification : [], realizations: doc.realizations as NeutralRecord["realizations"],
    audit: doc.audit && typeof doc.audit === "object" ? doc.audit as Record<string, unknown> : {} };
}
export function loadNeutralRecords(root = ROOT): NeutralRecord[] {
  const v2 = loadCatalogV2(root);
  if (v2) return v2.ruleFiles.map(path => normalizeNeutralRecord(parseYamlFile(path), path, v2.catalog.rules.suffix));
  const dir = root === ROOT ? NEUTRAL_DIR : root;
  const out: NeutralRecord[] = [];
  const walk = (d: string) => { for (const f of readdirSync(d).sort()) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (f.endsWith(".json")) out.push(JSON.parse(readFileSync(p, "utf8"))); } };
  walk(dir);
  return out;
}

/** Load the Bun realization and refuse it unless its bytes match the pinned digest. */
export function bunRealization(rec: NeutralRecord, root = ROOT): Record<string, unknown> {
  const realization = rec.realizations?.bun;
  if (!realization) throw new NeutralCatalogError(rec.rule_id + ": no Bun realization exists in catalog v2");
  const bytes = readFileSync(join(root, realization.sidecar));
  if (sha(bytes) !== realization.sha256) throw new Error(rec.rule_id + ": Bun realization differs from its pinned 0.2.0 sidecar");
  const doc = JSON.parse(bytes.toString("utf8"));
  if (!realization.part) return doc;
  const part = doc.parts?.find((p: any) => p.rule_id === realization.part);
  if (!part) throw new Error(rec.rule_id + ": part " + realization.part + " missing from its pinned split");
  return part;
}

/** Deterministic agent-facing text of a sidecar rewrite. */
export function renderSidecar(s: Record<string, unknown>): string {
  const lines: string[] = [];
  for (const f of AGENT_FIELDS) {
    const v = s[f];
    if (v === undefined || v === null || (Array.isArray(v) && v.length === 0)) continue;
    const label = f[0].toUpperCase() + f.slice(1);
    if (Array.isArray(v)) { lines.push(label + ":"); for (const x of v) lines.push("- " + String(x)); }
    else lines.push(label + ": " + String(v));
  }
  return lines.join("\n") + "\n";
}

export type Rendered = { rule_id: string; stack: string; realization: "curated" | "agent-derived (unverified)"; text: string };
export type RenderOptions = { profile?: StructureProfile; bunReference?: boolean; root?: string };
const isBun = (stack: string) => stack === "bun" || stack === "default";
const show = (v: unknown) => Array.isArray(v) ? v.join(", ") : typeof v === "object" && v !== null ? JSON.stringify(v) : String(v);

/** The profile's value for a requirement key; `<map key>#<entry>` reads an entry of a map value. */
function profileValue(p: StructureProfile, key: string): unknown {
  const [base, entry] = key.split("#");
  const v = p.values[base];
  return entry === undefined ? v : (v as Record<string, unknown> | undefined)?.[entry];
}

/**
 * stack=bun: the frozen 0.2.0 realization, verbatim (SN-001). Any other stack: the core (authoritative), the stack's
 * profile values, and the Bun realization as a labelled reference example (SN-004), unless the stack has a curated
 * realization of its own. `bunReference: false` drops the example (arm b of the second-stack experiment).
 */
export function renderForStack(rec: NeutralRecord, stack: string, opts: RenderOptions = {}): Rendered {
  const root = opts.root ?? ROOT;
  if (isBun(stack) && rec.realizations?.bun)
    return { rule_id: rec.rule_id, stack, realization: "curated", text: renderSidecar(bunRealization(rec, root)) };
  const profile = opts.profile;
  if (!profile) throw new Error("rendering for stack " + stack + " needs its structure profile");
  if (profile.stack !== stack) throw new Error("profile " + profile.stack + " is not the profile of stack " + stack);
  const core = rec.core as Record<string, unknown>;
  const coreText = renderSidecar(core).trimEnd() || JSON.stringify(core, null, 2);
  const lines = ["Realization: agent-derived (unverified) — no curated realization exists for stack " + stack + "; derive it from the core and profile, and let the reviewer verify it.",
    "", "Core obligation (authoritative):", coreText];
  const ver = (core.verification as string[] | undefined) ?? [];
  if (ver.length) lines.push("Verification:", ...ver.map(x => "- " + x));
  const have: string[] = [], missing: string[] = [];
  for (const r of rec.profileRequirements) {
    const v = profileValue(profile, r.key);
    (v === undefined ? missing : have).push(v === undefined ? r.key : r.key + ": " + show(v));
  }
  lines.push("", "Profile values for " + stack + ":", ...(have.length ? have.map(x => "- " + x) : ["- (none)"]));
  if (missing.length) lines.push("Keys without a value in the " + stack + " profile (derive from the codebase): " + missing.join(", "));
  if (opts.bunReference !== false && rec.realizations?.bun) {
    lines.push("", "Reference implementation from the canonical convention package — translate to this stack; the core obligation is authoritative:",
      renderSidecar(bunRealization(rec, root)).trimEnd());
    const only = rec.bunOnly as { item: string; text: string; reason: string }[];
    if (only.length) lines.push("", "Bun-only context (not an obligation on this stack):", ...only.map(b => "- " + b.text + " (" + b.reason + ")"));
  }
  return { rule_id: rec.rule_id, stack, realization: "agent-derived (unverified)", text: lines.join("\n") + "\n" };
}
