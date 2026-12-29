import assert from 'node:assert/strict';
import {button,caseAction,field,promoteLead,runBrowserCheck} from './session.mjs';
import {glyph,practiceEditor} from './support/practice.mjs';
import {checkLayout,screenshot} from './support/layout.mjs';

// Work through one formal case with four independent sessions. Only the
// fixture is created through the API. All writing and review use the UI.
await runBrowserCheck(async({account,api,pageFor})=>{
  const owner=await account('科研负责人'),reviewer=await account('科研裁定者');
  const a=await account('独立标注甲'),b=await account('独立标注乙');
  await promoteLead(api,owner);
  const sentences=['原告已按约交货。','被告应支付货款。'];
  const text=sentences.join('');
  const spans=sentences.map(value=>({start:text.indexOf(value),end:text.indexOf(value)+value.length}));
  const {case:item}=await api('/cases',owner,{title:'买卖合同纠纷 · 独立标注',type:'普通裁判文书',
    text,purpose:'formal',annotatorIds:[a.id,b.id],reviewerId:reviewer.id});
  const hash='cases/'+item.id,path='/'+hash;
  const read=async actor=>(await api(path,actor)).case;
  const open=actor=>pageFor(actor,hash);
  const studio=p=>practiceEditor(p).studio;
  const option=async(p,name)=>{
    await button(studio(p),'案件选项').click();
    await button(p,name).click();
  };
  async function write(p,action,trigger){
    const [response]=await Promise.all([
      p.waitForResponse(r=>r.request().method()==='POST' && new URL(r.url()).pathname==='/api'+path+'/'+action),
      typeof trigger==='string'?caseAction(p,trigger):trigger()
    ]);
    const result=await response.json();
    assert.ok(response.ok(),action+' '+(result.error||response.status()));
    // Inspect the submitted payload, not just the server's normalized copy.
    const body=response.request().postDataJSON();
    if(action==='cuts'||action==='unify'){
      assert.equal(body.props,undefined);
      assert.equal(body.rels,undefined);
      for(const span of body.spans)assert.deepEqual(Object.keys(span).sort(),['end','start']);
    }
    if(action==='elements'){
      assert.equal(body.rels,undefined);
      assert.ok(body.props.every(p=>spans.some(s=>s.start===p.start && s.end===p.end)));
    }
    if(action==='annotations')assert.deepEqual(body.props,result.case.elements[actorFor.get(p).id].props);
    return result.case;
  }
  async function stage(p,allowed){
    await studio(p).waitFor();
    const editor=practiceEditor(p);
    const current=await editor.studio.getAttribute('data-mode');
    assert.ok(allowed.includes(current),'意外的工作视图 '+current);
    const tools={cut:['cut','adjust','cancel'],label:['SF','SM','GF','GM'],graph:['S','A','J','M','I']};
    for(const [name,codes] of Object.entries(tools))if(!allowed.includes(name)){
      assert.equal(await editor.mode(name).count(),0,'禁止切换至 '+name);
      for(const code of codes)assert.equal(await editor.studio.locator('[data-tool="'+code+'"]').count(),0,'禁止工具 '+code);
    }
    if(current!=='graph')assert.equal(await editor.prose.textContent(),text);
    return editor;
  }
  async function idle(p,where){
    await p.getByText(where,{exact:true}).first().waitFor();
    assert.equal(await studio(p).count(),0,'等待与已提交页面不再挂载编辑器');
  }
  async function inspect(p,name){
    // Allow the navigation rail to finish collapsing after returning from the list.
    await p.evaluate(()=>Promise.allSettled(document.getAnimations()
      .filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a=>a.finished)));
    await checkLayout(p,name);
    await screenshot(p,name);
  }
  async function savedPrivately(actor,other,kind){
    const mine=(await read(actor))[kind][actor.id];
    assert.equal(mine.submitted,false);
    for(const who of [other,reviewer,owner])assert.equal((await read(who))[kind][actor.id],undefined,kind+' 草稿仅本人可见');
  }
  async function pinOldTab(p,tab){
    const actor=actorFor.get(p),c=await read(actor);
    const record=['case',c.id,c.stage,c.round,c.elementRound||1,c.annotationRound||1].join(':');
    const key='practice-position-v1:'+encodeURIComponent(actor.id)+':'+encodeURIComponent(record);
    await p.addInitScript(({key,tab})=>localStorage.setItem(key,JSON.stringify({tab,focusId:'old-id'})),{key,tab});
    await p.reload();
    await studio(p).waitFor();
    const restored=await p.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
    assert.equal(restored.tab,{cut:'cut',elements:'proposition',annotate:'relation'}[c.stage]);
    assert.equal(restored.focusId,null);
  }
  const [x,y,t,lead]=await Promise.all([open(a),open(b),open(reviewer),open(owner)]);
  const actorFor=new Map([[x,a],[y,b]]);
  const authors=[[x,a,b],[y,b,a]];
  await idle(t,'审查切割结果');
  await idle(lead,'等待标注员提交切割');
  const clickRange=async(p,{start,end})=>{
    const {prose}=practiceEditor(p);
    for(const i of [start,end-2])await p.mouse.click(...await glyph(prose,i));
  };
  const handIn=async(p,action,name)=>{
    const next=await write(p,action,name);
    await studio(p).waitFor({state:'detached'});
    const actor=actorFor.get(p);
    assert.equal(next[action][actor.id].submitted,true);
    assert.deepEqual(Object.keys(next[action]),[actor.id],'标注员只能看到自己的版本');
    return next;
  };
  await pinOldTab(x,'relation');
  const cut=await stage(x,['cut']);
  await x.keyboard.press('1');
  assert.equal(await cut.tool('cut').getAttribute('aria-pressed'),'true');
  for(const span of spans)await clickRange(x,span);
  assert.deepEqual(await cut.marks.allTextContents(),sentences);
  await x.keyboard.press('Control+z');
  assert.equal(await cut.marks.count(),1);
  await x.keyboard.press('Control+Shift+z');
  const savedCut=await write(x,'cuts',()=>option(x,'保存切割草稿'));
  assert.deepEqual(savedCut.cuts[a.id].spans,spans);
  await savedPrivately(a,b,'cuts');
  await option(x,'返回案件列表');
  await x.locator('[data-open-case="'+item.id+'"]').first().click();
  await stage(x,['cut']);
  assert.deepEqual(await cut.marks.allTextContents(),sentences);
  await inspect(x,'科研独立切割');
  assert.equal((await handIn(x,'cuts','提交独立切割')).stage,'cut');
  await y.reload();
  await stage(y,['cut']);
  assert.equal(await practiceEditor(y).marks.count(),0);
  await clickRange(y,{start:0,end:text.length});
  assert.equal((await handIn(y,'cuts','提交独立切割')).stage,'unify');
  await t.reload();
  await idle(t,'审查切割结果');
  assert.equal(await button(t,'采用标注员 A 的切割').count(),0,'未达一致性阈值，不能统一边界');
  assert.equal(await button(t,'确认统一边界').count(),0);
  await field(t,'边界审查意见').fill('请核对两句间的分界。');
  const returned=await write(t,'return-cuts','退回切割并反馈');
  assert.equal(returned.round,2);
  for(const [p] of authors){
    await p.reload();
    const edit=await stage(p,['cut']);
    if(p===y){
      await edit.choose('cancel');
      await edit.marks.first().click();
      assert.equal(await edit.marks.count(),0);
      await edit.choose('cut');
      for(const span of spans)await clickRange(p,span);
    }
    assert.deepEqual(await edit.marks.allTextContents(),sentences);
    await handIn(p,'cuts','提交独立切割');
  }
  await t.reload();
  await button(t,'采用标注员 A 的切割').click();
  const unified=await stage(t,['cut']);
  assert.deepEqual(await unified.marks.allTextContents(),sentences);
  await unified.choose('cancel');
  await unified.marks.first().click();
  assert.ok(await button(t,'确认统一边界').isDisabled(),'存在未切割原文时不能确认统一边界');
  await button(unified.studio,'边界选项').click();
  await button(unified.studio,'按标点预分句').click();
  assert.deepEqual(await unified.marks.allTextContents(),sentences);
  await field(t,'边界审查意见').fill('双方均已按句切割。');
  const decision=await write(t,'unify','确认统一边界');
  assert.deepEqual(decision.unified,spans);
  assert.equal(decision.stage,'elements');
  console.log('PASS  负责人和裁定者不能替人切割，独立切割只传边界，未达阈值退回后再统一');

  for(const [p,actor,other] of authors){
    await pinOldTab(p,'relation');
    const edit=await stage(p,['label']);
    assert.deepEqual(await edit.marks.allTextContents(),sentences);
    assert.deepEqual(await edit.marks.evaluateAll(ms=>ms.map(m=>m.dataset.label)),['','']);
    await p.keyboard.press(p===x?'3':'1');
    await edit.marks.first().click();
    const partial=await write(p,'elements',()=>p.keyboard.press('Control+s'));
    assert.equal(partial.elements[actor.id].props.length,1);
    await savedPrivately(actor,other,'elements');
    await p.reload();
    await stage(p,['label']);
    assert.equal(await edit.marks.first().getAttribute('data-label'),p===x?'GF':'SF');
    await button(p,'提交要素标注').click();
    assert.match(await edit.studio.getByRole('alert').innerText(),/p2/);
    assert.equal(await p.getByRole('dialog').count(),0,'要素未标全不能提交');
    await edit.choose('SM');
    await edit.marks.last().click();
    if(p===x)await inspect(p,'科研独立要素');
    await handIn(p,'elements','提交要素标注');
  }
  await t.reload();
  await button(t,'定位要素 p1').click();
  assert.equal(await studio(t).count(),0,'要素复核只对照，不替标注员改稿');
  await field(t,'退回标注员 A').check();
  await field(t,'要素复核意见').fill('请根据案件事实重新判断第一句。');
  const previous=(await read(b)).elements[b.id];
  await write(t,'return-elements','退回要素并反馈');
  await y.reload();
  await idle(y,'你的要素已提交');
  assert.deepEqual((await read(b)).elements[b.id],previous);
  assert.deepEqual((await read(b)).elementHistory,[]);
  await x.reload();
  const corrected=await stage(x,['label']);
  await option(x,'定位 p1');
  assert.equal(await corrected.marks.first().getAttribute('aria-current'),'true');
  await corrected.choose('SF');
  await corrected.marks.first().click();
  assert.equal((await handIn(x,'elements','提交要素标注')).stage,'elementReview');
  await t.reload();
  await t.getByRole('table',{name:'返工前后对照'}).waitFor();
  const approved=await write(t,'approve-elements','确认要素，进入关系标注');
  assert.equal(approved.stage,'annotate');
  console.log('PASS  要素仅可在统一边界内标注，退回仅解锁指定作者，复核定位与返工对照有效');

  for(const [p,actor,other] of authors){
    await pinOldTab(p,'proposition');
    const edit=await stage(p,['graph']);
    const [from,to]=p===x?['p2','p1']:['p1','p2'];
    await edit.choose('S');
    await p.keyboard.press('4');
    assert.equal(await edit.tool('S').getAttribute('aria-pressed'),'true');
    await edit.node(from).click();
    await edit.row(1).click();
    assert.equal(await edit.node(from).getAttribute('aria-pressed'),'true','定位应保留起点');
    const submit=button(p,'提交独立标注');
    if(await submit.isEnabled())await submit.click();
    assert.equal(await p.getByRole('dialog').count(),0,'未完成连线禁止提交');
    await edit.node(to).click();
    assert.equal(await edit.node('r1').getAttribute('aria-description'),'S('+from+', '+to+')');
    await write(p,'annotations',()=>option(p,'保存标注草稿'));
    await savedPrivately(actor,other,'annotations');
    await p.reload();
    await stage(p,['graph']);
    await edit.node('r1').waitFor();
    if(p===x)await inspect(p,'科研独立关系');
    await handIn(p,'annotations','提交独立标注');
  }
  await t.reload();
  await button(t,'查看 S(p2, p1) 详情').click();
  await button(t.locator('.rv-decide'),'退回修正').click();
  await field(t,'退回标注员 A 的关系稿').check();
  await field(t,'裁定理由').fill('请核对支持方向。');
  const locked=(await read(b)).annotations[b.id];
  await write(t,'return-annotations','退回关系并反馈');
  await y.reload();
  await idle(y,'你的标注已提交');
  assert.deepEqual((await read(b)).annotations[b.id],locked);
  assert.deepEqual((await read(b)).annotationHistory,[]);
  await x.reload();
  const graph=await stage(x,['graph']);
  await option(x,'定位 r1');
  await graph.studio.locator('.aw-links [aria-current]').waitFor();
  await graph.choose('erase');
  await graph.node('r1').click();
  await graph.choose('S');
  await graph.node('p1').click();
  await graph.node('p2').click();
  assert.equal((await handIn(x,'annotations','提交独立标注')).stage,'review');
  console.log('PASS  关系稿始终保留已复核的本人要素和编号，退回仅解锁指定关系稿');

  await t.reload();
  await t.getByRole('table',{name:'返工前后对照'}).waitFor();
  await button(t,'以此版本重标').first().click();
  const custom=await stage(t,['label','graph']);
  await custom.mode('label').click();
  await custom.choose('GF');
  await custom.marks.first().click();
  await t.keyboard.press('Control+z');
  assert.equal(await custom.marks.first().getAttribute('data-label'),'SF');
  await custom.mode('graph').click();
  await custom.node('r1').waitFor();
  await field(t,'裁定理由').fill('已复核要素及支持方向。');
  await write(t,'save-review-draft',()=>t.keyboard.press('Control+s'));
  assert.equal((await read(a)).reviewDraft,undefined);
  assert.equal((await read(owner)).reviewDraft,undefined);
  await t.reload();
  await stage(t,['label','graph']);
  await custom.mode('graph').click();
  await custom.node('r1').waitFor();
  await button(t,'查看重标稿').click();
  await inspect(t,'科研自由重标');
  const panel=await custom.studio.boundingBox();
  const bar=await t.locator('.rv-workbar').boundingBox();
  const actions=await t.locator('.rv-panel>.rv-footer').boundingBox();
  assert.ok(panel.y>=bar.y+bar.height-1 && panel.y+panel.height<=actions.y+1,
    '切换到重标稿后编辑工具和状态栏均应位于裁定栏之间');
  const final=await write(t,'finalize','确认定稿并锁定');
  assert.equal(final.stage,'final');
  assert.equal(final.final.choice,'relabel');
  assert.deepEqual(final.final.props,approved.elements[a.id].props);
  assert.equal(final.final.rels[0].target,final.final.props[1].id);
  await idle(t,'定稿与导出');
  await x.reload();
  await idle(x,'定稿与导出');
  await x.getByRole('table',{name:'我的提交与定稿对照'}).waitFor();
  console.log('PASS  裁定者重标仅可编辑要素和关系，裁定草稿隔离，定稿后切换只读对照');
});
