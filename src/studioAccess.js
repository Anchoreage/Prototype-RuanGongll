// The host selects a scope from the current server stage, never from a
// browser preference. Old cases and reviewer drafts share fixed boundaries.
const scopes={
  full:['cut','label','graph'],
  cut:['cut'],
  elements:['label'],
  relations:['graph'],
  fixed:['label','graph']
};

export const studioViews=scope=>scopes[scope];
export const viewForTab={cut:'cut',proposition:'label',relation:'graph'};
export const tabForView={cut:'cut',label:'proposition',graph:'relation'};

export function restoreTab(tab,scope){
  const views=studioViews(scope);
  return views.includes(viewForTab[tab])?tab:tabForView[views[0]];
}

const cuts=new Set(['add','adjust','divide','split','merge','remove']);
export function paperEditAllowed(scope,mode,kind){
  if(!studioViews(scope).includes(mode))return false;
  return mode==='label'?kind==='labels':mode==='cut' && cuts.has(kind);
}
