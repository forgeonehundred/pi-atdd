// URN: test:pi-atdd:repository-observer:E002-INTEGRATION-006
// Acceptance: acc:pi-atdd:E002-INTEGRATION-006
// Acceptance: acc:pi-atdd:too-10-a01
import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { observeRepository } from "../src/repository-observer.ts";

function setup() {
  const cwd=mkdtempSync(join(tmpdir(),"pi-atdd-repo-watch-"));
  const git=(...args:string[])=>execFileSync("git",args,{cwd,encoding:"utf8"});
  git("init","-q"); git("config","user.name","Test reviewer"); git("config","user.email","test@example.invalid");
  writeFileSync(join(cwd,"app.ts"),"export const answer = 1;\n");
  git("add","app.ts");git("commit","-qm","initial");
  return {cwd,git,finish:()=>rmSync(cwd,{recursive:true,force:true})};
}
test("read-only observation detects shell bypass with dirty and committed changes",()=>{
  const t=setup();
  try {
    const start=observeRepository(t.cwd);
    assert.equal(start.status,"observed");
    assert.deepEqual(start.changedPaths,[]);
    assert.ok(start.snapshot?.revision);
    writeFileSync(join(t.cwd,"app.ts"),"export const answer = 2;\n");
    const edit=observeRepository(t.cwd,start.snapshot);
    assert.equal(edit.status,"observed");
    assert.deepEqual(edit.changedPaths,["app.ts"]);
    t.git("add","app.ts");t.git("commit","-qm","shell-bypassed");
    const committed=observeRepository(t.cwd,edit.snapshot);
    assert.deepEqual(committed.changedPaths,["app.ts"]);
    assert.notEqual(committed.snapshot?.revision,start.snapshot?.revision);
    writeFileSync(join(t.cwd,"untracked.test.ts"),"export {}\n");
    const untracked=observeRepository(t.cwd,committed.snapshot);
    assert.deepEqual(untracked.changedPaths,["untracked.test.ts"]);
  } finally {t.finish();}
});
test("ignored-file discovery scopes Git to source pathspecs before enumeration",()=>{
  const t=setup();
  const bin=mkdtempSync(join(tmpdir(),"pi-atdd-git-spy-"));
  const log=join(bin,"ignored-args.txt");
  const realGit=(process.env.PATH??"").split(delimiter).map(dir=>join(dir,"git")).find(existsSync);
  assert.ok(realGit,"git executable must be available");
  const quote=(value:string)=>"'"+value.replaceAll("'","'\\''")+"'";
  const shim=join(bin,"git");
  const oldPath=process.env.PATH;
  const oldLog=process.env.ATDD_GIT_ARGS_LOG;
  try{
    writeFileSync(shim,`#!/bin/sh\nif [ "$1" = "ls-files" ] && printf '%s\\n' "$@" | grep -q -- "--ignored"; then printf '%s\\n' "$@" > "$ATDD_GIT_ARGS_LOG"; fi\nexec ${quote(realGit)} "$@"\n`);
    chmodSync(shim,0o755);
    mkdirSync(join(t.cwd,"packages/a/src"),{recursive:true});
    mkdirSync(join(t.cwd,"crates/x/target"),{recursive:true});
    writeFileSync(join(t.cwd,".gitignore"),"**/src/generated.ts\n**/target/\n");
    writeFileSync(join(t.cwd,"packages/a/src/generated.ts"),"generated\\n");
    writeFileSync(join(t.cwd,"crates/x/target/out.rs"),"ignored build output\\n");
    process.env.PATH=bin+delimiter+(oldPath??"");
    process.env.ATDD_GIT_ARGS_LOG=log;
    const observed=observeRepository(t.cwd);
    assert.equal(observed.status,"observed");
    assert.ok(observed.snapshot?.dirty.has("packages/a/src/generated.ts"));
    const args=readFileSync(log,"utf8");
    assert.match(args,/\(glob\)\*\*\/src\/\*/);
    assert.match(args,/\(exclude,glob\)\*\*\/node_modules\/\*/);
    assert.ok(!args.includes("crates/x/target"));
  }finally{
    if(oldPath===undefined)delete process.env.PATH;else process.env.PATH=oldPath;
    if(oldLog===undefined)delete process.env.ATDD_GIT_ARGS_LOG;else process.env.ATDD_GIT_ARGS_LOG=oldLog;
    t.finish();rmSync(bin,{recursive:true,force:true});
  }
});

test("absent VCS returns UNKNOWN, never 'no changed files'",()=>{
  const cwd=mkdtempSync(join(tmpdir(),"pi-atdd-unknown-vcs-"));
  try {
    const r=observeRepository(cwd);
    assert.equal(r.status,"unknown");
    assert.ok(r.reason?.includes("cannot be independently observed"));
  } finally {rmSync(cwd,{recursive:true,force:true});}
});

test("repo observation refuses to read through symlinks leaving the checkout",()=>{
  const t=setup();
  const outside=mkdtempSync(join(tmpdir(),"pi-atdd-outside-"));
  try{
    const privateFile=join(outside,"private.ts");
    writeFileSync(privateFile,"const private_secret = 'do not read';\n");
    symlinkSync(privateFile,join(t.cwd,"pointer.test.ts"));
    const r=observeRepository(t.cwd);
    assert.equal(r.status,"observed");
    assert.equal(r.snapshot?.dirty.get("pointer.test.ts"),"external-symlink");
  }finally{t.finish();rmSync(outside,{recursive:true,force:true});}
});
