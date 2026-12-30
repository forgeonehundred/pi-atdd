// URN: test:pi-atdd:deliver-guidance:too-23-ac-03
// Acceptance: acc:pi-atdd:too-23-ac-03
// Phase: GREEN
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import atdd from "../../../../../extensions/atdd.ts";
import { digestSource } from "../../../../../src/catalog.ts";

test("preflight and post-edit guidance omit provenance while session receipts retain it", () => {
  const cwd = mkdtempSync(join(tmpdir(), "too-23-ac03-"));
  const receipts: unknown[] = [];
  try {
    const git = (...args:string[]) => execFileSync("git", args, {cwd, encoding:"utf8"});
    git("init", "-q"); git("config", "user.name", "Tester"); git("config", "user.email", "test@example.invalid");
    const source = join(cwd, "extra");
    mkdirSync(join(source, "conventions"), {recursive:true});
    writeFileSync(join(source, "conventions", "extra.context.test.convention.yaml"),
      "rule_id: extra.context.test\nkind: rule\nstatus: active\nstatement: Preserve the behavior.\ncontent:\n  summary: Keep behavior.\n  fix_hint: |\n    Inspect the boundary.\n    Verify the full behavior.\n  exceptions:\n    - Synthetic cases are exempt.\n");
    writeFileSync(join(cwd, "atdd-pi.yaml"), `schema: pi-atdd/config/v2\nsources:\n  - id: Extra\n    kind: extension\n    path: extra\n    sha256: ${digestSource(source,"extension")}\nselectors: selectors.yaml\n`);
    writeFileSync(join(cwd, "selectors.yaml"), "schema: pi-atdd/selectors/v1\nselectors:\n  - id: file-rule\n    paths: ['**/*.ts']\n    rules:\n      - extra.context.test\n");
    writeFileSync(join(cwd,"target.ts"), "export const value = 1;\n");
    git("add", "."); git("commit", "-qm", "base");
    const handlers = new Map<string,Function>();
    atdd({on:(name:string, fn:Function)=>handlers.set(name,fn),registerCommand:()=>{},registerTool:()=>{},sendMessage:()=>{},appendEntry:(type:string,data:unknown)=>receipts.push({type,data})} as any);
    const ctx = {cwd,isProjectTrusted:()=>true,ui:{notify:()=>{}}};
    handlers.get("before_agent_start")!({messageType:"user",prompt:"Implement behavior"},ctx);
    const event = {toolName:"edit",toolCallId:"ac03",input:{path:"target.ts",oldText:"1",newText:"2"}};
    assert.equal(handlers.get("tool_call")!(event,ctx).block,false);
    const result = handlers.get("tool_result")!({toolName:"edit",toolCallId:"ac03",content:[{type:"text",text:"updated"}]},ctx);
    const page = result.content.map((item:{text?:string})=>item.text??"").join("\n");
    assert.match(page,/Convention extra\.context\.test/);
    assert.match(page,/Rationale: Keep behavior\./);
    assert.match(page,/Inspect the boundary\.\nVerify the full behavior\./);
    assert.match(page,/Authored exception: Synthetic cases are exempt\./);
    assert.doesNotMatch(page,/Canonical source:|Pinned provenance SHA-256:|Trigger proof:/);
    const evidence = JSON.stringify(receipts);
    assert.match(evidence,/extra\.context\.test/);
    assert.ok(evidence.includes("conventions/extra.context.test.convention.yaml"),"evidence must preserve the package-relative source path");
    assert.ok(!evidence.includes(source),"receipt must not contain an absolute source path");
    assert.match(evidence,/[a-f0-9]{64}/,"evidence must preserve the complete source digest");
    assert.match(evidence,/selector_hit/,"evidence must preserve the trigger proof");
    writeFileSync(join(cwd,"target.ts"), "export const value = 2;\n");
    const before=receipts.length;
    const post=handlers.get("tool_result")!({toolName:"bash",toolCallId:"post",content:[{type:"text",text:"updated"}]},ctx);
    const postPage=post.content.map((item:{text?:string})=>item.text??"").join("\n");
    assert.match(postPage,/ATDD post-tool reconciliation/);
    assert.doesNotMatch(postPage,/Canonical source:|Pinned provenance SHA-256:|Trigger proof:/);
    assert.match(JSON.stringify(receipts.slice(before)),/selector_hit/);
  } finally {
    rmSync(cwd,{recursive:true,force:true});
  }
});
