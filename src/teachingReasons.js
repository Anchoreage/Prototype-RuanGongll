// The graph history can bring a removed node back after a save. Keep its
// last note in this candidate's editor, outside the active save payload.
export function removedReasons(version,candidate,edits){
  const active=new Set([...version.props,...version.rels].map(node=>node.id));
  const notes={...candidate.elementReasons,...candidate.relationReasons,...edits};
  return Object.fromEntries(Object.entries(notes).filter(([id,note])=>!active.has(id) && note.trim()));
}

export function candidateReasons(version,candidate,edits){
  function collect(nodes,saved){
    const entries=nodes.map(({id})=>[id,(edits[id]??saved?.[id]??'').trim()]);
    return Object.fromEntries(entries.filter(([,note])=>note));
  }
  return {
    elementReasons:collect(version.props,candidate.elementReasons),
    relationReasons:collect(version.rels,candidate.relationReasons)
  };
}

// A comparison can fold several overlapping I rows into one. The numbers
// belong to the pinned reference, even when the answer uses a single row.
export function feedbackReasons({final,elementReasons,relationReasons},feedback){
  const notes={...elementReasons};
  if(!relationReasons)return notes;
  for(const {expected} of feedback.relations){
    if(!expected)continue;
    const group=expected.number.split('、').map(number=>{
      const relation=final.rels[Number(number.slice(1))-1];
      return relationReasons[relation.id];
    }).filter(Boolean);
    if(group.length)notes[expected.id]=group.join('\n');
  }
  return notes;
}
