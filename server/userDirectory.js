// Read inside the assignment transaction so a stale picker cannot restore access.
export function activeUserIds(db) {
  return new Set(db.prepare('SELECT id FROM users WHERE disabled=0').all().map(row=>row.id));
}
