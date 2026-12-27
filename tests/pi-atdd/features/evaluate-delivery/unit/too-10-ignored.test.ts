// URN: test:pi-atdd:evaluate-delivery:plt-126-a01
// Acceptance: acc:pi-atdd:plt-126-a01
import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import atdd from "../../../../../extensions/atdd.ts";
function sandbox(){
 const cwd=mkdtempSync(join(tmpdir(),"pi-atdd-too-10-"));
 const git=(...a:string[])=>execFileSync("git",a,{cwd,encoding:"utf8"});
 git("init","-q");git("config","user.name","t");git("config","user.email","t@example.invalid");
 writeFileSync(join(cwd,".gitignore"),"target/\n");mkdirSync(join(cwd,"src"),{recursive:true});
 writeFileSync(join(cwd,"src/tracked.ts"),"export const value = 1;\n");git("add",".");git("commit","-qm","base");
 const h=new Map<string,Function>();atdd({on:(n:string,f:Function)=>h.set(n,f),registerCommand:()=>{},registerTool:()=>{},sendMessage:()=>{}} as any);
 const ctx={cwd,isProjectTrusted:()=>true,ui:{notify:()=>{}}};h.get("before_agent_start")!({messageType:"user",prompt:"Implement authorization"},ctx);
 const result=(toolName:string,id:string)=>{const r=h.get("tool_result")!({toolName,toolCallId:id,content:[{type:"text",text:"ok"}]},ctx);return (r?.content??[]).map((c:any)=>c.text).join("\n\n");};
 return {cwd,result,cleanup:()=>rmSync(cwd,{recursive:true,force:true})};
}
test("ignored target-only bash write has no page",()=>{const x=sandbox();try{x.result("bash","0");mkdirSync(join(x.cwd,"target"),{recursive:true});writeFileSync(join(x.cwd,"target/generated.rs"),"x");assert.equal(x.result("bash","1"),"");}finally{x.cleanup();}});
test("mixed writes reconcile tracked files only",()=>{const x=sandbox();try{x.result("bash","0");writeFileSync(join(x.cwd,"src/tracked.ts"),"export const value = 2;\n");mkdirSync(join(x.cwd,"target"),{recursive:true});writeFileSync(join(x.cwd,"target/generated.rs"),"x");const out=x.result("bash","1");assert.match(out,/src\/tracked\.ts/);assert.ok(!out.includes("target/"));}finally{x.cleanup();}});
