// Runs of unedited text, in UTF-16 offsets. [start,end) in the current copy
// corresponds to [origin,origin+end-start) in the earlier copy.
export const initialRuns=text=>text ? [{start:0,end:text.length,origin:0}] : [];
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
  const removed=new Set(version.props.filter((_,i)=>!mapped[i]).map(p=>p.id));
  const dependents=new Map();
  for (const r of version.rels) for (const id of [...r.sources,r.target]) {
    if (!dependents.has(id)) dependents.set(id,[]);
    dependents.get(id).push(r.id);
  }
  // Set iteration visits newly appended items, including nested relations.
  for (const id of removed) for (const parent of dependents.get(id) || []) removed.add(parent);
  return {props:mapped.filter(Boolean),rels:version.rels.filter(r=>!removed.has(r.id))};
}
