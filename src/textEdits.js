// Runs of unedited text, in UTF-16 offsets. [start,end) in the current copy
// corresponds to [origin,origin+end-start) in the earlier copy.
export const initialRuns=text=>text ? [{start:0,end:text.length,origin:0}] : [];

// Cut offsets are UTF-16. Ignore whitespace at a gap's edges, but never
// move punctuation already assigned to either neighbouring span.
export function cutGaps(text,spans) {
  const gaps=[];
  for(let i=0;i<=spans.length;i++){
    const left=spans[i-1]?.end??0,right=spans[i]?.start??text.length;
    const part=text.slice(left,right);
    const value=part.trim();
    if(!value)continue;
    const start=left+part.indexOf(value);
    gaps.push({start,end:start+value.length,index:i,value});
  }
  return gaps;
}
const limit=r=>r.origin+r.end-r.start;

function append(out,start,end,origin) {
  if (end<=start) return;
  const prior=out.at(-1);
  if (prior && prior.end===start && limit(prior)===origin) prior.end=end;
  else out.push({start,end,origin});
}

export function inverseRuns(runs) {
  return runs.map(r=>({start:r.origin,end:limit(r),origin:r.start}));
}

// Compose current → previous with previous → original. A gap on either
// side represents a change and must never be silently bridged.
export function composeRuns(current,previous) {
  const out=[];
  let i=0;
  for (const r of current) {
    while (i<previous.length && previous[i].end<=r.origin) i++;
    for (let j=i;j<previous.length && previous[j].start<limit(r);j++) {
      const p=previous[j];
      const a=Math.max(p.start,r.origin), b=Math.min(p.end,limit(r));
      append(out,r.start+a-r.origin,r.start+b-r.origin,p.origin+a-p.start);
    }
  }
  return out;
}

// The caret distinguishes edits at the first and second occurrences of
// identical text. Bulk replacements preserve their common prefix and suffix.
export function replacement(before,after,caret) {
  const diff=after.length-before.length;
  if (Number.isInteger(caret) && caret>=0 && caret<=after.length) {
    const start=caret-Math.max(diff,0), end=caret-diff;
    if (start>=0 && end<=before.length && before.slice(0,start)===after.slice(0,start) &&
        before.slice(end)===after.slice(caret)) return {start,end,insert:after.slice(start,caret)};
  }
  let start=0, end=before.length;
  while (start<Math.min(before.length,after.length) && before[start]===after[start]) start++;
  while (end>start && end+diff>start && before[end-1]===after[end+diff-1]) end--;
  return {start,end,insert:after.slice(start,end+diff)};
}

// Keep complete clauses as anchors inside a bulk replacement. A repeated
// clause has no unambiguous source position. Map iteration preserves order.
function uniqueClauses(text) {
  const positions=new Map();
  for(const {0:clause,index} of text.matchAll(/[^。！？；，、：.!?;,:\n]+[。！？；，、：.!?;,:\n]*/gu)) {
    if(clause.trim())positions.set(clause,positions.has(clause)?-1:index);
  }
  return positions;
}

function replacementRuns(before,after,op) {
  const {start,end,insert}=op;
  if(end-start<2 || insert.length<2)return replayEdits(before,after,[op]);
  const old=uniqueClauses(before.slice(start,end));
  const anchors=[];
  let furthest=-1;
  for(const [clause,at] of uniqueClauses(insert)) {
    const origin=old.get(clause);
    if(at<0 || origin==null || origin<0)continue;
    // Discard both sides of any crossing (reordered text). Each anchor
    // enters and leaves the stack at most once, even for a reversed document.
    while(anchors.length && anchors.at(-1).origin>origin)anchors.pop();
    if(origin<furthest)continue;
    anchors.push({origin,at,length:clause.length});
    furthest=origin;
  }
  const runs=[];
  append(runs,0,start,0);
  for(const {origin,at,length} of anchors)append(runs,start+at,start+at+length,start+origin);
  append(runs,start+insert.length,after.length,end);
  return runs;
}

// Clearing the field leaves no current → saved runs to compose with. Treat a
// refill as one replacement of the last save, including a sequence of typed
// characters. Resume caret-aware incremental edits once the user edits inside
// the refill or pastes the new copy.
export function editTextDraft(before,draft,text,caret,pasted=false) {
  if (text===before) return {text,runs:initialRuns(before)};
  const refilling=!draft.text || (draft.refilling && text.startsWith(draft.text));
  const previous=refilling ? before : draft.text;
  const op=replacement(previous,text,refilling ? undefined : caret);
  const runs=replacementRuns(previous,text,op);
  return {text,runs:refilling ? runs : composeRuns(runs,draft.runs),
    refilling:refilling && !pasted};
}

// Represent only the net effect of editing, without saving intermediate
// keystrokes or composing-language input. Offsets refer to the last save.
export function editsForCopy(before,after,runs) {
  const edits=[];
  let a=0,b=0;
  for (const r of runs) {
    if (r.origin!==a || r.start!==b) edits.push({start:a,end:r.origin,insert:after.slice(b,r.start)});
    a=limit(r);b=r.end;
  }
  if (a!==before.length || b!==after.length) edits.push({start:a,end:before.length,insert:after.slice(b)});
  return edits;
}

// Replay against the server's saved text. Only unchanged substrings contribute
// mappings. Client-provided original offsets or scoring decisions are unused.
export function replayEdits(before,after,edits) {
  if (!Array.isArray(edits)) return null;
  const runs=[];
  let a=0,b=0;
  for (const edit of edits) {
    const {start,end,insert}=edit || {};
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start<a ||
        end<start || end>before.length || typeof insert!=='string') return null;
    const stop=b+start-a;
    if (stop>after.length || before.slice(a,start)!==after.slice(b,stop) || !after.startsWith(insert,stop)) return null;
    append(runs,b,stop,a);
    a=end;b=stop+insert.length;
  }
  if (before.slice(a)!==after.slice(b)) return null;
  append(runs,b,after.length,a);
  return runs;
}

export function transferSpans(props,runs) {
  let i=0;
  // Validated props and runs are both in original document order.
  return props.map(p=>{
    while (i<runs.length && runs[i].end<=p.start) i++;
    const r=runs[i];
    if (!r || p.start<r.start || p.end>r.end) return null;
    return {...p,start:r.origin+p.start-r.start,end:r.origin+p.end-r.start};
  });
}

export function transferVersion(version,runs) {
  const mapped=transferSpans(version.props,inverseRuns(runs));
  const rels=withoutDependents(version.rels,version.props.filter((_,i)=>!mapped[i]).map(p=>p.id));
  return {props:mapped.filter(Boolean),rels};
}

export function withoutDependents(rels,ids) {
  const removed=new Set(ids);
  const dependents=new Map();
  for (const r of rels) for (const id of [...r.sources,r.target]) {
    if (!dependents.has(id)) dependents.set(id,[]);
    dependents.get(id).push(r.id);
  }
  // Set iteration visits newly appended items, including nested relations.
  for (const id of removed) for (const parent of dependents.get(id) || []) removed.add(parent);
  return rels.filter(r=>!removed.has(r.id));
}

export function copyChanges(original,attempt,input){
  const before=attempt.text ?? original;
  const text=input.text===undefined ? before : input.text;
  const edits=input.textEdits===undefined ? [replacement(before,text)] : input.textEdits;
  const runs=replayEdits(before,text,edits);
  if(!runs)return null;
  if (text===original) return {};
  const previous=attempt.textRuns ?? initialRuns(original);
  return {text,textRuns:text===before ? previous : composeRuns(runs,previous)};
}
