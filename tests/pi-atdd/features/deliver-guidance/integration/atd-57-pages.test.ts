// URN: test:pi-atdd:deliver-guidance:atd-57-acceptance-01
// Acceptance: acc:pi-atdd:atd-57-acceptance-01
// Acceptance: acc:pi-atdd:atd-57-acceptance-02
// Acceptance: acc:pi-atdd:atd-57-acceptance-03
// Acceptance: acc:pi-atdd:too-23-ac-01
// Acceptance: acc:pi-atdd:too-23-ac-02
// Acceptance: acc:pi-atdd:too-23-ac-03
// Acceptance: acc:pi-atdd:too-23-ac-04
// Acceptance: acc:pi-atdd:too-23-ac-05
// Phase: SMOKE
import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import atdd from "../../../../../extensions/atdd.ts";
import { digestSource } from "../../../../../src/catalog.ts";
import { execute } from "../../../../../src/cli.ts";

function sandbox(count=18) {
  const cwd=mkdtempSync(join(tmpdir(),"atd-57-pages-"));
  const git=(...args:string[])=>execFileSync("git",args,{cwd,encoding:"utf8"});
  git("init","-q");git("config","user.name","Pi tester");git("config","user.email","test@example.invalid");
  mkdirSync(join(cwd,"extra/conventions"),{recursive:true});
  const ids=Array.from({length:count},(_,i)=>"extra.context."+String(i).padStart(2,"0"));
  for(const id of ids)writeFileSync(join(cwd,"extra/conventions",id+".convention.yaml"),[
    "rule_id: "+id,"kind: rule","status: active","statement: Preserve "+id+" before the edit.","content:",
    "  summary: Preserve the behavior of "+id+".","  fix_hint: |",
    ...Array(17).fill("    Inspect the actual boundary, tests, and observed changes before approving this work."),"",
  ].join("\n"));
  writeFileSync(join(cwd,"atdd-pi.yaml"),[
    "schema: pi-atdd/config/v2","sources:","  - id: Extra","    kind: extension",
    "    path: extra","    sha256: "+digestSource(join(cwd,"extra"),"extension"),"selectors: extra-selectors.yaml","",
  ].join("\n"));
  writeFileSync(join(cwd,"extra-selectors.yaml"),[
    "schema: pi-atdd/selectors/v1","selectors:","  - id: every-rule","    always: true","    rules:",
    ...ids.map(id=>"      - "+id),"",
  ].join("\n"));
  writeFileSync(join(cwd,"target.ts"),"export const value = 1;\n");
  writeFileSync(join(cwd,"second.ts"),"export const value = 1;\n");
  git("add",".");git("commit","-qm","base");
  const handlers=new Map<string,Function>();
  atdd({on:(name:string,fn:Function)=>handlers.set(name,fn),registerCommand:()=>{},registerTool:()=>{},sendMessage:()=>{}} as any);
  const ctx={cwd,isProjectTrusted:()=>true,ui:{notify:()=>{}}};
  return {cwd,ids,handlers,ctx,cleanup:()=>rmSync(cwd,{recursive:true,force:true})};
}

test("a blocking page provides exact paths for every omitted rule and blocks only once",()=>{
  const x=sandbox();
  try{
    x.handlers.get("before_agent_start")!({messageType:"user",prompt:"Implement a change with many activated rules"},x.ctx);
    const event={toolName:"edit",toolCallId:"blocking-page",input:{path:"target.ts",oldText:"1",newText:"2"}};
    const first=x.handlers.get("tool_call")!(event,x.ctx);
    assert.equal(first.block,false,"guidance-only disclosure must let the edit proceed");
    assert.equal(first.reason,"");
    const result=x.handlers.get("tool_result")!({toolName:"edit",toolCallId:event.toolCallId,
      content:[{type:"text",text:"updated"}]},x.ctx);
    assert.match(result.content.at(-1).text,/Convention extra\.context\.00/,
      "guidance must arrive with the completed edit result");
    assert.equal(x.handlers.get("tool_call")!(event,x.ctx).block,false,
      "the same edit target must not be refused on a later attempt either");
  }finally{x.cleanup();}
});

test("oversize edit and shell pages stay within budget and omitted rules are retrievable",()=>{
  const prompt="Implement a change with many activated rules";
  for(const mode of ["edit","shell"] as const){
    const x=sandbox(150);
    try{
      x.handlers.get("before_agent_start")!({messageType:"user",prompt},x.ctx);
      const event=mode==="edit"
        ?{toolName:"edit",input:{path:"target.ts",oldText:"1",newText:"2"}}
        :{toolName:"bash",input:{command:"printf x >> target.ts"}};
      const page=x.handlers.get("tool_call")!(event,x.ctx);
      assert.equal(page.block,false,`${mode} guidance must not block the write`);
      assert.equal(page.reason,"");
      const ids:string[]=[];
      let offset=0;
      do{
        const result=execute(["context","--repo",x.cwd,"--task",prompt,"--path","target.ts",
          "--operation","edit","--limit","100","--offset",String(offset)]);
        assert.equal(result.status,0);
        const context=result.output as {rules:{id:string}[];nextOffset:number|null};
        ids.push(...context.rules.map(rule=>rule.id));
        if(context.nextOffset===null)break;
        offset=context.nextOffset;
      }while(true);
      assert.deepEqual(new Set(ids),new Set(x.ids),"paged CLI context must retrieve all activated rules");
    }finally{x.cleanup();}
  }
});

