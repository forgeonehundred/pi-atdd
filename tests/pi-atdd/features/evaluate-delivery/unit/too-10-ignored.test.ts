// URN: test:pi-atdd:evaluate-delivery:too-10-a01
// Acceptance: acc:pi-atdd:too-10-a01
// Acceptance: acc:pi-atdd:too-10-a02
import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import atdd from "../../../../../extensions/atdd.ts";

function sandbox() {
  const cwd=mkdtempSync(join(tmpdir(),"pi-atdd-too-10-"));
  const git=(...args:string[])=>execFileSync("git",args,{cwd,encoding:"utf8"});
  git("init","-q");
  git("config","user.name","t");
  git("config","user.email","t@example.invalid");
  writeFileSync(join(cwd,".gitignore"),"target/\n**/target/\nwasm/pkg/\nsrc/generated/\n**/src/generated.ts\n");
  mkdirSync(join(cwd,"src"),{recursive:true});
  writeFileSync(join(cwd,"src/tracked.ts"),"export const value = 1;\n");
  git("add",".");
  git("commit","-qm","base");

  const handlers=new Map<string,Function>();
  atdd({on:(name:string,handler:Function)=>handlers.set(name,handler),registerCommand:()=>{},registerTool:()=>{},sendMessage:()=>{}} as any);
  const ctx={cwd,isProjectTrusted:()=>true,ui:{notify:()=>{}}};
  handlers.get("before_agent_start")!({messageType:"user",prompt:"Implement authorization"},ctx);
  const result=(toolName:string,id:string)=>{
    const response=handlers.get("tool_result")!({toolName,toolCallId:id,content:[{type:"text",text:"ok"}]},ctx);
    return (response?.content??[]).map((content:any)=>content.text).join("\n\n");
  };
  return {cwd,git,result,cleanup:()=>rmSync(cwd,{recursive:true,force:true})};
}

test("ignored target/ and wasm/pkg/ writes produce no reconciliation page",()=>{
  const x=sandbox();
  try{
    x.result("bash","0");
    for(const path of ["target/generated.rs","wasm/pkg/generated.js"]){
      mkdirSync(join(x.cwd,path,".."),{recursive:true});
      writeFileSync(join(x.cwd,path),"generated\n");
    }
    assert.equal(x.result("bash","1"),"");
  }finally{x.cleanup();}
});

test("mixed tracked and ignored build writes reconcile tracked files only",()=>{
  const x=sandbox();
  try{
    x.result("bash","0");
    writeFileSync(join(x.cwd,"src/tracked.ts"),"export const value = 2;\n");
    mkdirSync(join(x.cwd,"wasm/pkg"),{recursive:true});
    writeFileSync(join(x.cwd,"wasm/pkg/generated.js"),"generated\n");
    const out=x.result("bash","1");
    assert.match(out,/src\/tracked\.ts/);
    assert.ok(!out.includes("wasm/pkg/"),"ignored build output was reconciled");
  }finally{x.cleanup();}
});

test("ignored source paths remain observable",()=>{
  const x=sandbox();
  try{
    x.result("bash","0");
    mkdirSync(join(x.cwd,"src/generated"),{recursive:true});
    writeFileSync(join(x.cwd,"src/generated/thing.ts"),"export const generated = true;\n");
    assert.match(x.result("bash","1"),/src\/generated\/thing\.ts/);
  }finally{x.cleanup();}
});

test("ignored source under a nested package src/ remains observable",()=>{
  const x=sandbox();
  try{
    x.result("bash","0");
    mkdirSync(join(x.cwd,"packages/a/src"),{recursive:true});
    writeFileSync(join(x.cwd,"packages/a/src/generated.ts"),"export const generated = true;\n");
    assert.match(x.result("bash","1"),/packages\/a\/src\/generated\.ts/);
  }finally{x.cleanup();}
});

test("ignored nested target/ output is not reconciled",()=>{
  const x=sandbox();
  try{
    x.result("bash","0");
    mkdirSync(join(x.cwd,"crates/x/target"),{recursive:true});
    writeFileSync(join(x.cwd,"crates/x/target/out.rs"),"generated\n");
    assert.doesNotMatch(x.result("bash","1"),/crates\/x\/target\/out\.rs/);
  }finally{x.cleanup();}
});

test("a read-only result after a many-file fast-forward is one bounded summary",()=>{
  const x=sandbox();
  try{
    x.result("bash","0");
    for(let i=0;i<30;i++)writeFileSync(join(x.cwd,"src","fast-forward-"+i+".ts"),"export const n = "+i+";\n");
    x.git("add","src");
    x.git("commit","-qm","fast-forward many files");
    const out=x.result("read","read-after-fast-forward");
    assert.match(out,/ATDD observed 30 changed files during read-only tool result/);
    assert.equal((out.match(/ATDD observed/g)??[]).length,1);
    assert.ok(out.length<=20_500,"summary exceeded existing output budget: "+out.length);
    assert.ok(!out.includes("Changed file src/"),"individual reconciliation pages should be suppressed");
  }finally{x.cleanup();}
});
