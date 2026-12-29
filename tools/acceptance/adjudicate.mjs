import assert from 'node:assert/strict';
import {practiceEditor} from './support/practice.mjs';
import {button,field,captureEvidence,runBrowserCheck,caseAction,promoteLead,login,currentIdentity} from './session.mjs';

await runBrowserCheck(async ({account,api,pageFor})=>{
  const teacher=await account('裁定复核'),a=await account('审查甲'),b=await account('审查乙'),c=await account('审查丙');
  await promoteLead(api,teacher);
  const authors=[a,b,c];
  const texts=['甲乙双方已签字。','双方已实际履行。','故本案合同成立。',
    ['甲主张合同未成立。','甲称签名仅供登记。','乙提交了交货单。','交货单载明收货时间。','甲在收货栏签字。','甲未举证证明另有约定。'].join('\n')];
  const text=texts.join('\n');
  const spans=texts.map(s=>({start:text.indexOf(s),end:text.indexOf(s)+s.length}));
  const directed=(id,type,start,target)=>({id,type,sources:[start],target});
  const props=(prefix,labels)=>spans.map((span,i)=>({...span,id:prefix+(i+1),label:labels[i]}));
  const versions=[
    {props:props('a',['SF','SF','SM','SM']),rels:[directed('x','S','a1','a2'),directed('y','S','a1','a3')]},
    {props:props('b',['GF','SF','SM','SM']),rels:[
      directed('x','S','b2','b1'),{id:'y',type:'J',sources:['b2','b1'],target:null},
      directed('z','S','y','b3'),directed('t','A','b4','z')]},
    {props:props('c',['SF','IS','SM','SM']),rels:[]}
  ];
  let item=(await api('/cases',teacher,{title:'合同成立争议 · 三稿裁定',type:'普通裁判文书',text,
    reviewerIds:[teacher.id],annotatorIds:authors.map(user=>user.id)})).case;
  const path='/cases/'+item.id;
  async function action(actor,name,input) {
    item=(await api(path+'/'+name,actor,{...input,revision:item.revision})).case;
  }
  for(const actor of authors)await action(actor,'cuts',{spans,submit:true});
  await action(teacher,'unify',{spans});
  for(const [i,actor] of authors.entries())await action(actor,'elements',{props:versions[i].props,submit:true});
  await action(teacher,'approve-elements',{});
  for(const [i,actor] of authors.entries())await action(actor,'annotations',{...versions[i],submit:true});
  assert.equal(item.stage,'review');
  const page=await pageFor(teacher,'cases');
  async function post(name,action) {
    const [response]=await Promise.all([
      page.waitForResponse(r=>r.request().method()==='POST' && new URL(r.url()).pathname==='/api'+path+'/'+action),
      caseAction(page,name)
    ]);
    const result=await response.json();
    assert.ok(response.ok(),name+' '+(result.error||response.status()));
    item=result.case;
  }
  await page.locator('[data-open-case="'+item.id+'"]').first().click();
  const queue=page.getByRole('table',{name:'全员独立稿对照'});
  const open=async title=>button(page,'查看 '+title+' 详情').click();
  const back=async()=>button(page,'返回对照').click();
  const pair=async()=>button(page,'两稿细查').click();
  const all=async()=>button(page,'全员裁定').click();
  const table=page.getByRole('table',{name:'独立提交对照'});
  await queue.waitFor();
  const original=page.getByRole('region',{name:'差异原文定位'});
  async function checkVisibleLines(where) {
    const result=await original.evaluate(async box=>{
      await document.fonts.ready;
      const rect=box.getBoundingClientRect();
      const top=rect.top+box.clientTop,bottom=top+box.clientHeight;
      const height=parseFloat(getComputedStyle(box).lineHeight);
      const walker=document.createTreeWalker(box,NodeFilter.SHOW_TEXT);
      const range=document.createRange(),lines=new Set(),clipped=[];
      while(walker.nextNode()){
        range.selectNodeContents(walker.currentNode);
        for(const r of range.getClientRects()){
          if(!r.width || r.bottom<=top || r.top>=bottom)continue;
          if(r.top<top-1 || r.bottom>bottom+1)clipped.push([r.top-top,r.bottom-top]);
          lines.add(Math.floor(((r.top+r.bottom)/2-top)/height));
        }
      }
      return {lines:[...lines],clipped};
    });
    assert.deepEqual(result,{lines:[0,1,2,3,4],clipped:[]},where+' 原文定位应显示完整五行');
  }
  await page.setViewportSize({width:1280,height:800});
  await page.reload();
  await open('p1');
  await page.locator('html[data-theme="legaltech"] .rv-original').waitFor();
  await checkVisibleLines('1280 宽首屏');
  await original.evaluate(box=>{box.scrollTop=1.5*parseFloat(getComputedStyle(box).lineHeight);});
  await page.waitForFunction(()=>{
    const box=document.querySelector('.rv-original');
    const n=box.scrollTop/parseFloat(getComputedStyle(box).lineHeight);
    return n>0 && Math.abs(n-Math.round(n))<.04;
  });
  await checkVisibleLines('手动滚动停止后');
  await back();await open('p4');
  await checkVisibleLines('定位长片段后');
  await captureEvidence(page.locator('.rv-original-frame'),'裁定原文定位');
  await original.evaluate(box=>{box.scrollTop=box.scrollHeight;});
  await checkVisibleLines('末行');
  await page.setViewportSize({width:1365,height:920});
  await page.reload();
  await queue.waitFor();
  await open('p1');
  await checkVisibleLines('现代法科首屏');
  await back();
  const sendBack=button(page.locator('.rv-return'),'退回关系并反馈');
  assert.equal(await sendBack.count(),0);
  const selected=table.locator('tr[aria-current=true]');
  await field(page,'右侧版本').selectOption(c.id);
  await button(page,'只看待裁 8').click();
  assert.equal(await queue.locator('tbody tr').count(),8);
  await queue.getByRole('button',{name:/查看 A\(p4,/}).click();
  assert.deepEqual(await page.locator('.rv-counts span').allTextContents(),['未标此关系 · 2','标有此关系 · 1']);
  await button(page,'查看局部论证图').click();
  await page.locator('.rv-source img').waitFor();
  await back();
  assert.equal(await field(page,'右侧版本').inputValue(),c.id,'查看第三人独有的对象仍保留对照组合');
  await pair();
  assert.equal(await selected.count(),0,'所选关系缺失时不能回落到第一行');
  await page.getByText(/当前对照未包含/).waitFor();
  await field(page,'右侧版本').selectOption(b.id);
  assert.equal(await selected.locator('b').innerText(),'r4');
  await field(page,'右侧版本').selectOption(c.id);
  await button(page,'退回修正').click();
  for(const id of ['B','C'])await field(page,'退回标注员 '+id+' 的关系稿').check();
  assert.deepEqual(await page.locator('.return-locations small').allTextContents().then(rows=>rows.map(x=>x.split(' · ').at(-1))),
    ['r4','p4、p1、p2、p3']);
  await page.getByRole('button',{name:/移除定位 A/}).click();
  assert.equal(await page.locator('.return-locations small').count(),0);
  for(const id of ['B','C'])await field(page,'退回标注员 '+id+' 的关系稿').uncheck();
  await button(page,'定稿提交').click();
  await field(page,'右侧版本').selectOption(b.id);
  await field(page,'只看差异').check();
  await all();
  await open('p2');
  await captureEvidence(page.locator('.review-choices'),'review-choice-desktop');
  await back();
  assert.equal(await button(page,'只看待裁 8').getAttribute('aria-pressed'),'true');
  await pair();
  assert.ok(!await field(page,'只看差异').isChecked(),'两稿一致的全员争议项也应可见');
  assert.equal(await selected.locator('b').innerText(),'p2');
  await button(page,'互换左右版本').click();
  assert.equal(await selected.locator('b').innerText(),'p2');
  await button(page,'互换左右版本').click();
  await button(page,'定位 p1 标签不同').click();
  await all();
  assert.equal(await queue.locator('tr[aria-current] th b').innerText(),'p1');
  await open('p2');await back();
  await field(page,'裁定理由').fill('定稿理由不应发送给被退回的标注员。');
  await button(page,'退回修正').click();
  assert.ok(await sendBack.isVisible());
  await button(page,'移除定位 p2').waitFor();
  await page.setViewportSize({width:390,height:844});
  await captureEvidence(page.locator('.rv-return'),'review-location-phone');
  await page.setViewportSize({width:1365,height:920});
  assert.ok(await sendBack.isDisabled());
  await field(page,'退回标注员 C 的关系稿').check();
  assert.equal(await field(page,'裁定理由').inputValue(),'');
  assert.equal(await button(page,'确认定稿并锁定').count(),0);
  assert.ok(await button(page,'退回关系并反馈').isDisabled());
  await field(page,'裁定理由').fill('请复查没有关系的理由。');
  await field(page,'退回标注员 C 的关系稿').uncheck();
  assert.ok(await sendBack.isDisabled());
  await button(page,'定稿提交').click();
  assert.equal(await field(page,'裁定理由').inputValue(),'定稿理由不应发送给被退回的标注员。');
  await button(page,'退回修正').click();
  await field(page,'退回标注员 C 的关系稿').check();
  assert.equal(await field(page,'裁定理由').inputValue(),'请复查没有关系的理由。');
  await post('退回关系并反馈','return-annotations');
  assert.deepEqual(item.annotationHistory.at(-1).anchors[c.id].map(anchor=>anchor.id),['c2']);
  assert.equal(item.annotations[a.id].submitted,true);
  assert.equal(item.annotations[b.id].submitted,true);
  assert.equal(item.stage,'annotate');
  await action(c,'annotations',{...versions[2],submit:true});
  await button(page,'刷新案件').click();
  await page.getByRole('table',{name:'返工前后对照'}).waitFor();
  await page.getByText('退回未改',{exact:true}).first().waitFor();
  assert.equal(await page.locator('.rv-table tr[aria-current=true] b').innerText(),'p2');
  await captureEvidence(page.locator('body'),'review-recheck');
  await button(page,'全部对照').click();
  await pair();
  await table.waitFor();

  assert.equal(await selected.locator('b').innerText(),'p2');
  await field(page,'右侧版本').selectOption(c.id);
  await button(page,'采纳版本 C 的 p2').click();
  await all();await button(page,'只看待裁 7').waitFor();await pair();
  assert.ok(await button(page,'确认定稿并锁定').isDisabled());
  await button(page,'撤销上次采纳').click();
  assert.equal(await page.locator('.rv-editor').count(),0);
  await field(page,'右侧版本').selectOption(b.id);
  await button(page,'互换左右版本').click();
  assert.equal(await field(page,'左侧版本').inputValue(),b.id);
  await button(page,'互换左右版本').click();
  await field(page,'只看差异').check();
  assert.equal(await table.locator('tbody tr').count(),6);
  const adoptA=button(page,'采用版本 A');
  const styleKey=btn=>btn.evaluate(async el=>{
    await Promise.allSettled(el.getAnimations().map(animation=>animation.finished));
    const style=getComputedStyle(el);
    return [style.backgroundColor,style.backgroundImage,style.color];
  });
  const initial=await styleKey(adoptA);
  assert.notDeepEqual(initial,await styleKey(button(page,'以此版本重标').first()),'采用和重标操作需要区分');
  await button(page,'以此版本重标').first().click();
  const editor=page.locator('.rv-editor');
  const {studio,mode,choose,marks,node}=practiceEditor(editor);
  const undo=button(editor,'撤销'),redo=button(editor,'重做');
  const firstLabel=()=>marks.first().getAttribute('data-label');
  assert.equal(await studio.getAttribute('data-scope'),'fixed');
  assert.equal(await mode('cut').count(),0);
  assert.ok(await undo.isDisabled());
  await button(page,'采纳版本 A 的 p1').click();
  assert.ok(await undo.isDisabled(),'重复采纳不应占用重标历史');
  await button(page,'采纳版本 B 的 p1').click();
  assert.ok(await undo.isEnabled());
  assert.equal(await firstLabel(),'GF');
  await choose('SF');
  await marks.first().click();
  assert.equal(await firstLabel(),'SF');
  await undo.click();
  assert.equal(await firstLabel(),'GF');
  await undo.click();
  assert.ok(await undo.isDisabled());
  await redo.click();
  assert.equal(await firstLabel(),'GF');
  await redo.click();
  assert.equal(await firstLabel(),'SF');
  await mode('graph').click();
  const relation=node('r2');
  await choose('select');
  await relation.click();
  await button(editor,'移除选中的关系').click();
  assert.equal(await relation.count(),0);
  await page.keyboard.press('Control+z');
  await relation.waitFor();
  await captureEvidence(editor,'review-edit-desktop');
  await page.setViewportSize({width:390,height:844});
  assert.ok(await editor.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await editor.evaluate(el=>el.scrollIntoView({block:'center'}));
  await captureEvidence(editor,'review-edit-phone');
  await page.setViewportSize({width:1365,height:920});
  await relation.waitFor();
  await undo.focus();
  await page.keyboard.press('Control+Shift+z');
  assert.equal(await relation.count(),0);
  await button(page,'退回修正').click();
  await button(page,'退回修正').focus();
  await page.keyboard.press('Control+z');
  await button(page,'定稿提交').click();
  await node('r1').waitFor();
  assert.equal(await relation.count(),0,'退回时不能撤销隐藏的重标稿');
  await adoptA.click();
  await adoptA.focus();
  await page.keyboard.press('Control+z');
  await button(page,'继续编辑重标稿').click();
  await node('r1').waitFor();
  assert.equal(await relation.count(),0,'整稿裁定时不能撤销隐藏的重标稿');
  await undo.click();
  await relation.waitFor();
  await studio.locator('.aw-links button[data-number="r2"]').click();
  assert.equal(await relation.getAttribute('aria-description'),'S(p1, p3)');
  assert.deepEqual(await studio.locator('.aw-link-title span').allTextContents(),['r2','p1 → p3']);
  page.once('dialog',dialog=>dialog.accept());
  await button(page,'以此版本重标').first().click();
  assert.ok(await undo.isDisabled() && await redo.isDisabled(),'重新开始不能恢复另一稿的历史');
  await choose('S');
  await field(page,'裁定理由').fill('检查未完成的图上操作。');
  await node('p1').click();
  await button(page,'确认定稿并锁定').click();
  await page.getByText('请先完成或取消正在编辑的关系。').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await studio.locator('[data-unfinished-relation]').count(),0);
  await adoptA.click();
  assert.equal(await adoptA.getAttribute('aria-pressed'),'true');
  assert.notDeepEqual(initial,await styleKey(adoptA),'选中版本后需要显示确认状态');
  await button(page,'采纳版本 B 的 p1').click();
  assert.equal(await button(page,'采纳版本 B 的 p1').getAttribute('aria-pressed'),'true');
  await all();
  await button(page,'只看待裁 7').click();
  await button(page,'查看 p2 详情').waitFor();
  await pair();
  await button(page,'撤销上次采纳').click();
  await button(page,'下一处差异').click();
  assert.equal(await table.locator('tr[aria-current=true]').getAttribute('data-kind'),'direction');
  assert.deepEqual(await page.locator('.rv-original mark').allTextContents(),texts.slice(0,2));
  const images=page.locator('.rv-figure img');
  assert.equal(await images.count(),2);
  for(const url of await images.evaluateAll(list=>list.map(img=>img.src))){
    const svg=decodeURIComponent(url);
    assert.match(svg,/#294e89/);
    assert.match(svg,/>S<\/text>/);
  }
  for(const width of [1160,390,1365]){
    await page.setViewportSize({width,height:920});
    assert.ok(await images.evaluateAll(nodes=>nodes.every(img=>{
      const box=img.parentElement;
      return box.clientWidth>0 && box.scrollWidth<=box.clientWidth;
    })),width+'px 下单关系差异图应完整显示且没有水平滚动条');
  }
  await page.locator('.rv-review').evaluate(el=>el.scrollIntoView({block:'center'}));
  await captureEvidence(page.locator('.rv-review'),'裁定方向差异与原文图示');
  await button(page,'采纳版本 B 的 r1').click();
  await page.locator('.rv-footer [role="alert"]').filter({hasText:'先处理'}).waitFor();
  await button(page,'定位 p1 标签不同').click();
  await button(page,'采纳版本 A 的 p1').click();
  await all();await open('p2');
  await page.locator('.rv-options button').filter({hasText:'SF'}).click();
  await back();await pair();
  await button(page,'定位 r1 方向相反').click();
  await button(page,'采纳版本 B 的 r1').click();
  await button(page,'定位 r4 单方关系').click();
  assert.match(decodeURIComponent(await images.last().getAttribute('src')),/>A<\/text>/);
  await button(page,'采纳版本 B 的 r4').click();
  await page.locator('.rv-footer [role="alert"]').filter({hasText:'先处理'}).waitFor();
  await all();await open('S(p1, p2)');
  await page.locator('.rv-options button').filter({hasText:'不采纳此关系'}).click();
  await back();
  for(const [expr,id] of [['S(p1, p3)','A'],['J(p1, p2)','B'],['S(J(p1, p2), p3)','B'],['A(p4, S(J(p1, p2), p3))','B']]){
    const title=await button(page,'查看 '+expr+' 详情').count()?expr:expr.replace('J(p1, p2)','J(p2, p1)');
    await open(title);
    assert.match(await page.locator('.rv-roll details').filter({hasText:'标有此关系'}).innerText(),new RegExp('标注员 '+id));
    await page.locator('.rv-options button').filter({hasText:/^采纳此关系/}).click();
    await page.locator('.rv-options button[aria-pressed=true]').waitFor();
    await back();
  }
  await button(page,'查看全部条目').click();
  await button(page,'只看待裁 0').waitFor();
  await captureEvidence(page.locator('body'),'review-consensus');
  await page.setViewportSize({width:390,height:840});
  assert.ok(await page.locator('.review-choices').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await page.setViewportSize({width:1365,height:920});
  await field(page,'裁定理由').fill('采用甲的要素和独有支持关系，采纳乙的方向与反对关系。');
  await post('确认定稿并锁定','finalize');
  assert.equal(item.stage,'final');
  assert.equal(item.final.choice,'relabel');
  assert.equal(item.final.sourceUserId,null);
  assert.deepEqual(item.final.props.map(p=>p.label),versions[0].props.map(p=>p.label));
  const [p1,p2,p3,p4]=item.final.props.map(p=>p.id);
  const [first,second,joint,support,attack]=item.final.rels;
  assert.equal(item.final.rels.length,5);
  assert.deepEqual(first,directed(first.id,'S',p1,p3));
  assert.deepEqual(second,directed(second.id,'S',p2,p1));
  assert.equal(joint.type,'J');
  assert.deepEqual(new Set(joint.sources),new Set([p1,p2]));
  assert.deepEqual(support,directed(support.id,'S',joint.id,p3));
  assert.deepEqual(attack,directed(attack.id,'A',p4,support.id));
  assert.deepEqual((await api(path,teacher)).case.final,item.final);
  await page.locator('dd').filter({hasText:/^逐项裁定$/}).waitFor();
  await page.getByText('历次独立提交对照（只读存档）',{exact:true}).click();
  await table.getByRole('columnheader',{name:/标注员 B/}).waitFor();
  await page.getByRole('combobox',{name:/右侧稿件/}).selectOption(c.id);
  await table.getByRole('columnheader',{name:/标注员 C/}).waitFor();
  await captureEvidence(table,'定稿后独立提交对照');
  const authorView=(await api(path,a)).case;
  assert.equal(authorView.itemized,true);
  assert.equal(authorView.itemDecision,undefined);
  const practice=await pageFor(null,'review');
  await button(practice.locator('.lt-hero'),'登录').waitFor();
  assert.equal(await practice.getByRole('heading',{name:'复核清单'}).count(),0);
  await login(practice,a.username,a.password);
  await practice.getByRole('heading',{name:'复核清单'}).waitFor();
  assert.equal(await currentIdentity(practice),'researcher');
  assert.equal(await field(practice,'演示角色').count(),0);
  await button(practice,'采用版本 A').click();
  await button(practice,'已选择此版本').waitFor();
  console.log('PASS  三稿互换、定向退回、差异定位、未决引用拦截、跨稿采纳与嵌套重标');
});
