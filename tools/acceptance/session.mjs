import {installLayoutObserver} from './support/layout.mjs';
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
export const currentIdentity=p=>button(p,'切换身份').getAttribute('data-identity');
export const identityMenu=p=>p.getByRole('menu',{name:'选择身份',exact:true});
export async function selectIdentity(p,id){
  const menu=identityMenu(p);
  await button(p,'切换身份').click();
  await menu.locator('[role="menuitemradio"][data-identity="'+id+'"]').click();
  await menu.waitFor({state:'hidden'});
}
export async function identityOptions(p){
  const menu=identityMenu(p);
  await button(p,'切换身份').click();
  const checked=menu.getByRole('menuitemradio',{checked:true});
  assert.equal(await checked.getAttribute('data-identity'),await currentIdentity(p));
  const ids=await menu.getByRole('menuitemradio').evaluateAll(options=>options.map(o=>o.dataset.identity));
  await p.keyboard.press('Escape');
  await menu.waitFor({state:'hidden'});
  return ids;
}
export async function checkRelationDraft(p) {
  const editor=p.locator('.graph-editor');
  await button(editor,'从列表连线').click();
  await button(p,'p1 作为起点').click();
  await p.locator('.version-form summary').click();
  await p.locator('.version-form summary').click();
  await button(p,'p2 作为终点').click();
  await editor.locator('[data-relation-type=J]').waitFor();
  await button(editor,'取消图上操作').click();
  await button(p,'p1 作为起点').waitFor();
}
export async function linkNodes(p,a,b,type='S') {
  await button(p,'图节点 '+a).click();await button(p,'图节点 '+b).click();
  const choice=p.locator('.graph-editor [data-relation-type="'+type+'"]');
  assert.equal(await choice.getAttribute('aria-disabled'),'false');
  await choice.click();
}
export const themes=[['classic','经典原版'],['legaltech','现代法科'],['blueprint','法理蓝图'],['avantgarde','先锋法理']];
// Only the floating login panel hides the menu. Exercise that transition last.
export const dialogThemes=[themes[3],themes[2],themes[0],themes[1]];
export const entrySizes=[[1440,900],[1280,720],[1024,820],[390,844],[320,700]];
export async function selectTheme(p,key,name,scope=p){
  const toggle=scope.getByRole('button',{name:/切换展示主题/});
  await toggle.click();
  const choices=scope.getByRole('menuitemradio');
  assert.deepEqual(await choices.locator('strong').allTextContents(),themes.map(t=>t[1]));
  await choices.filter({hasText:name}).click();
  await p.locator('html[data-theme="'+key+'"]').waitFor();
  if(scope!==p && key==='legaltech'){
    await scope.locator('.login-surface').waitFor();
    assert.equal(await toggle.count(),0,'悬浮登录面板中应隐藏主题菜单');
  }else await button(scope,'切换展示主题，当前为'+name).waitFor();
  assert.equal(await p.locator('html.theme-wiping').count(),0);
}
const loginTrigger=(p,origin='hero')=>origin==='right'
  ? button(p.getByRole('form',{name:'注册账号',exact:true}),'立即登录')
  : button(p.locator('.lt-hero'),'登录');
