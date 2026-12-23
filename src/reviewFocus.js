// Only a change to the actual material invalidates an in-progress review.
// Calibration and other case metadata can advance the case revision separately.
export function reviewSessionKey(item,kind){
  const round=kind==='elements'?item.elementRound:item.annotationRound;
  return JSON.stringify([item.id,item.stage,item.sourceVersion,item.guide.version,round,
    item.annotatorIds.map(id=>[id,item[kind][id]?.version,item[kind][id]?.submitted])]);
}

// Table row IDs and display numbers belong to a particular comparison. Share
// semantic keys instead. A paired row can expose two different relations.
export function reviewFocus(row,side){
  const primary=row.node||row[side]||(row.reason && row.right)||row.left||row.right;
  const key=primary?.key||row.key;
  const title=row.title||primary?.expression||primary?.number||'p'+row.number;
  return {key,title,ranges:primary?.ranges||row.ranges};
}

export function containsFocus(row,focus){
  return row.left||row.right ? row.left?.key===focus.key || row.right?.key===focus.key : row.key===focus.key;
}
