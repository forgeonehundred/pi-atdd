// URN: test:pi-atdd:pi-activation:E003-UNIT-201
// Acceptance: acc:pi-atdd:E003-UNIT-201
// Acceptance: acc:pi-atdd:E003-UNIT-204
// Acceptance: acc:pi-atdd:E002-INTEGRATION-006
// Acceptance: acc:pi-atdd:E002-UNIT-001
import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, symlinkSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import atdd from "../extensions/atdd.ts";
import { digestSource } from "../src/catalog.ts";
import { activationLogPath } from "../src/activation-telemetry.ts";

function sandbox() {
  const cwd=mkdtempSync(join(tmpdir(),"pi-atdd-pi-live-"));
  const git=(...args:string[])=>execFileSync("git",args,{cwd,encoding:"utf8"});
  git("init","-q");git("config","user.name","Pi tester");git("config","user.email","test@example.invalid");
  mkdirSync(join(cwd,"src/orders/routes"),{recursive:true});
  writeFileSync(join(cwd,"src/orders/routes/create.ts"),"export const created = false;\n");
  git("add",".");git("commit","-qm","base");
  const handlers=new Map<string,Function>();
  const commands=new Map<string,{handler:(args:string,ctx:any)=>unknown}>();
  const messages:Array<{message:{customType:string;content:string;details?:unknown};options:unknown}>=[];
  const entries:Array<{type:string;data:unknown}>=[];
  const p={
    on:(name:string,fn:Function)=>{handlers.set(name,fn);},
    registerCommand:(name:string,command:any)=>commands.set(name,command),
    registerTool:()=>{},
    appendEntry:(type:string,data:unknown)=>entries.push({type,data}),
    sendMessage:(message:{customType:string;content:string;details?:unknown},options:unknown)=>messages.push({message,options}),
  };
  atdd(p as any);
  const ctx={cwd,isProjectTrusted:()=>true,ui:{notify:()=>{}}};
  return {cwd,handlers,commands,messages,entries,ctx,git,cleanup:()=>rmSync(cwd,{recursive:true,force:true})};
}

test("Pi delivers typed graph reasoning automatically at task start and first edit",()=>{
  const x=sandbox();
  try {
    const initial=x.handlers.get("before_agent_start")!({messageType:"user",prompt:"Implement authorization"},x.ctx);
    assert.match(initial.message.content,/coder\.security\.missing-auth/);
    assert.match(initial.message.content,/Canonical source:/);
    assert.match(initial.message.content,/Original guidance:/);
    assert.equal(x.handlers.get("before_agent_start")!({messageType:"extension",prompt:""},x.ctx),undefined,
      "same task facts should not inject redundant reasoning every run");
    const event={toolName:"edit",input:{path:"src/orders/routes/create.ts"}};
    const pre=x.handlers.get("tool_call")!(event,x.ctx);
    assert.equal(pre.block,true);
    assert.match(pre.reason,/ATDD contextual preflight/);
    assert.match(pre.reason,/Trigger proof/);
    // A retry after seeing guidance must not produce an infinite preflight loop.
    assert.equal(x.handlers.get("tool_call")!(event,x.ctx),undefined);
    assert.equal(x.messages.length,0);
  } finally {x.cleanup();}
});

test("Pi observes a bash bypass and sends the applicable rule evidence after the change",()=>{
  const x=sandbox();
  try{
    x.handlers.get("before_agent_start")!({messageType:"user",prompt:"Update order"},x.ctx);
    // No 'edit' or 'write' call is made. The shell/custom tool modified a file.
    writeFileSync(join(x.cwd,"src/orders/routes/create.ts"),"export const created = true;\n");
    x.handlers.get("tool_execution_end")!({toolName:"bash",isError:false},x.ctx);
    assert.ok(x.messages.some(m=>m.message.customType==="pi-atdd-post-tool-reconciliation"));
    const notice=x.messages.find(m=>m.message.customType==="pi-atdd-post-tool-reconciliation")!;
    assert.match(notice.message.content,/src\/orders\/routes\/create\.ts/);
    assert.match(notice.message.content,/coder\.security\.missing-auth/);
    assert.match(notice.message.content,/not a merge verdict/);
    const count=x.messages.length;
    x.handlers.get("tool_execution_end")!({toolName:"bash",isError:false},x.ctx);
    assert.equal(x.messages.length,count,"unchanged snapshot should not repeatedly prompt");
  } finally {x.cleanup();}
});

