/** Bounded, provenance-preserving reasoning packages for Pi agents. */
import { readFileSync } from "node:fs";
import { conventionPath } from "./convention-package.ts";
import { parse } from "yaml";
import type { Proof } from "./inference.ts";
import type { Reconciliation, Activation } from "./reasoning-context.ts";

const clip=(text:string,n:number)=>text.length<=n?text:text.slice(0,n)+"… [read full canonical file]";
function section(item:Activation):string {
  const rule=item.convention;
  const other=item.requiredPath.slice(0,7).map(edge=>
    "- "+edge.source+" -"+edge.type+"-> "+edge.target+
    " ["+edge.constraint+"]: "+clip(edge.reason,250)).join("\n");
  return [
    "Convention "+item.id+" — "+clip(rule.statement,800),
    rule.summary?"Rationale: "+clip(rule.summary,520):"",
    rule.guidance?"Original guidance: "+clip(rule.guidance,1400):"No implementation recipe in this rule; consult source.",
    ...rule.exceptions.slice(0,5).map(s=>"Authored exception: "+clip(s,250)),
    other?"Authoritative dependency path:\n"+other:"",
    rule.disposition==="strict"&&rule.implementationRef?"Detector not checked locally; CI and review enforce.":"",
  ].filter(Boolean).join("\n");
}
/** ATD-45: imperative one-line pointers for the location rules, delivered instead of the full text at edit and create. */
export function loadPointers(file=conventionPath("selectors/pointers.yaml")):Record<string,string>{
  const doc=parse(readFileSync(file,"utf8")) as {schema?:string;pointers?:Record<string,string>};
  if(doc.schema!=="pi-atdd/pointers/v1"||!doc.pointers)throw new Error("invalid pointers file: "+file);
  return doc.pointers;
}
const POINTERS=loadPointers();
function pointerSection(item:Activation,text:string):string {
  return "Convention "+item.id+" — "+text;
}
/** Explicit page receipt; no activation is "delivered" merely because it was
 * requested for rendering. This is a presentation receipt, not proof of reading.
 */
export type RenderedPage = {
  text:string;
  emittedIds:string[];
  omittedIds:string[];
};
/** Provenance strings of every assertion inside one proof subtree. */
function evidenceOf(p:Proof,out:string[]=[],seen=new Set<string>()):string[]{
  if(seen.has(p.key))return out;
  seen.add(p.key);
  for(const a of p.assertions)out.push(a.provenance??a.source);
  for(const d of p.derivations){out.push(d.rule);d.premises.forEach(x=>evidenceOf(x,out,seen));}
  return out;
}
/**
 * Relevance of an activation to the observed subject. Only DIRECT derivations
 * (selector or typed applicability rules) count file-specific evidence: a
 * mandatory prerequisite does not inherit the path evidence of the rule that
 * requires it, so it can never outrank its directly targeted rule.
 *   any direct derivation 1, +4 path selector evidence, +2 typed layer fact;
 *   prerequisite-only activation 0. A directly selected rule therefore always
 *   outranks a rule that is active only as its prerequisite.
 */
