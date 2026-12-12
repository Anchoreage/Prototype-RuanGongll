import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {strFromU8,unzipSync} from 'fflate';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';
import {buildGraphFigures} from '../../src/caseGraph.js';
import {captureEvidence,runBrowserCheck,button} from './session.mjs';

await runBrowserCheck(async ({api,account,pageFor})=>{
  const reviewer=await account('图核验裁定者'), a=await account('图核验甲'), b=await account('图核验乙');
  let c=(await api('/cases',reviewer,{title:example.title,text:example.text,metadata:example.metadata,
    type:'普通裁判文书',annotatorIds:[a.id,b.id],reviewerId:reviewer.id})).case;
  const path='/cases/'+c.id,spans=example.props.map(({start,end})=>({start,end}));
  const act=async(who,action,body)=>{c=(await api(path+'/'+action,who,{revision:c.revision,...body})).case;};
  for(const who of [a,b])await act(who,'cuts',{spans,submit:true});
  await act(reviewer,'unify',{spans,reason:'复核全部边界'});
  for(const who of [a,b])await act(who,'elements',{props:example.props,submit:true});
  await act(reviewer,'approve-elements',{});
  await act(b,'annotations',{props:example.props,rels:example.rels,submit:true});
  await act(a,'annotations',{props:example.props,rels:[],submit:false});
  const p=await pageFor(a,'cases');
  await button(p,'打开案件').click();
  const editor=p.getByRole('region',{name:'图上编辑关系'});
  const node=name=>editor.getByRole('button',{name:'图节点 '+name,exact:true});
  async function drag(from,to){
    await node(from).scrollIntoViewIfNeeded();
    await node(to).scrollIntoViewIfNeeded();
    const point=async n=>{const r=await node(n).boundingBox();assert.ok(r,n);return [r.x+r.width/2,r.y+r.height/2];};
    const origin=await point(from),target=await point(to);
    await p.mouse.move(...origin);await p.mouse.down();await p.mouse.move(...target,{steps:14});await p.mouse.up();
  }
  await drag('p7','p9');
  await p.locator('.case-list code').filter({hasText:'S(p7, p9)'}).waitFor();
  const id=await node('r1').getAttribute('data-node-id');
  assert.ok(id);
  await button(p,'选择图中关系修改').click();await node('r1').click();
  await drag('p7','p8');await button(p,'保存图上修改').click();
  await p.locator('.case-list code').filter({hasText:'S(p7, p8)'}).waitFor();
  assert.equal(await node('r1').getAttribute('data-node-id'),id);
  await captureEvidence(editor,'图上改关系');
  await button(p,'保存标注草稿').click();await p.getByText('标注草稿已保存。',{exact:true}).waitFor();
  await p.reload();await button(p,'打开案件').click();
  await p.locator('.case-list code').filter({hasText:'S(p7, p8)'}).waitFor();
  assert.equal(await node('r1').getAttribute('data-node-id'),id);
  await button(p,'提交独立标注').click();
  await p.getByText(/独立标注已提交/).first().waitFor();
  const t=await pageFor(reviewer,'cases');
  await button(t,'打开案件').click();await button(t,'采用版本 A').click();
  await t.getByLabel('裁定理由',{exact:true}).fill('课程图编辑验收，保留甲的端点修改');
  await button(t,'确认定稿并锁定').click();
  const dl=t.waitForEvent('download');await button(t,'下载定稿成果包').click();
  const zip=unzipSync(await readFile(await (await dl).path())), record=JSON.parse(strFromU8(zip['result.json']));
  assert.deepEqual(record.final.rels,[{id,type:'S',sources:['P7'],target:'P8'}]);
  const excel=unzipSync(zip['案件标注.xlsx']);
  assert.match(strFromU8(excel['xl/worksheets/sheet3.xml']),/S\(p7, p8\)/);
  assert.equal(strFromU8(zip['图示/论证-1.svg']),buildGraphFigures(record.final.props,record.final.rels)[0].svg);
  assert.ok(zip['图示/论证-1.png'] && zip['图示/论证-1.jpg']);
  console.log('PASS  实际鼠标拖建 S(p7,p9)，选原关系拖改为 S(p7,p8)，刷新恢复，关系表/只读定稿/JSON/Excel/SVG 一致');
});
