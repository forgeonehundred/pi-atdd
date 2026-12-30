// URN: test:pi-atdd:deliver-guidance:too-23-ac-02
// Acceptance: acc:pi-atdd:too-23-ac-02
// Phase: GREEN
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import atdd from "../../../../../extensions/atdd.ts";
import { ReasoningSession } from "../../../../../src/reasoning-context.ts";

function sandbox(selectors:string) {
  const cwd=mkdtempSync(join(tmpdir(),"too23-ac02-"));
  const git=(...args:string[])=>execFileSync("git",args,{cwd,encoding:"utf8"});
  git("init","-q");git("config","user.name","Tester");git("config","user.email","test@example.invalid");
  writeFileSync(join(cwd,"atdd-pi.yaml"),"schema: pi-atdd/config/v2\nselectors: selectors.yaml\n");
  writeFileSync(join(cwd,"selectors.yaml"),"schema: pi-atdd/selectors/v1\nselectors:\n"+selectors);
  writeFileSync(join(cwd,"target.ts"),"export const value = 1;\n");
  git("add",".");git("commit","-qm","base");
  const handlers=new Map<string,Function>();
  atdd({on:(name:string,fn:Function)=>handlers.set(name,fn),registerCommand:()=>{},registerTool:()=>{},sendMessage:()=>{},appendEntry:()=>{}} as any);
  const ctx={cwd,isProjectTrusted:()=>true,ui:{notify:()=>{}}};
  handlers.get("before_agent_start")!({messageType:"user",prompt:"Update value"},ctx);
  const edit=()=>handlers.get("tool_call")!({toolName:"edit",toolCallId:"edit",input:{path:"target.ts",oldText:"1",newText:"2"}},ctx);
  return {cwd,edit,cleanup:()=>rmSync(cwd,{recursive:true,force:true})};
}

test("an edit is refused when an activated rule has an unresolved mandatory dependency",()=>{
  const x=sandbox("  - id: missing-edge\n    paths: ['**/*.ts']\n    rules: [coder.architecture.dependency-flow]\n");
  try{
    const result=x.edit();
    assert.equal(result.block,true);
    assert.match(result.reason,/MISSING.*coder\.design\.hierarchy-import/);
    assert.match(result.reason,/Mandatory graph dependencies unresolved/);
    assert.equal(readFileSync(join(x.cwd,"target.ts"),"utf8"),"export const value = 1;\n");
  }finally{x.cleanup();}
});

test("an edit is refused when rule activation throws",(t)=>{
  const x=sandbox("  - id: normal\n    paths: ['**/*.ts']\n    rules: [coder.security.missing-auth]\n");
  try{
    t.mock.method(ReasoningSession.prototype,"observe",()=>{throw new Error("synthetic activation failure");});
    const result=x.edit();
    assert.equal(result.block,true);
    assert.match(result.reason,/ATDD rule activation failed: Error: synthetic activation failure/);
    assert.equal(readFileSync(join(x.cwd,"target.ts"),"utf8"),"export const value = 1;\n");
  }finally{x.cleanup();}
});