test("a new Pi user task resets task-scoped supports rather than inheriting stale activations",()=>{
  const x=sandbox();
  try{
    const start=x.handlers.get("before_agent_start")!;
    const first=start({messageType:"user",prompt:"Perform behavioral review"},x.ctx);
    assert.match(first.message.content,/reviewer\.reconciliation\.behavioral/);
    const second=start({messageType:"user",prompt:"Update an opaque note"},x.ctx);
    assert.match(second.message.content,/UNKNOWN|unresolved/);
    assert.ok(!second.message.content.includes("reviewer.reconciliation.behavioral"));
    const untrusted={...x.ctx,isProjectTrusted:()=>false};
    assert.equal(start({messageType:"user",prompt:"Perform review"},untrusted),undefined);
  } finally{x.cleanup();}
});

test("TOO-5: only the explicit review command emits a receipt and delivers fixture-derived scope",async()=>{
  const x=sandbox();
  try{
    writeFileSync(join(x.cwd,"selectors.yaml"),"schema: pi-atdd/selectors/v1\nselectors:\n  - id: injected-review-only\n    operations: [review]\n    always: true\n    rules: [coder.architecture.hierarchy-import]\n");
    writeFileSync(join(x.cwd,"atdd-pi.yaml"),"schema: pi-atdd/config/v2\nselectors: selectors.yaml\n");
    x.handlers.get("before_agent_start")!({messageType:"user",prompt:"Ordinary task"},x.ctx);
    assert.equal(x.entries.filter(entry=>entry.type==="pi-atdd-review-scope-receipt").length,0,
      "ordinary task words do not fabricate a review receipt");
    const candidate=x.git("rev-parse","HEAD").trim();
    const request={candidateSha:candidate,acceptanceHint:{id:"TOO-5/Acceptance-01",source:"user-supplied: Linear TOO-5",
      statement:"An explicit review resolves package-owned review facts and pins the exact candidate."}};
    await x.commands.get("atdd-review-scope")!.handler(JSON.stringify(request),x.ctx);
    const delivered=x.messages.find(item=>item.message.customType==="pi-atdd-review-scope");
    assert.ok(delivered);
    assert.match(delivered.message.content,new RegExp(candidate));
    assert.match(delivered.message.content,/coder\.architecture\.hierarchy-import/);
    assert.equal((delivered.options as any).deliverAs,"steer");
    const receipt=x.entries.find(entry=>entry.type==="pi-atdd-review-scope-receipt")!.data as any;
    assert.equal(receipt.operation,"review");
    assert.equal(receipt.provenance,"Pi user command /atdd-review-scope");
    assert.equal(receipt.preparationStatus,"ready");
    assert.equal(receipt.acceptanceStatus,"unverified-user-hint");
    assert.equal(receipt.acceptanceHint.verification,"unverified-user-hint");
    assert.equal(receipt.verdictConsumed,false);
    assert.match(delivered.message.content,/acceptance remains unverified/);
    await x.commands.get("atdd-review-scope")!.handler(JSON.stringify({...request,candidateSha:"f".repeat(40)}),x.ctx);
    assert.equal(x.messages.filter(item=>item.message.customType==="pi-atdd-review-scope").length,1,
      "a mismatched candidate is not delivered as governed scope");
    assert.equal((x.entries.at(-1)!.data as any).preparationStatus,"unavailable");
    assert.equal((x.entries.at(-1)!.data as any).acceptanceStatus,"unverified-user-hint",
      "a supplied source label remains unverified; it does not establish tracker evidence");
  }finally{x.cleanup();}
});

test("Pi session-tree restoration invalidates old supports and reconstructs a verified task prompt",()=>{
  const x=sandbox();
  try{
    const start=x.handlers.get("before_agent_start")!;
    start({messageType:"user",prompt:"Implement authorization"},x.ctx);
    const resumed={...x.ctx,sessionManager:{getBranch:()=>[
      {type:"message",message:{role:"user",content:[{type:"text",text:"Perform final behavioral review"}]}},
    ]}};
    x.handlers.get("session_tree")!({},resumed);
    const result=start({messageType:"extension",prompt:""},resumed);
    assert.match(result.message.content,/reviewer\.reconciliation\.behavioral/);
    assert.ok(!result.message.content.includes("coder.security.missing-auth"));
    assert.equal(start({messageType:"extension",prompt:""},resumed),undefined);
  }finally{x.cleanup();}
});


