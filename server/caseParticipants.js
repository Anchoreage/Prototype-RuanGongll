import {finalParticipants} from '../src/caseReference.js';

export function localFinal(db,ref) {
  const row=db.prepare('SELECT data FROM cases WHERE id=?').get(ref.caseId);
  if (!row) return null;
  const local=JSON.parse(row.data);
  return local.stage==='final' && local.final.version===ref.final.version && local.text===ref.text ? local : null;
}

// The export carries a flat list, never the previous answers. On this server
// follow matching old v1 references too, since those omitted the creator.
export function caseParticipants(db,c) {
  const members=new Set(), seen=new Set();
  let current=c;
  while (current) {
    if (current.final || current.supersededBy) {
      if (current.final) for (const id of finalParticipants(current)) members.add(id);
      if (current.creatorId) members.add(current.creatorId);
      for (const id of current.formerMemberIds || []) members.add(id);
      for (const id of current.annotatorIds || []) members.add(id);
      for (const id of current.reviewerIds ?? (current.reviewerId ? [current.reviewerId] : [])) members.add(id);
    }
    // Only a server-created two-way link can cross a text change. A
    // corrected case never inherits the old answer as a reference.
    const origin=current.sourceOrigin;
    if (origin) {
      if (seen.has(origin.caseId)) break;
      seen.add(origin.caseId);
      const row=db.prepare('SELECT data FROM cases WHERE id=?').get(origin.caseId);
      if (!row) break;
      const previous=JSON.parse(row.data);
      if (previous.supersededBy!==current.id || (previous.sourceVersion??1)!==origin.version) break;
      current=previous;
      continue;
    }
    const ref=current.reference;
    if (!ref || seen.has(ref.caseId)) break;
    seen.add(ref.caseId);
    if (!ref.anonymous) for (const id of finalParticipants(ref)) members.add(id);
    current=localFinal(db,ref);
  }
  return [...members];
}
