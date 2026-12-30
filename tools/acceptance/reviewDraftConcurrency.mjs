import assert from 'node:assert/strict';
import {button,field,promoteLead,runBrowserCheck} from './session.mjs';
import {screenshot} from './support/layout.mjs';

await runBrowserCheck(async({account,api,pageFor})=>{
  const lead=await account('裁定甲'),peer=await account('裁定乙');
  const authors=[await account('作者甲'),await account('作者乙')];
  await promoteLead(api,lead);
  const spans=[{start:0,end:2},{start:2,end:4}];
  const props=spans.map((p,i)=>({...p,id:'n'+i,label:'SF'}));
  let item=(await api('/cases',lead,{title:'多人独立裁定',type:'普通裁判文书',text:'甲。乙。',
    reviewerIds:[lead.id,peer.id],annotatorIds:authors.map(a=>a.id)})).case;
  const path='/cases/'+item.id;
  const read=async actor=>(await api(path,actor)).case;
  async function save(actor,name,payload){
    item=(await api(path+'/'+name,actor,{...payload,revision:item.revision})).case;
  }
  for(const a of authors)await save(a,'cuts',{spans,submit:true});
  await save(lead,'unify',{spans});
  for(const a of authors)await save(a,'elements',{props,submit:true});
  await save(lead,'approve-elements',{});
  for(const a of authors)await save(a,'annotations',{props,rels:[],submit:true});
  const action='save-review-draft';
  await save(lead,action,{reason:'甲的第一稿',source:authors[0].id});
  const p=await pageFor(lead,'cases');
  const writes=[];
  p.on('response',res=>{
    if(res.request().method()==='POST' && res.url().includes(path+'/'))
      writes.push([res.url().split('/').at(-1),res.status()]);
  });
  const conflict=p.locator('.draft-conflict');
  const reason=field(p,'裁定理由');
  await p.locator('[data-open-case="'+item.id+'"]').first().click();
  await reason.fill('甲的第二稿');
  await save(peer,action,{reason:'仅乙可见的意见',source:authors[1].id});
  const privateDraft=item.reviewDraft;
  await p.keyboard.press('Control+s');
  await p.locator('.rv-footer [role=status]').filter({hasText:'草稿已保存'}).waitFor();
  assert.deepEqual(writes.splice(0),[[action,409],[action,200]]);
  assert.equal(await conflict.count(),0);
  item=await read(lead);
  assert.equal(item.reviewDraft.reason,'甲的第二稿');
  assert.deepEqual((await read(peer)).reviewDraft,privateDraft);
  assert.equal((await read(authors[0])).reviewDraft,undefined);

  // A second window belonging to this reviewer changed the draft itself.
  await reason.fill('甲的本地修改');
  await save(lead,action,{reason:'甲的另一窗口',source:authors[1].id,customDraft:{props,rels:[]}});
  await button(p,'保存裁定草稿').click();
  await conflict.waitFor();
  assert.deepEqual(writes.splice(0),[[action,409]]);
  const columns=conflict.locator('.case-columns>section');
  assert.match(await columns.first().innerText(),/甲的本地修改/);
  const server=await columns.last().innerText();
  assert.match(server,/甲的另一窗口/);
  assert.match(server,/版本 B/);
  assert.match(server,/服务器的重标稿/);
  assert.ok(!(await conflict.textContent()).includes('仅乙可见'));
  await screenshot(p,'裁定私稿冲突');
  await button(p,'载入服务器版本').click();
  await conflict.waitFor({state:'detached'});
  assert.equal(await reason.inputValue(),'甲的另一窗口');

  // A decision must never be resubmitted automatically, even if only the
  // other reviewer's private notes have changed since confirmation.
  for(const operation of ['finalize','return-annotations']){
    const returning=operation==='return-annotations';
    if(returning){
      await button(p.locator('.rv-footer'),'退回修正').click();
      await field(p,'退回标注员 A 的关系稿').check();
      await reason.fill('检查论证方向');
    }
    const confirm=returning?'退回关系并反馈':'确认定稿并锁定';
    await button(p,confirm).click();
    const dialog=p.getByRole('dialog');
    await dialog.waitFor();
    await save(peer,action,{reason:'仅乙可见 '+operation});
    await button(dialog,confirm).click();
    await conflict.waitFor();
    assert.deepEqual(writes.splice(0),[[operation,409]]);
    assert.equal((await read(lead)).stage,'review');
    assert.ok(!(await conflict.textContent()).includes('仅乙可见'));
    await button(p,'载入服务器版本').click();
    await conflict.waitFor({state:'detached'});
  }
  console.log('PASS  多人裁定可独立保存，本人跨窗口冲突保留对照，定稿和退回均不重试');
});
