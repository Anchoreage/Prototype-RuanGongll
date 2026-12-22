export const purposeNames={
  formal:'正式标注',
  'team-pilot':'团队试标',
  'solo-pilot':'单人试标'
};

export function purposeError(purpose,count){
  if(!Object.hasOwn(purposeNames,purpose))return '请选择有效的标注用途。';
  if(purpose==='solo-pilot')return count===1?null:'单人试标只能分派一名标注员。';
  return count>=2?null:purposeNames[purpose]+'至少需要两名独立标注员。';
}

// A trial records disagreements even below the threshold. Every unified
// boundary still needs a reviewer and complete coverage of the original.
export function canUnify(item){
  return item.annotatorIds.length===1 || item.purpose==='team-pilot' || item.agreement>0.8;
}