const loginDialog=p=>p.locator('dialog.login-dialog[open]');
export async function openLogin(p,origin='hero'){
  // The hero button must already be on screen. When the entrance animation
  // delays a click, Playwright's retry can otherwise align it to the top.
  await loginTrigger(p,origin).click(origin==='hero'?{scroll:'none'}:{});
  const dialog=loginDialog(p);
  await field(dialog,'用户名').waitFor();
  assert.equal(await dialog.getAttribute('data-origin'),origin,'登录面板应使用对应入口的过渡方式');
  return dialog;
}
export async function closeLogin(p,escape=false){
  const dialog=loginDialog(p);
  const origin=await dialog.getAttribute('data-origin');
  if(escape)await p.keyboard.press('Escape');
  else {
    const split=await dialog.locator('.login-surface').count();
    await button(dialog,split?'取消登录':'关闭').click();
  }
  await dialog.waitFor({state:'hidden'});
  assert.ok(await loginTrigger(p,origin).evaluate(el=>document.activeElement===el),'关闭登录应将焦点还给打开它的按钮');
}
export async function login(p,username,password){
  // A retry after a rejected password reuses the open dialog.
  const dialog=loginDialog(p);
  if(!await dialog.isVisible())await openLogin(p);
  await waitForLoginMotion(dialog);
  await field(dialog,'用户名').fill(username);
  await field(dialog,'密码').fill(password);
  await button(dialog,'登录').click();
}
async function waitForLoginMotion(dialog){
  // Modern login animates the pane, other themes move the entire dialog.
  await dialog.evaluate(async el=>{
    const motions=[...el.getAnimations(),...el.querySelector('.login-panel').getAnimations(),...el.querySelector('.login-pane').getAnimations()];
    await Promise.all(motions.map(motion=>motion.finished));
  });
}
export async function explore(p){
  const active=p.locator('.lt-stage-panel .lt-slide:not([inert])');
  const before=await active.getAttribute('aria-label');
  await button(p,'体验标注').click();
  await p.waitForFunction(()=>{
    const stage=document.querySelector('.lt-stage-panel');
    const r=stage.getBoundingClientRect();
    const bar=document.querySelector('.studio-bar').getBoundingClientRect();
    const grid=document.querySelector('.lt-trial-grid').getBoundingClientRect();
    return stage===document.activeElement && r.top>=bar.bottom-1 && r.top<innerHeight &&
      bar.top===0 && Math.abs(grid.top-bar.bottom)<=1;
  });
  assert.equal(await active.getAttribute('aria-label'),before,'体验标注应保留当前窗口并聚焦轮播区');
}
// Scroll changes are invisible to CLS. Sample the immediate position and the
// next two frames so focus restoration cannot race the next viewport change.
export async function checkEntrySizes(p,mode='login',sizes=entrySizes){
  async function atTop(step){
    const state=await p.locator('.studio-body>main').evaluate(async main=>{
      const offsets=[main.scrollTop];
      for(let i=0;i<2;i++){
        await new Promise(requestAnimationFrame);
        offsets.push(main.scrollTop);
      }
      return {offsets,theme:document.documentElement.dataset.theme,width:innerWidth,height:innerHeight,
        focus:document.activeElement?.className};
    });
    assert.deepEqual(state.offsets,[0,0,0],step+' 应保持首屏位置 '+JSON.stringify(state));
  }
  for(const [width,height] of sizes){
    await p.setViewportSize({width,height});
    await atTop('切换窗口尺寸后');
    await checkEntry(p,mode);
    await closeLogin(p);
    await atTop('关闭登录后');
  }
}
export async function checkEntry(p,mode='login'){
  await loginTrigger(p).waitFor();
  const hero=p.locator('.lt-hero');
  assert.equal(await hero.locator('h1').textContent(),'法律论证标注系统');
  assert.equal(await hero.locator('form').count(),0,'首屏不重复展示注册表单');
  const registration=p.getByRole('form',{name:'注册账号',exact:true});
  assert.equal(await registration.count(),1);
  assert.equal(await button(registration,'注册账号').count(),1);
  assert.equal(await loginTrigger(p,'right').count(),1);
  const bar=p.locator('.studio-bar');
  assert.equal(await bar.locator('.lt-brand').textContent(),'法律论证标注系统');
  assert.equal(await bar.locator('.lt-brand svg').count(),1);
  assert.equal(await bar.getByRole('button').count(),1,'主屏顶栏只保留主题入口');
  assert.equal(await bar.getByRole('button',{name:/切换展示主题/}).count(),1);
  assert.equal(await bar.locator('.theme-toggle').innerText(),'主题','访客顶栏应固定显示“主题”');
  assert.equal(await hero.getByRole('button').count(),3,'主屏中只保留注册、登录及探索箭头');
  assert.equal(await button(hero,'注册').count(),1);
  assert.equal(await button(p,'游客').count(),0);
  assert.equal(await button(hero,'体验标注').count(),1);
  assert.equal(await p.locator('.lt-metrics-card button').count(),0,'课程样例只展示信息');
  const blocked=await hero.evaluate(async el=>{
    await document.fonts.ready;
    return [...document.querySelectorAll('.studio-bar button,.lt-hero button')].flatMap(control=>{
      const r=control.getBoundingClientRect();
      const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      if(r.left>=0 && r.right<=innerWidth+1 && r.top>=0 && r.bottom<=innerHeight+1 && control.contains(hit))return [];
      return [{name:control.ariaLabel||control.innerText,theme:document.documentElement.dataset.theme,
        size:[innerWidth,innerHeight],top:r.top,bottom:r.bottom,hit:hit?.tagName,scroll:el.closest('main').scrollTop}];
    });
  });
  assert.deepEqual(blocked,[],'主屏操作应完整可见且可点击');
  assert.ok(await p.locator('.lt-trial-grid').evaluate(el=>el.getBoundingClientRect().top>=innerHeight-1),
    '交互体验应位于主屏下方');
  const dialog=await openLogin(p);
  const card=dialog.locator('.case-auth');
  const primary=button(card,'登录');
  await primary.waitFor();
  if(mode==='demo')await button(card,'填入演示账号').waitFor();
  assert.equal(await button(card,'填入演示账号').count(),mode==='demo'?1:0);
  assert.equal(await card.locator('form').count(),1,'登录弹窗只能有一个账号表单');
  assert.ok(await field(card,'用户名').evaluate(el=>el===document.activeElement),'打开登录应聚焦用户名');
  assert.equal(await field(card,'密码').inputValue(),'','重开登录不应保留密码');
  assert.equal(await field(card,'显示名称').count(),0);
  // Measure before interacting. Playwright would otherwise scroll the field into view.
  await waitForLoginMotion(dialog);
  const view=await dialog.evaluate(async el=>{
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
  assert.deepEqual(view.clipped,[],label+' 弹窗输入框及操作必须在首屏完整可用');
  if(view.theme==='legaltech'){
    assert.equal(await button(dialog,'关闭').count(),0,label+' 登录卡片不显示关闭叉号');
    assert.equal(await primary.locator('svg').count(),0,label+' 提交按钮仅显示文字');
    const switcher=button(card,'注册新账号');
    assert.ok(await switcher.or(button(card,'取消登录')).evaluateAll(items=>{
      if(items.length!==2)return false;
      const [left,right]=items.map(item=>item.getBoundingClientRect());
      return right.left>=left.right && Math.abs(right.top+right.height/2-left.top-left.height/2)<1;
    }),label+' 取消登录应在注册或切换按钮同一行的右侧');
  }
}
export async function captureEvidence(locator,name) {
  if (!process.env.QA_EVIDENCE_DIR) return;
  await mkdir(process.env.QA_EVIDENCE_DIR,{recursive:true});
  // Sticky bars otherwise float over a scrolled section during full-height captures.
  await locator.screenshot({
    path:join(process.env.QA_EVIDENCE_DIR,name+'.png'),animations:'disabled',
    style:'.studio:not(.is-entry) .studio-bar,.case-focus-bar { position:relative !important; top:auto !important }'
  });
}
export async function runBrowserCheck(scenario,{deviceScaleFactor}={}) {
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
    // Playwright normally hides the scrollbars that consume layout space on desktops.
    const desktop=deviceScaleFactor?{ignoreDefaultArgs:['--hide-scrollbars'],
      args:['--disable-features=OverlayScrollbar','--force-device-scale-factor='+deviceScaleFactor]}:{};
    browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH || undefined,...desktop});
    const errors=[];
    async function api(route,account,body,method=body===undefined?'GET':'POST') {
      const res=await fetch(base+'/api'+route,{method,headers:{'Content-Type':'application/json',...(account?{Authorization:'Bearer '+account.token}:{})},body:body===undefined?undefined:JSON.stringify(body)});
      const result=await res.json();
      assert.ok(res.ok,route+' '+JSON.stringify(result));
      return result;
    }
    async function account(username) {
      const password=randomBytes(18).toString('hex');
      await api('/register',null,{username,displayName:username,password});
      const {token,user}=await api('/login',null,{username,password});
      return {...user,token,password};
    }
    async function pageFor(actor,hash,{mobile=false,viewport={width:1365,height:920}}={}) {
      const ctx=await browser.newContext({viewport,acceptDownloads:true,deviceScaleFactor,isMobile:mobile,hasTouch:mobile});
      // Report at the threshold: many flows reload or close a document before
      // the scenario finishes, and pagehide callbacks can arrive too late.
      await ctx.exposeBinding('reportLayoutFailure',(_,event)=>errors.push('CLS '+JSON.stringify(event)));
      await ctx.addInitScript(installLayoutObserver);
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
      await login(p,actor.username,actor.password);
      await loginDialog(p).waitFor({state:'hidden'});
      assert.equal(await p.locator('vite-error-overlay').count(),0);
      return p;
    }
    await scenario({base,api,account,pageFor,data,browser});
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

// Tests grant each business role explicitly. System management alone grants neither.
export const promoteTeacher=(api,admin,target=admin)=>api('/users/'+target.id,admin,{isTeacher:true},'PATCH');
export const promoteLead=(api,admin,target=admin)=>api('/users/'+target.id,admin,{canCreate:true},'PATCH');
