import { engineeringCases, evaluateEngineeringCase, t9 } from "./engineering-domain.mjs";

const results = engineeringCases.map(evaluateEngineeringCase);
const parity = results.every(result =>
  result.t9.status === "RESOLVED" &&
  result.t9.oocId &&
  JSON.stringify(result.t9.conventionIds) === JSON.stringify(result.datalog.matchingIds));
console.log(JSON.stringify({
  domain: "TOO-33 synthetic engineering control domain",
  sdkStatus: t9.status,
  caseCount: results.length,
  parity,
  mappingBoundary: "T9 compiles each change to an Object of Control; convention IDs come from the explicit domain mapping, not native T9 output.",
  results,
}, null, 2));
if (!parity) process.exitCode = 1;
