import {finalParticipants} from '../src/caseReference.js';

// The export carries a flat list, never the previous answers. On this server
// follow matching old v1 references too, since those omitted the creator.
export function caseParticipants(db,c) {
  const members=new Set(), seen=new Set();
  let current=c;
  while (current) {
    if (current.final) {
      for (const id of finalParticipants(current)) members.add(id);
      for (const id of current.annotatorIds || []) members.add(id);
      for (const id of current.formerMemberIds || []) members.add(id);
    }
    const ref=current.reference;
    if (!ref || seen.has(ref.caseId)) break;
    seen.add(ref.caseId);
    for (const id of finalParticipants(ref)) members.add(id);
    const row=db.prepare('SELECT data FROM cases WHERE id=?').get(ref.caseId);
    if (!row) break;
    const local=JSON.parse(row.data);
    if (local.stage!=='final' || local.final.version!==ref.final.version || local.text!==ref.text) break;
    current=local;
  }
  return [...members];
}