test("pre-edit path guard rejects symlinked parent directories escaping the project",()=>{
  const x=sandbox();
  const external=mkdtempSync(join(tmpdir(),"pi-atdd-physical-outside-"));
  try{
    x.handlers.get("before_agent_start")!({messageType:"user",prompt:"Update secrets"},x.ctx);
    symlinkSync(external,join(x.cwd,"src","outside-link"),"dir");
    const blocked=x.handlers.get("tool_call")!({
      toolName:"write",input:{path:"src/outside-link/secrets.ts"},
    },x.ctx);
    assert.equal(blocked.block,true);
    assert.match(blocked.reason,/outside the repository|cannot govern/);
    assert.equal(x.handlers.get("tool_call")!({
      toolName:"edit",input:{path:"src/outside-link/secrets.ts"},
    },x.ctx).block,true,"retry may not authorize the symlink escape");
    const outsideFile=join(external,"sensitive.ts");
    writeFileSync(outsideFile,"export const privateValue = 1;\n");
    symlinkSync(outsideFile,join(x.cwd,"src/orders/routes/alias.ts"),"file");
    const file=x.handlers.get("tool_call")!({
      toolName:"edit",input:{path:"src/orders/routes/alias.ts"},
    },x.ctx);
    assert.equal(file.block,true);
    assert.match(file.reason,/outside the repository|cannot govern/);
    assert.equal(readFileSync(outsideFile,"utf8"),"export const privateValue = 1;\n");
  }finally{x.cleanup();rmSync(external,{recursive:true,force:true});}
});


test("Pi pre-edit structural evidence and local telemetry work without task keywords",()=>{
  const x=sandbox();
  const root=mkdtempSync(join(tmpdir(),"pi-atdd-telemetry-pi-"));
  const old=process.env.PI_ATDD_TELEMETRY_DIR;
  process.env.PI_ATDD_TELEMETRY_DIR=root;
  try{
    const start=x.handlers.get("before_agent_start")!;
    start({messageType:"user",prompt:"Make orders cancellable"},x.ctx);
    const event={toolName:"write",input:{
      path:"src/server.ts",content:'Bun.serve({routes:{"/orders":{DELETE:()=>new Response("ok")}}});',
    }};
    const first=x.handlers.get("tool_call")!(event,x.ctx);
    assert.equal(first.block,true);
    assert.match(first.reason,/coder\.security\.missing-auth/);
    assert.equal(x.handlers.get("tool_call")!(event,x.ctx),undefined,
      "unchanged evidence should not repeatedly block on identical guidance");
    const log=readFileSync(activationLogPath(x.cwd),"utf8");
    assert.ok(!log.includes("Make orders cancellable"),"task prompt must not enter telemetry");
    assert.ok(!log.includes("src/server.ts"),"raw path must not enter telemetry");
    assert.ok(!log.includes("DELETE:()=>"),"code must not enter telemetry");
    const entries=log.trim().split("\n").map(line=>JSON.parse(line));
    // Main's PLT-96 tracker rules match broad task wording, so the task start may be "matched" by generic
    // shared.* rules; what must hold is that the task text gives no domain evidence (the route evidence comes from the edit).
    assert.ok(entries.some(item=>item.point==="task_start" &&
      (item.ruleIds??[]).every((id:string)=>id.startsWith("shared."))));
    assert.ok(entries.some(item=>item.point==="pre_edit" && item.outcome==="matched" &&
      item.evidenceIds.includes("ast:bun_mutating_route")));
    assert.ok(entries.some(item=>item.point==="pre_edit" && item.deduplicated>=1));
  }finally{
    x.cleanup();rmSync(root,{recursive:true,force:true});
    if(old===undefined)delete process.env.PI_ATDD_TELEMETRY_DIR;
    else process.env.PI_ATDD_TELEMETRY_DIR=old;
  }
});
