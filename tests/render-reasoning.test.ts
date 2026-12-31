// URN: test:pi-atdd:render-reasoning:E002-UNIT-004
// Acceptance: acc:pi-atdd:E002-UNIT-004
import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig, loadCatalog } from "../src/catalog.ts";
import { ReasoningSession } from "../src/reasoning-context.ts";
import { renderReasoned } from "../src/render-reasoning.ts";

test("Pi page gives concise guidance without provenance while keeping bounded warnings",()=>{
  const cwd=mkdtempSync(join(tmpdir(),"pi-atdd-explanation-"));
  try{
    const cfg=loadConfig(cwd),catalog=loadCatalog(cfg.sources,cwd);
    const s=new ReasoningSession(catalog,cfg.selectors);
    const result=s.observe({scope:"review-one",task:"Final behavioral review",operation:"review",
      origin:"trusted-work-provider",actorRole:"reviewer",provenance:"verified reviewer seat"});
    assert.ok(result.activations.some(a=>a.id==="reviewer.inspectability.owner"));
    const text=renderReasoned(result,undefined,12_000);
    assert.doesNotMatch(text,/Canonical source:|Pinned provenance SHA-256:|Trigger proof:/);
    assert.match(text,/Convention reviewer\.reconciliation\.behavioral/);
    assert.match(text,/Re-run final review outside-in/);
    assert.match(text,/Authoritative dependency path:/);
    assert.match(text,/owner-inspection evidence is checked/);
    assert.match(text,/Authored exception:/);
    assert.match(text,/not a merge verdict/);
    assert.ok(text.length<=12_000);
    const small=renderReasoned(result,undefined,1_200);
    assert.ok(small.length<=1_200);
    assert.match(small,/omitted|incomplete/i);
  }finally{rmSync(cwd,{recursive:true,force:true})}
});