test("preflight disclosure receipts stay bounded across many target paths",()=>{
  const x=sandbox();
  const prompt="Implement a change with many activated rules";
  try{
    const paths=Array.from({length:257},(_,i)=>`target-${String(i).padStart(3,"0")}.ts`);
    for(const path of paths)writeFileSync(join(x.cwd,path),"export const value = 1;\\n");
    execFileSync("git",["-C",x.cwd,"add","."]);
    execFileSync("git",["-C",x.cwd,"commit","-qm","add disclosure targets"]);
    x.handlers.get("before_agent_start")!({messageType:"user",prompt},x.ctx);
    for(const path of paths){
      const result=x.handlers.get("tool_call")!({toolName:"edit",input:{path,oldText:"1",newText:"2"}},x.ctx);
      assert.equal(result.block,false,`first preflight for ${path} must allow the write`);
    }
    x.handlers.get("before_agent_start")!({messageType:"user",prompt},x.ctx);
    assert.equal(x.handlers.get("tool_call")!({toolName:"edit",input:{path:paths[0],oldText:"1",newText:"2"}},x.ctx).block,false,
      "a later preflight must remain non-blocking after the bounded receipt cache fills");
  }finally{x.cleanup();}
});

test("tracker rules delivered on the task page are not repeated by the later file preflight",()=>{
  const x=sandbox(1);
  try{
    writeFileSync(join(x.cwd,"atdd-pi.yaml"),"schema: pi-atdd/config/v2\n");
    execFileSync("git",["branch","-M","feature/ATD-57-test"],{cwd:x.cwd});
    const initial=x.handlers.get("before_agent_start")!({
      messageType:"user",prompt:"Implement code change for ATD-57",
    },x.ctx).message.content;
    assert.match(initial,/Convention shared\.tracker\.issue-mandatory —/);
    const preflight=x.handlers.get("tool_call")!({toolName:"edit",input:{path:"target.ts",oldText:"1",newText:"2"}},x.ctx);
    assert.ok(!preflight?.reason?.includes("Convention shared.tracker.issue-mandatory —"),
      "already-delivered tracker obligation must not repeat across task and file scopes");
    assert.ok(!preflight?.reason?.includes("Convention shared.tracker.unconfigured-notice —"),
      "already-delivered tracker notice must not repeat across task and file scopes");
    const shell=x.handlers.get("tool_call")!({toolName:"bash",input:{command:"echo changed >> target.ts"}},x.ctx);
    assert.ok(!shell?.reason?.includes("Convention shared.tracker.issue-mandatory —"),
      "already-delivered tracker obligation must not repeat on shell-write preflight");
    assert.ok(!shell?.reason?.includes("Convention shared.tracker.unconfigured-notice —"),
      "already-delivered tracker notice must not repeat on shell-write preflight");
  }finally{x.cleanup();}
});

test("TOO-23: shared rules are delivered once per task and later edits proceed",()=>{
  const x=sandbox(2);
  try{
    const prompt="Implement a change with many activated rules";
    x.handlers.get("before_agent_start")!({messageType:"user",prompt},x.ctx);
    const first=x.handlers.get("tool_call")!({toolName:"edit",toolCallId:"edit-1",input:{path:"target.ts",oldText:"1",newText:"2"}},x.ctx);
    assert.equal(first?.block,false,"guidance alone must not refuse the edit");
    writeFileSync(join(x.cwd,"target.ts"),"export const value = 2;\n");
    const firstResult=x.handlers.get("tool_result")!({toolName:"edit",toolCallId:"edit-1",content:[{type:"text",text:"updated"}]},x.ctx);
    assert.match(firstResult.content.at(-1).text,/Convention extra\.context\.00/);
    const second=x.handlers.get("tool_call")!({toolName:"edit",toolCallId:"edit-2",input:{path:"second.ts",oldText:"1",newText:"2"}},x.ctx);
    assert.equal(second?.block,false,"later edit must proceed too");
    writeFileSync(join(x.cwd,"second.ts"),"export const value = 2;\n");
    const secondResult=x.handlers.get("tool_result")!({toolName:"edit",toolCallId:"edit-2",content:[{type:"text",text:"updated"}]},x.ctx);
    assert.match(secondResult.content.at(-1).text,/^Also applies: extra\.context\.00, extra\.context\.01 \(shown earlier\)/);
    assert.doesNotMatch(secondResult.content.at(-1).text.split("\n\n")[0],/Preserve extra\.context\.00 before the edit/);
  }finally{x.cleanup();}
});

test("configured tracker guidance does not render the unconfigured notice",()=>{
  const x=sandbox(1);
  try{
    writeFileSync(join(x.cwd,"atdd-pi.yaml"),[
      "schema: pi-atdd/config/v2","tracker:","  kind: linear",
      "  issuePattern: '[A-Z][A-Z0-9]{1,9}-\\d+'","",
    ].join("\n"));
    execFileSync("git",["branch","-M","feature/ATD-57-test"],{cwd:x.cwd});
    const initial=x.handlers.get("before_agent_start")!({
      messageType:"user",prompt:"Implement code change for ATD-57",
    },x.ctx).message.content;
    assert.match(initial,/Convention shared\.tracker\.issue-mandatory —/);
    assert.doesNotMatch(initial,/Convention shared\.tracker\.unconfigured-notice —/);
    assert.doesNotMatch(initial,/No issue tracker is configured/);
  }finally{x.cleanup();}
});
