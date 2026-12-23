import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {GUIDE_EXAMPLE as sample} from '../../../src/data.js';
import {titles} from '../../../src/identities.js';
import {root,runBrowserCheck,themes} from '../session.mjs';
import {installLayoutObserver,checkLayout,screenshot} from './layout.mjs';

// @stage distinguishes a concrete document from a list route such as cases/review.
const paths={
  visitor:'overview overview/lecture overview/course',
  student:'overview teaching teaching/pending teaching/assigned teaching/draft teaching/submitted teaching/open teaching/@draftGraph teaching/@sent teaching/@startCut teaching/@label work feedback guide tutorial todo',
  teacher:'overview teaching teaching/manage teaching/new teaching/progress teaching/assign-@managed teaching/progress-@managed teaching/@managed publications publications/@final lecture overview/lecture overview/course guide tutorial',
  researcher:'overview todo cases cases/review cases/final adjudication quality review guide tutorial cases/@cut cases/@annotate cases/@elements',
  lead:'overview todo cases cases/review cases/final adjudication manage guides quality review guide tutorial cases/@unify cases/@elementReview cases/@review cases/@final',
  admin:'users overview'
};
const redirects={'student/todo':'teaching/pending','researcher/adjudication':'cases/review','lead/adjudication':'cases/review','admin/overview':'users'};

async function routesFor({api,account,data}){
  execFileSync(process.execPath,['tools/demo-data.mjs'],{cwd:root,env:{...process.env,CASE_DATA_DIR:data}});
  const {user,token}=await api('/login',null,{username:'admin',password:'123456'});
  const demo={id:user.id,token},writer=await account('布局验收协作员');
  const {cases}=await api('/cases',demo),{standards}=await api('/standards',demo);
  const ids=Object.fromEntries(cases.map(item=>[item.stage,item.id]));
  for(const [key,title] of Object.entries({draftGraph:'帆船',sent:'图册',managed:'购房'})){
    ids[key]=standards.find(item=>item.title.includes(title))?.id;
  }

  // Add the three intermediate case stages and two unfinished assignment phases
  // missing from the course demo. Use the assigned writer for private drafts.
  const spans=sample.props.map(({start,end})=>({start,end}));
  for(const stage of ['unify','elements','elementReview']){
    let {case:item}=await api('/cases',demo,{title:'布局验收 '+stage,type:'普通裁判文书',text:sample.text,
      annotatorIds:[writer.id],reviewerId:demo.id});
    async function post(who,action,body){
      item=(await api('/cases/'+item.id+'/'+action,who,{...body,revision:item.revision})).case;
    }
    await post(writer,'cuts',{spans,submit:true});
    if(stage!=='unify')await post(demo,'unify',{spans,reason:'核对边界'});
    if(stage==='elementReview')await post(writer,'elements',{props:sample.props,submit:true});
    assert.equal(item.stage,stage);
    ids[stage]=item.id;
  }
  for(const phase of ['startCut','label']){
    const record={title:'布局验收 '+phase,type:'合同',text:sample.text,props:sample.props,rels:sample.rels,source:'验收示例'};
    const {candidates:[c]}=await api('/teaching/import',demo,{records:[record]});
    const {standard}=await api('/teaching/candidates/'+c.id+'/publish',demo,{revision:c.revision,confirmed:true});
    await api('/teaching/assign',demo,{standardIds:[standard.id],userIds:[writer.id]});
    const path='/standards/'+standard.id;
    const {attempt}=await api(path+'/claim',writer,{});
    if(phase==='label')await api(path+'/attempt',writer,{revision:attempt.revision,phase:'annotate',submit:false,
      props:sample.props.map(p=>({...p,label:''})),rels:[]});
    ids[phase]=standard.id;
  }

  const routes=[];
  for(const [role,list] of Object.entries(paths)){
    for(const key of list.split(' ')){
      const route=key.replace(/@(\w+)/,(_,stage)=>{
        assert.ok(ids[stage],'缺少布局验收样本 '+key);
        return ids[stage];
      });
      const who=['teaching/@label','teaching/@startCut','cases/@elements'].includes(key)?writer:demo;
      routes.push({role,key,route,id:who.id,token:who.token});
    }
  }
  assert.deepEqual(new Set(routes.map(r=>r.key.split('/')[0])),new Set(Object.keys(titles)),'请同步更新 CLS 路由覆盖');
  return routes;
}