export function relevance(a:Activation):number {
  let best=0;
  for(const d of a.proof.derivations){
    if(d.rule==="pi-atdd.mandatory-prerequisites")continue; // prerequisite-only: 0
    const ev=d.premises.flatMap(x=>evidenceOf(x));
    let score=1;                                             // direct (e.g. task wording)
    if(ev.some(r=>r.startsWith("path:")))score+=4;            // file-specific path selector
    if(d.rule.startsWith("pi-atdd.typed-")||ev.some(r=>r.startsWith("layer:")))score+=2; // typed layer fact
    best=Math.max(best,score);
  }
  return best;
}
const MIN_COMPACT=250;
/** Room kept for the top rule; with maxChars >= 2000 the top rule is always delivered. */
const COMPACT_ROOM=900;
export function rankActivations(list:readonly Activation[]):Activation[] {
  return [...list].sort((x,y)=>relevance(y)-relevance(x)||(x.id<y.id?-1:x.id>y.id?1:0));
}
/** Minimal rendering that still carries the obligation, its source and guidance. */
function compactSection(item:Activation,budget:number):string {
  return clip(section(item),budget);
}
export function renderReasonedPage(r:Reconciliation,ids?:readonly string[],maxChars=14_000, blocking=false):RenderedPage {
  if(!Number.isInteger(maxChars)||maxChars<1200)
    throw new Error("reasoning budget too small for safety warnings");
  const header="ATDD graph reasoning — positive provenance-backed derivations, not a merge verdict.";
  const noWaiver="Rules are not waived by alternatives; an independent reviewer and CI verify binding obligations.";
  const fullWarnings=[
    header,
    "Task scope: "+r.scope+"; state: "+r.status.toUpperCase(),
    r.unknownFacts.length?"Unknown context facts (NOT assumed false): "+r.unknownFacts.join(", "):"",
    r.unresolvedGraphEdges.length?"Graph has "+r.unresolvedGraphEdges.length+
      " external unresolved edges; completeness is NOT established.":"",
    ...r.gaps.slice(0,8).map(g=>"MISSING mandatory graph dependency: "+g.missingId),
    r.gaps.length>8?"Other missing mandatory dependencies remain in the full reasoning report.":"",
    !r.activations.length?"ATDD applicability unresolved (UNKNOWN). No activation is not proof that no conventions apply; review applicability.":"",
    noWaiver,
  ].filter(Boolean).join("\n");
  // Bounded form of the same safety warnings, used when the full form would
  // leave no room for the most relevant rule (long scopes, many gaps).
  const compactWarnings=[
    header,
    "Task scope: "+clip(r.scope,120)+"; state: "+r.status.toUpperCase(),
    r.unknownFacts.length?"Unknown context facts (NOT assumed false): "+clip(r.unknownFacts.join(", "),80):"",
    r.unresolvedGraphEdges.length?"Graph has "+r.unresolvedGraphEdges.length+
      " external unresolved edges; completeness is NOT established.":"",
    r.gaps.length?clip("MISSING "+r.gaps.length+" mandatory graph dependencies: "+r.gaps.map(g=>g.missingId).join(", "),220):"",
    noWaiver,
  ].filter(Boolean).join("\n");
  const warnings=r.activations.length&&maxChars-320-fullWarnings.length<COMPACT_ROOM?compactWarnings:fullWarnings;
  const selected=ids?new Set(ids):null;
  // Highest relevance first, so a bounded page drops lower-relevance rules first.
  const activations=rankActivations(r.activations.filter(x=>!selected||selected.has(x.id)));
  const emittedIds:string[]=[],omittedIds:string[]=[];
  const reserve=blocking?800:320;
  if(warnings.length>maxChars-reserve)
    return {text:warnings.slice(0,maxChars-150)+"\nWARNING: context overflow; no convention was delivered.",
      emittedIds,omittedIds:activations.map(a=>a.id)};
  let text=warnings;
  for(const [i,a] of activations.entries()){
    const pointer=/:file:/.test(r.scope)?POINTERS[a.id]:undefined;
    const item="\n\n"+(pointer?pointerSection(a,pointer):section(a));
    if(omittedIds.length) {
      omittedIds.push(a.id); // strict relevance order: never skip a rule to fit a less relevant one
    } else if(text.length+item.length<=maxChars-reserve) {
      text+=item;
      emittedIds.push(a.id);
    } else if(i===0&&maxChars-reserve-text.length-2>=MIN_COMPACT) {
      // The most relevant rule is not dropped while a compact rendering fits.
      text+="\n\n"+compactSection(a,maxChars-reserve-text.length-2);
      emittedIds.push(a.id);
    } else {
      omittedIds.push(a.id);
    }
  }
  if(omittedIds.length) {
    const attention="\n\nATTENTION: "+omittedIds.length+" activated convention(s) omitted by budget (lower relevance first). "+
      "Their content has NOT been delivered or acknowledged. "+
      (blocking?"Read the remaining rules before retrying.":
        "This page does not block edits; consult canonical sources or continue for further guidance.")+
      (!emittedIds.length?" No complete convention fit the budget: use the full canonical source or enlarge context.":"");
    const hint=blocking?"\n\nRetrieve matching rules with: npm run atdd -- context --task <current task> --path <edited file> --operation <edit|create> --limit 100 --offset 0. Continue at each returned nextOffset until it is null.":"";
    const sources=blocking?omittedIds:[];
    const label="\n\nRemaining rules (inspect before retrying): ";
    let disclosure=attention;
    if(blocking){
      let listed="",listedCount=0;
      for(const [index,source] of sources.entries()){
        const candidate=listed+(listed?", ":"")+source;
        const more=index+1<sources.length?" [additional paths available through the retrieval command above]":"";
        if(text.length+attention.length+label.length+candidate.length+more.length+hint.length<=maxChars){
          listed=candidate;listedCount=index+1;
        }else break;
      }
      const more=listedCount<sources.length?" [additional paths available through the retrieval command above]":"";
      disclosure=attention+label+listed+more+hint;
    }else{
      const listed=" Omitted: "+omittedIds.join(", ")+".";
      if(text.length+disclosure.length+listed.length<=maxChars)disclosure+=listed;
    }
    if(text.length+disclosure.length>maxChars)
      disclosure="\n\nATTENTION: "+omittedIds.length+" activated convention(s) omitted. Retrieve them with `npm run atdd -- context --task <current task> --path <edited file> --operation <edit|create> --limit 100 --offset 0`; continue at nextOffset until null.";
    text+=disclosure;
  }
  return {text,emittedIds,omittedIds};
}
/** Backwards-compatible text renderer. State transitions must use
 * renderReasonedPage() instead; the text function cannot confirm delivery.
 */
export function renderReasoned(r:Reconciliation,ids?:readonly string[],maxChars=14_000):string {
  return renderReasonedPage(r,ids,maxChars).text;
}
