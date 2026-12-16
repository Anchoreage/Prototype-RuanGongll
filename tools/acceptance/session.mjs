import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes} from 'node:crypto';

export const root=process.env.QA_APP_ROOT || fileURLToPath(new URL('../../',import.meta.url));
export const button=(p,name)=>p.getByRole('button',{name,exact:true});
export const field=(p,name)=>p.getByLabel(name,{exact:true});
export const themes=[['classic','经典原版'],['legaltech','现代法科'],['avantgarde','先锋法理']];
export const entrySizes=[[1440,900],[1280,720],[1024,820],[390,844],[320,700]];
export async function selectTheme(p,key,name){
  const toggle=p.getByRole('button',{name:/切换展示主题/});
  await toggle.click();
  const choices=p.getByRole('menuitemradio');
  assert.deepEqual(await choices.locator('strong').allTextContents(),themes.map(t=>t[1]));
  await choices.filter({hasText:name}).click();
  await p.locator('html[data-theme="'+key+'"]').waitFor();
  await button(p,'切换展示主题，当前为'+name).waitFor();
  // The DOM updates before the browser removes the transition snapshot.
  await p.locator('html.theme-wiping').waitFor({state:'detached'});
}
export async function checkEntry(p,mode='login'){
  const card=p.locator('.case-auth');
  await button(card,mode==='signup'?'注册并登录':'登录').waitFor();
  if(mode==='demo')await button(card,'登录演示账号').waitFor();
  assert.equal(await button(card,'登录演示账号').count(),mode==='demo'?1:0);
  assert.equal(await card.locator('form').count(),1,'首页只能有一个账号表单');
  assert.equal(await p.locator('dialog .case-auth').count(),0,'首页表单应直接嵌入页面');
  await field(card,'用户名').waitFor();
  await field(card,'密码').waitFor();
  if(mode==='signup')await field(card,'显示名称').waitFor();
  // Measure before interacting. Playwright would otherwise scroll the field into view.
  const view=await card.evaluate(async el=>{
    await document.fonts.ready;
    const clipped=[...el.querySelectorAll('input, button')].filter(control=>{
      const r=control.getBoundingClientRect();
      return !r.width || !r.height || r.left<0 || r.top<0 || r.right>innerWidth+1 || r.bottom>innerHeight+1 ||
        !control.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }).map(control=>control.name || control.textContent);
    return {clipped,scrollY,size:innerWidth+'×'+innerHeight,theme:document.documentElement.dataset.theme};
  });
  const label=view.theme+' '+mode+' '+view.size;
  assert.equal(view.scrollY,0,label+' 首页应停在顶部');
  assert.deepEqual(view.clipped,[],label+' 账号输入框及操作必须在首屏完整可用');
}
export async function captureEvidence(locator,name) {
  if (!process.env.QA_EVIDENCE_DIR) return;
  await mkdir(process.env.QA_EVIDENCE_DIR,{recursive:true});
  // Sticky bars otherwise float over a scrolled section during full-height captures.
  await locator.screenshot({
    path:join(process.env.QA_EVIDENCE_DIR,name+'.png'),animations:'disabled',
    style:'.studio-bar,.case-focus-bar { position:relative !important; top:auto !important }'
  });
}
export async function runBrowserCheck(scenario) {
  const require=createRequire(import.meta.url);
  const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
  const data=await mkdtemp(join(tmpdir(),'argument-acceptance-'));
  const port=Number(process.env.QA_PORT||0);
  const service=spawn(process.execPath,['tools/serve.cjs'],{cwd:root,env:{...process.env,CASE_DATA_DIR:data,PORT:String(port)},stdio:['ignore','pipe','inherit']});
  let browser;
  try {
    const [banner]=await Promise.race([once(service.stdout,'data'),once(service,'exit').then(([code])=>{throw Error('服务启动失败 '+code);})]);
    const base=banner.toString().match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    assert.ok(base,'启动器应返回服务地址');
    browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH || undefined});
    const errors=[];
    async function api(route,account,body,method=body===undefined?'GET':'POST') {
      const res=await fetch(base+'/api'+route,{method,headers:{'Content-Type':'application/json',...(account?{Authorization:'Bearer '+account.token}:{})},body:body===undefined?undefined:JSON.stringify(body)});
      const result=await res.json();
      assert.ok(res.ok,route+' '+JSON.stringify(result));
      return result;
    }
    async function account(username) {
      const password=randomBytes(18).toString('hex');
      const {token,user}=await api('/register',null,{username,displayName:username,password});
      return {...user,token,password};
    }
    async function pageFor(actor,hash) {
      const ctx=await browser.newContext({viewport:{width:1365,height:920},acceptDownloads:true});
      const p=await ctx.newPage();
      await p.route('**/*',route=>{
        const url=route.request().url();
        return url.startsWith(base+'/')||url.startsWith('data:')||url.startsWith('blob:')?route.continue():route.abort();
      });
      p.setDefaultTimeout(6500);
      p.on('pageerror',err=>errors.push(err.message));
      p.on('console',m=>{if(m.type()==='error' && !m.location().url.startsWith('https://fonts.googleapis.com/') && !m.text().startsWith('Failed to load resource:')) errors.push(m.text());});
      await p.goto(base+'/#'+hash);
      if(actor===null)return p;
      await field(p,'用户名').fill(actor.username);
      await field(p,'密码').fill(actor.password);
      await button(p,'登录').click();
      assert.equal(await p.locator('vite-error-overlay').count(),0);
      return p;
    }
    await scenario({base,api,account,pageFor,data});
    assert.deepEqual(errors,[]);
  } finally {
    try {await browser?.close();}
    finally {
      if(service.exitCode===null && service.signalCode===null){const done=once(service,'exit');service.kill();await done;}
      await rm(data,{recursive:true,force:true});
    }
  }
}

export async function finalizeExample({api,teacher,annotators,example}) {
  let result=(await api('/cases',teacher,{title:example.title,text:example.text,type:'普通裁判文书',metadata:example.metadata,
    annotatorIds:annotators.map(a=>a.id),reviewerId:teacher.id})).case;
  const update=async (who,action,body)=>{result=(await api('/cases/'+result.id+'/'+action,who,{...body,revision:result.revision})).case;};
  const spans=example.props.map(({start,end})=>({start,end}));
  for(const who of annotators) await update(who,'cuts',{spans,submit:true});
  await update(teacher,'unify',{spans,reason:'验收用原文边界'});
  for(const who of annotators)await update(who,'elements',{props:example.props,submit:true});
  await update(teacher,'approve-elements',{});
  for(const who of annotators) await update(who,'annotations',{props:example.props,rels:example.rels,submit:true});
  await update(teacher,'finalize',{sourceUserId:annotators[0].id,reason:'核对教学案例'});
  return result;
}