function profiles(full){
  const list=[];
  function add(width,height,theme='legaltech',slow=false){list.push({width,height,theme,slow});}
  if(!full){
    add(1365,920);
    add(390,844,'legaltech',true);
  }else{
    for(const [width,height] of [[1365,920],[390,844],[320,640]]){
      for(const [theme] of themes)add(width,height,theme);
      if(width!==320)for(const theme of ['legaltech','avantgarde'])add(width,height,theme,true);
    }
    add(844,390);
    add(1024,768);
  }
  return list;
}

async function measure({browser,base},{role,key,route,id,token},{width,height,theme,slow}){
  const label=[role,key.replaceAll('/','-'),width+'x'+height,theme,slow?'slow':'local'].join('_');
  const ctx=await browser.newContext({viewport:{width,height},isMobile:width<900,hasTouch:width<900});
  const errors=[];
  let page;
  try{
    await ctx.addInitScript(installLayoutObserver);
    await ctx.addInitScript(({base,role,id,token,theme})=>{
      if(location.origin!==base || window!==window.top)return;
      localStorage.setItem('argument-showcase-theme-v1',theme);
      if(role!=='visitor'){
        localStorage.setItem('workspace.identity.v1.'+id,role);
        sessionStorage.setItem('case-account-session',token);
      }
    },{base,role,id,token,theme});
    await ctx.route('**/*',async intercept=>{
      const {origin,protocol,pathname}=new URL(intercept.request().url());
      if(origin!==base && !['data:','blob:'].includes(protocol))return intercept.abort();
      if(slow && pathname.startsWith('/api/'))await sleep(pathname==='/api/me'?220:750);
      if(slow && /\.woff2?$/.test(pathname))await sleep(850);
      await intercept.continue();
    });
    page=await ctx.newPage();
    page.on('pageerror',e=>errors.push(e.message));
    page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+new URL(r.url()).pathname);});
    page.on('console',m=>{if(m.type()==='error' && !m.text().startsWith('Failed to load resource:'))errors.push(m.text());});
    await page.goto(base+'/#'+route,{waitUntil:'networkidle'});
    await checkLayout(page,label);
    assert.deepEqual(errors,[]);
    assert.equal(new URL(page.url()).hash,'#'+(redirects[role+'/'+key]||route));
    assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
    const identity=await page.evaluate(()=>document.querySelector('.studio-bar [data-identity]')?.dataset.identity);
    assert.equal(identity,role==='visitor'?undefined:role);
    assert.equal(await page.locator('.recovery').count(),0);
    assert.equal(await page.locator('dialog.lesson[open]').count(),['overview/lecture','overview/course','lecture'].includes(key)?1:0);
    const text=await page.locator('.studio-body>main').innerText({timeout:3000});
    assert.ok(text.trim(),'主内容为空');
    assert.doesNotMatch(text,/当前账号没有此入口|请切换到对应身份|教学身份已变化|无法加载|正在(?:读取|载入|加载|核对已提交版本).*…/);
  }catch(error){
    if(page)await screenshot(page,label).catch(()=>{});
    throw new Error(label+' '+error.message,{cause:error});
  }finally{
    await ctx.close();
  }
}

await runBrowserCheck(async session=>{
  const routes=await routesFor(session);
  const jobs=profiles(process.env.CLS_FULL==='1').flatMap(profile=>routes.map(route=>({route,profile})));
  const count=jobs.length,failures=[];
  async function worker(){
    while(jobs.length){
      const {route,profile}=jobs.shift();
      try{await measure(session,route,profile);}
      catch(error){failures.push(error);console.error(error.message);}
    }
  }
  await Promise.all(Array.from({length:process.env.CI?4:6},worker));
  console.log('CLS 直达页通过 '+(count-failures.length)+'/'+count);
  if(failures.length)throw new AggregateError(failures,'直达页布局验收失败');
},{deviceScaleFactor:1});
