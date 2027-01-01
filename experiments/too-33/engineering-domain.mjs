import { loadConfig, loadCatalog, resolveContext } from "../../src/catalog.ts";
import { createT9 } from "@forgeonehundred/frg-t9-semantic-compiler";

const pin = {
  ontologyId: "pi-atdd-engineering",
  ontologyRevision: "TOO-33:engineering-domain/1",
  snapshotDigest: "TOO-33:UNTRUSTED-ENGINEERING-V1",
};

export const perimeter = {
  id: "too-33-engineering-perimeter",
  version: "TOO-33:perimeter/1",
  ontologyPin: pin,
  namespace: "TOO-33:engineering",
  codebookVersion: "TOO-33:engineering/1",
  focusKeys: [
    { key: "1", id: "workers", label: "Workers" },
    { key: "2", id: "sessions", label: "Sessions" },
    { key: "3", id: "repository", label: "Repository" },
  ],
  phaseKeys: [{ key: "1", id: "modify", label: "Modify" }],
  dimensionKeys: [
    { key: "1", id: "reliability", label: "Reliability" },
    { key: "2", id: "continuity", label: "Continuity" },
    { key: "3", id: "traceability", label: "Traceability" },
  ],
  familyKeys: {},
  intentions: [
    { path: "111", intention: { focus: "workers", phase: "modify", outcomeDimension: "reliability" } },
    { path: "212", intention: { focus: "sessions", phase: "modify", outcomeDimension: "continuity" } },
    { path: "313", intention: { focus: "repository", phase: "modify", outcomeDimension: "traceability" } },
  ],
};

export const snapshot = {
  pin,
  nodeKinds: ["seat-lease", "handoff-record", "pull-request"],
  edgeShapes: [],
  canonicalNodes: {},
  oocs: {
    "TOO-33:ooc:seat-lease": { authority: "pi-atdd-engineering", key: "seat lease", aliases: ["worker lease"] },
    "TOO-33:ooc:handoff-record": { authority: "pi-atdd-engineering", key: "handoff record", aliases: ["context handoff record"] },
    "TOO-33:ooc:pull-request": { authority: "pi-atdd-engineering", key: "pull request", aliases: ["PR"] },
  },
  intentionTerms: {
    focus: ["workers", "sessions", "repository"],
    phase: ["modify"],
    outcomeDimension: ["reliability", "continuity", "traceability"],
    family: [],
  },
  codebookNamespace: "TOO-33:engineering",
  codebookVersion: "TOO-33:engineering/1",
  directions: ["increase", "decrease", "maintain"],
  operatorKeyMap: { "1": "increase", "2": "decrease", "3": "maintain" },
  routes: [
    { intention: { focus: "workers", phase: "modify", outcomeDimension: "reliability" }, intentionPath: "111", objectPath: "1", directionKey: "1", oocId: "TOO-33:ooc:seat-lease", direction: "increase" },
    { intention: { focus: "sessions", phase: "modify", outcomeDimension: "continuity" }, intentionPath: "212", objectPath: "2", directionKey: "1", oocId: "TOO-33:ooc:handoff-record", direction: "increase" },
    { intention: { focus: "repository", phase: "modify", outcomeDimension: "traceability" }, intentionPath: "313", objectPath: "3", directionKey: "1", oocId: "TOO-33:ooc:pull-request", direction: "increase" },
  ],
};

const controls = [
  {
    id: "seat-lease",
    oocId: "TOO-33:ooc:seat-lease",
    intention: perimeter.intentions[0].intention,
    task: "implement acceptance for seat lease changes",
    path: "src/seat-lease.ts",
    conventionIds: ["coder.phase.discipline", "shared.tracker.issue-mandatory", "shared.tracker.unconfigured-notice", "tester.acceptance.binding-declared", "tester.test.carries-urn-identity"],
  },
  {
    id: "handoff-record",
    oocId: "TOO-33:ooc:handoff-record",
    intention: perimeter.intentions[1].intention,
    task: "change context handoff record rules",
    path: "src/context-handoff.ts",
    conventionIds: ["shared.handoff.bounded-chain", "shared.handoff.record-contents", "shared.tracker.issue-mandatory", "shared.tracker.unconfigured-notice"],
  },
  {
    id: "pull-request",
    oocId: "TOO-33:ooc:pull-request",
    intention: perimeter.intentions[2].intention,
    task: "open pull request and branch for engineering change",
    path: "src/changes.ts",
    conventionIds: ["coder.tracker.issue-in-branch-and-pr", "shared.tracker.issue-mandatory", "shared.tracker.unconfigured-notice"],
  },
];

export const engineeringCases = controls;
export const t9 = createT9({ perimeter, snapshot });
const config = loadConfig(new URL("../..", import.meta.url).pathname);
const catalog = loadCatalog(config.sources, new URL("../..", import.meta.url).pathname);

export function evaluateEngineeringCase(item) {
  const t9Result = t9.compileExpression({
    languageVersion: "t9-expression/2",
    pin,
    expression: { kind: "change", intention: item.intention, ooc: { authority: "pi-atdd-engineering", id: item.oocId }, direction: "increase" },
  });
  const datalog = resolveContext(catalog, config.selectors, item.task, [item.path], "task");
  return {
    id: item.id,
    t9: { status: t9Result.status, oocId: t9Result.ast?.ooc?.id,
      conventionIds: t9Result.ast?.ooc?.id === item.oocId ? item.conventionIds : [] },
    datalog: { status: datalog.status, matchingIds: datalog.matchingIds, rules: datalog.rules },
  };
}
