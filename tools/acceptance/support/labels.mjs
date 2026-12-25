export const propMark=(page,index)=>page.locator('.version-editor .marked-original mark[data-number="p'+index+'"]');
export const labelKey=(page,label)=>page.locator('.label-group button[data-label="'+label+'"]');
export async function chooseLabel(page,label){
  const key=labelKey(page,label);
  await key.waitFor({state:'attached'});
  if(!await key.isVisible())await page.getByRole('button',{name:'更多标签',exact:true}).click();
  await key.click();
}
export async function assignLabel(page,index,label){
  await propMark(page,index).click();
  await chooseLabel(page,label);
}

// The unified answer editor labels native selections directly.
export async function markAnswer(page,{start,end},label='SF'){
  const paper=page.getByRole('region',{name:'标注原文'});
  await paper.evaluate((el,{start,end})=>{
    getSelection().setBaseAndExtent(el.firstChild,start,el.firstChild,end);
  },{start,end});
  await paper.dispatchEvent('mouseup');
  await paper.locator('[data-selection-preview]').waitFor();
  await chooseLabel(page,label);
}
