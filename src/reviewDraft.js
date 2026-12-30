import {verifyReview} from './reviewConsensus.js';

// Reviewers share a case revision, but each receives only their own draft.
// On a stale save, require the entire visible case (including that draft,
// team, calibration history and frozen inputs) to match except for revision.
export function sameReviewBase(item,latest,userId){
  if(item.stage!=='review' || latest.stage!=='review' || item.supersededBy || latest.supersededBy ||
     !item.reviewerIds?.includes(userId) || item.reviewerIds.length<2 || latest.revision<=item.revision)return false;
  return JSON.stringify({...item,revision:latest.revision})===JSON.stringify(latest);
}

// Both sides of a conflict use this reviewer's own choices. Reconstruct an
// itemized server draft from its saved decisions and the signed submissions.
export function reviewDraftPreview(item,draft,resolved){
  const {source,itemReview,customDraft,expertOpinion,reason,returnMode,targets,returnReason,locations}=draft;
  const index=item.annotatorIds.indexOf(source);
  const itemized=source==='itemized' && itemReview;
  const editing=source==='custom' && customDraft;
  const active=itemized?(resolved??verifyReview(item,itemReview,false).version):
    editing?customDraft:index>=0?item.annotations[source]:null;
  const author=index<26?String.fromCharCode(65+index):index+1;
  return {
    sourceLabel:itemized?'逐项裁定':editing?'重标稿':index>=0?'版本 '+author:'尚未选择定稿',
    props:active?.props,rels:active?.rels,relabelDraft:editing?undefined:customDraft,
    itemReview,sourceUserId:index>=0?source:null,
    expertOpinion,reason,returnMode,targets,returnReason,locations
  };
}
