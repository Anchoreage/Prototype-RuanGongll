export const propMark=(page,index)=>page.locator('.version-editor .marked-original mark[data-number="p'+index+'"]');
export const labelKey=(page,label)=>page.locator('.label-group button[data-label="'+label+'"]');
export async function assignLabel(page,index,label){
  await propMark(page,index).click();
  await labelKey(page,label).click();
}
