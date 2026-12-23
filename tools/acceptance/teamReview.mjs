import assert from 'node:assert/strict';
import {runBrowserCheck,promoteLead,button,field} from './session.mjs';
import {GUIDE_EXAMPLE as sample} from '../../src/data.js';
import {observeLayout,checkLayout,screenshot,settled} from './support/layout.mjs';

await runBrowserCheck(async({api,account,pageFor,base})=>{
  const owner=await account('全员裁定测试'),authors=[];
  await promoteLead(api,owner);
  for(let i=0;i<12;i++)authors.push(await account('全员标注'+i));
  let item=(await api('/cases',owner,{title:'劳务合同纠纷 · 多人审查',type:'普通裁判文书',text:sample.text,
    annotatorIds:authors.map(a=>a.id),reviewerId:owner.id})).case;
  const path='/cases/'+item.id;
  console.log(base+'/#'+path.slice(1));
  const post=async(actor,action,body)=>{
    item=(await api(path+'/'+action,actor,{...body,revision:item.revision})).case;
  };
  const spans=sample.props.map(({start,end})=>({start,end}));
  for(const a of authors)await post(a,'cuts',{spans,submit:true});
  await post(owner,'unify',{spans});
  const versions=authors.map((a,i)=>({
    props:sample.props.map((p,j)=>j===1?{...p,label:i===11?'IS':i>8?'GF':'SF'}:p),
    rels:i===11?sample.rels.slice(0,1):[]
  }));
  for(const [i,a] of authors.entries())await post(a,'elements',{props:versions[i].props,submit:true});
  await post(owner,'approve-elements',{});
  for(const [i,a] of authors.entries())await post(a,'annotations',{...versions[i],submit:true});
  for(const width of [1365,390,320]){
    const p=await pageFor(owner,path.slice(1),{mobile:width<600});
    const queue=p.locator('.rv-queue');
    await queue.waitFor();
    await observeLayout(p);
    await p.setViewportSize({width,height:width===320?640:width===390?844:920});
    await p.reload();
    await queue.waitFor();
    await screenshot(p,'对照'+width);
    await checkLayout(p,'全员对照'+width);
    await queue.evaluate(el=>el.scrollTop=el.scrollHeight);
    const offset=await queue.evaluate(el=>el.scrollTop);
    await queue.getByRole('button',{name:/查看 J/}).click();
    await button(p,'返回对照').click();
    assert.equal(await queue.evaluate(el=>el.scrollTop),offset);
    await button(p,'只看待裁 2').click();
    assert.equal(await queue.locator('tbody tr').count(),2);
    await button(p,'查看 p2 详情').click();
    const roll=p.locator('.rv-roll'),op=p.locator('.rv-decide');
    assert.deepEqual(await p.locator('.rv-counts span').allTextContents(),['SF · 9','GF · 2','IS · 1']);
    assert.equal(await roll.locator('.rv-person').count(),12);
    assert.equal(await p.locator('.rv-options [aria-pressed=true]').count(),0);
    const before=await op.boundingBox();
    await screenshot(p,'裁定'+width);
    assert.ok(await roll.evaluate(el=>{el.scrollTop=el.scrollHeight;return el.scrollTop>0;}));
    await settled(p);
    assert.deepEqual(await op.boundingBox(),before);
    if(width<600)await roll.scrollIntoViewIfNeeded();
    await screenshot(p,'记录'+width);
    await roll.locator('summary').first().click();
    assert.ok(await roll.getByText('标注员 A').isHidden());
    await field(p,'另选标签').selectOption('GM-L');
    await p.getByText('全员待裁 1 项').waitFor();
    await button(p,'撤销上次采纳').click();
    await p.getByText('全员待裁 2 项').waitFor();
    await op.getByRole('button',{name:/^IS/}).click();
    await button(p,'下一待裁项').click();
    await button(p,'查看局部论证图').click();
    await p.locator('.rv-source img').waitFor();
    await screenshot(p,'关系'+width);
    await op.getByRole('button',{name:/^采纳此关系/}).click();
    await button(p,'查看裁定结果').click();
    await button(p,'查看全部条目').click();
    assert.equal(await field(p,'右侧版本').inputValue(),authors[1].id);
    assert.equal(await queue.locator('[data-state=已裁]').count(),2);
    await checkLayout(p,'分组、滚动、换项与撤销'+width);
    await p.close();
  }
});
