import assert from 'node:assert/strict';
import {runBrowserCheck,promoteLead,button} from './session.mjs';
import {GUIDE_EXAMPLE as sample} from '../../src/data.js';
import {glyph,practiceEditor} from './support/practice.mjs';
import {checkLayout,screenshot,controls,settled} from './support/layout.mjs';

await runBrowserCheck(async({api,account,pageFor,base})=>{
  console.log(base);
  const owner=await account('顶栏裁定者'),writer=await account('顶栏标注员');
  await promoteLead(api,owner);
  const spans=sample.props.map(({start,end})=>({start,end}));
  await Promise.all([['cuts','切割','切割'],['elements','要素','要素'],['annotations','标注','关系']].map(async ([stage,name,label])=>{
    let item=(await api('/cases',owner,{title:sample.title,type:'普通裁判文书',text:sample.text,
      annotatorIds:[writer.id],reviewerId:owner.id})).case;
    const path='/cases/'+item.id;
    async function post(actor,action,body){
      item=(await api(path+'/'+action,actor,{...body,revision:item.revision})).case;
    }
    if(stage!=='cuts'){
      await post(writer,'cuts',{spans,submit:true});
      await post(owner,'unify',{spans});
    }
    if(stage==='annotations'){
      await post(writer,'elements',{props:sample.props,submit:true});
      await post(owner,'approve-elements',{});
    }
    const p=await pageFor(writer,path.slice(1));
    const {studio,prose,marks,node,tool}=practiceEditor(p);
    const bar=studio.locator('.aw-toolbar'),buttons=bar.locator('button'),more=button(bar,'案件选项');
    const save=button(bar,'保存'+name+'草稿');
    const mode={cuts:'cut',elements:'label',annotations:'graph'}[stage];
    const empty={cuts:{spans:[]},elements:{props:[]},annotations:{props:sample.props,rels:[]}}[stage];
    const remote={cuts:{spans:[spans[1]]},elements:{props:[sample.props[1]]},
      annotations:{props:sample.props,rels:[{type:'S',id:'other',sources:['P5'],target:'P6'}]}}[stage];
    // Inert controls cannot be hit-tested while a save is in flight.
    const geometry=()=>buttons.evaluateAll(els=>els.map(el=>el.getBoundingClientRect().toJSON()));
    let requests=0,hold;
    await p.route('**/api'+path+'/'+stage,async route=>{
      requests++;
      if(hold)await hold.promise;
      await route.continue();
    });
    for(const width of [320,360,375,390,414,460,1365]){
      const context=label+'-legaltech-'+width;
      const capture=[320,390,1365].includes(width);
      if(width!==320)await post(writer,stage,{submit:false,...empty});
      await p.setViewportSize({width,height:width===320?640:width===1365?920:844});
      await p.reload();
      await more.waitFor();
      await settled(p);
      assert.equal(await p.locator('html').getAttribute('data-theme'),'legaltech');
      assert.equal(await studio.getAttribute('data-mode'),mode);
      const before=await controls(buttons);
      assert.equal(before.length,4,'选项、撤销、重做和提交');
      const positions=await geometry();
      await more.click();
      await save.waitFor();
      for(const cmd of ['案件信息','刷新案件','下一条','返回案件列表'])await button(bar,cmd).waitFor();
      await controls(buttons);
      if(width===390 && stage==='elements')await screenshot(p,'更多');
      await p.keyboard.press('Escape');
      assert.ok(await more.evaluate(el=>el===document.activeElement));

      const pick=code=>tool(code,width<875).click();
      if(stage==='cuts'){
        for(const offset of [0,spans[0].end-1])await p.mouse.click(...await glyph(prose,offset));
        assert.equal(await marks.first().textContent(),sample.text.slice(0,spans[0].end));
      }else if(stage==='elements'){
        await pick('SF');
        await marks.first().click();
      }else{
        await pick('J');
        await node('p4').click();
        await node('p5').click();
      }
      await studio.locator('.save-state.dirty').waitFor();
      assert.deepEqual(await controls(buttons),before,context+' 编辑');
      await more.click();
      // Pause exactly this request, independent of the machine's response time.
      hold=Promise.withResolvers();
      try{
        await save.click();
        await studio.getByText('处理中…',{exact:true}).waitFor();
        await settled(p);
        assert.deepEqual(await geometry(),positions,context+' 保存中');
      }finally{
        hold.resolve();
        hold=null;
      }
      await studio.getByText('已保存',{exact:true}).waitFor();
      assert.deepEqual(await controls(buttons),before,context+' 已保存');
      if(capture)await screenshot(p,label+width);
      await button(bar,'撤销').click();
      await studio.locator('.save-state.dirty').waitFor();

      // Another browser saves a different, nonempty draft under this same account.
      item=(await api(path,writer)).case;
      await post(writer,stage,{submit:false,...remote});
      await more.click();
      await save.click();
      const conflict=p.locator('.draft-conflict');
      await conflict.waitFor();
      await button(conflict,'下载本地副本').waitFor();
      assert.equal(await conflict.locator('.case-subpanel').count(),2);
      assert.ok(await studio.isHidden());
      assert.ok(await studio.evaluate(el=>!!el.closest('fieldset[disabled][inert]')));
      assert.equal(await save.count(),0);
      const blocked=requests;
      await p.keyboard.press('Control+s');
      await settled(p);
      assert.equal(requests,blocked,context+' 冲突时快捷键不得保存');
      assert.equal((await api(path,writer)).case.revision,item.revision);
      if(capture && stage==='elements')await screenshot(p,'冲突'+width);
      await button(conflict,'载入服务器版本').click();
      await more.waitFor();
      assert.equal(await studio.getAttribute('data-mode'),mode);
      assert.ok(await button(bar,'撤销').isDisabled(),'恢复服务器版本后不能撤销回本地旧稿');
      if(stage==='cuts')assert.equal(await marks.first().getAttribute('data-start'),String(spans[1].start));
      else if(stage==='elements')assert.equal(await marks.nth(1).getAttribute('data-label'),sample.props[1].label);
      else assert.equal(await node('r1').getAttribute('aria-description'),'S(p5, p6)');
      assert.deepEqual(await controls(buttons),before,context+' 载入服务器版本');
      await checkLayout(p,context);
    }
    await p.close();
  }));
});
