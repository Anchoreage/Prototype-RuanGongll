import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';
import {button,captureEvidence,checkEntry,closeLogin,dialogThemes,entrySizes,explore,field,openLogin,promoteLead,promoteTeacher,runBrowserCheck,selectTheme,themes,selectIdentity,currentIdentity} from './session.mjs';

const desktop={width:1440,height:900};
const phone={width:390,height:844};
const registration=p=>p.getByRole('form',{name:'注册账号',exact:true});

async function waitForSecondScreen(p){
  await p.waitForFunction(()=>{
    const bar=document.querySelector('.studio-bar').getBoundingClientRect();
    const grid=document.querySelector('.lt-trial-grid').getBoundingClientRect();
    return bar.top===0 && bar.bottom>0 && Math.abs(grid.top-bar.bottom)<=1;
  });
  assert.ok(await p.locator('.lt-hero-actions').evaluate(el=>el.getBoundingClientRect().bottom<=0),
    '主屏注册和登录按钮应随页面滚出视口');
  assert.equal(await p.locator('.studio-bar').getByRole('button').count(),1,'第二屏顶栏只保留主题入口');
}

async function reachLoginLink(p){
  // On narrow screens the form is below the preview. Record the position only
  // after bringing its login link into view, before opening the dialog.
  const link=button(registration(p),'立即登录');
  await link.scrollIntoViewIfNeeded();
  return link.evaluate(el=>{
    const box=el.getBoundingClientRect();
    if(!el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)))throw Error('第二屏“立即登录”被遮挡');
    return el.closest('main').scrollTop;
  });
}

async function checkThemeMenu(p){
  const toggle=p.getByRole('button',{name:/切换展示主题/});
  const menu=p.getByRole('menu',{name:'选择展示主题'});
  await p.setViewportSize(phone);
  await toggle.click();
  const modern=menu.getByRole('menuitemradio',{name:/现代法科/});
  // Some browsers blur the active option without focusing the button being pressed.
  await modern.evaluate(item=>item.addEventListener('mousedown',event=>{
    event.preventDefault();
    document.activeElement.blur();
  },{once:true}));
  await modern.click();
  await menu.waitFor({state:'hidden'});
  assert.equal(await toggle.getAttribute('aria-label'),'切换展示主题，当前为现代法科','选项按下时失焦也应完成切换');
  await p.reload();
  await button(p,'切换展示主题，当前为现代法科').waitFor();
  await checkEntry(p);
  await closeLogin(p,true);
  await toggle.click();
  await p.keyboard.press('End');
  assert.ok(await menu.getByRole('menuitemradio',{name:/先锋法理/}).evaluate(el=>document.activeElement===el));
  await p.keyboard.press('Tab');
  await menu.waitFor({state:'hidden'});
  await toggle.click();
  await p.keyboard.press('Escape');
  await menu.waitFor({state:'hidden'});
  assert.ok(await toggle.evaluate(el=>document.activeElement===el));
  await toggle.click();
  await p.locator('.lt-hero h1').click();
  await menu.waitFor({state:'hidden'});
}
async function scrollToSandbox(p){
  const main=p.locator('.studio-body>main');
  const area=await main.boundingBox();
  await p.mouse.move(area.x+area.width/2,area.y+area.height/2);
  await p.mouse.wheel(0,96);
  await waitForSecondScreen(p);
  const top=await main.evaluate(el=>el.scrollTop);
  await p.locator('.studio-bar .theme-toggle').click();
  await p.getByRole('menu',{name:'选择展示主题'}).waitFor();
  await p.keyboard.press('Escape');
  assert.equal(await main.evaluate(el=>el.scrollTop),top,'第二屏打开主题菜单时应保留滚动位置');
  const panel=p.getByRole('group',{name:'裁判理由试标'});
  await panel.locator('.lt-statute-prose mark').nth(1).click();
  await p.keyboard.press('2');
  const draft=await panel.locator('pre').innerText();
  assert.equal(JSON.parse(draft).props[1].label,'SM');
  const loginTop=await reachLoginLink(p);
  const dialog=await openLogin(p,'right');
  const modern=await p.locator('html').getAttribute('data-theme')==='legaltech';
  assert.equal(await dialog.locator('.login-surface').isVisible(),modern,'仅现代法科使用分屏登录');
  assert.equal(await dialog.locator('.theme-picker').isVisible(),!modern,'其他主题保留对话框内的主题选择器');
  await closeLogin(p,true);
  assert.equal(await panel.locator('pre').innerText(),draft,'从注册表单进入登录再退出不得丢失试标草稿');
  assert.equal(await main.evaluate(el=>el.scrollTop),loginTop,'取消登录应恢复注册表单位置');
  await main.evaluate(el=>el.scrollTo({top:0,behavior:'instant'}));
  // Click the visible center without letting the test scroll the page.
  const center=await p.locator('.lt-hero .entry-login').boundingBox();
  assert.ok(center.y>area.y && center.y+center.height<area.y+area.height);
  await p.mouse.click(center.x+center.width/2,center.y+center.height/2);
  await field(p.locator('dialog.login-dialog[data-origin="hero"]'),'用户名').waitFor();
  await closeLogin(p,true);
  assert.equal(await main.evaluate(el=>el.scrollTop),0,'取消登录应留在主屏');
  await explore(p);
  if(p.viewportSize().width===390)await swipeLeft(p);
  else await button(p,'下一张').click();
  await checkSlide(p,'四类命题示例');
  await p.locator('.lt-stage-panel').press('Home');
  await checkSlide(p,'互动试标');
  assert.equal(await panel.locator('pre').innerText(),draft,'取消登录和切换窗口后应保留试标草稿');
  await button(panel,'重置').click();
}
async function swipeLeft(p){
  const touch=await p.context().newCDPSession(p);
  try{
    await touch.send('Emulation.setTouchEmulationEnabled',{enabled:true});
    const bar=p.locator('.lt-slide:not([inert]) .lt-window-bar');
    await bar.scrollIntoViewIfNeeded();
    const r=await bar.boundingBox();
    for(const offset of [64,32,0,-32,-64]){
      await touch.send('Input.dispatchTouchEvent',{type:offset===64?'touchStart':'touchMove',
        touchPoints:[{x:r.x+r.width/2+offset,y:r.y+r.height/2}]});
    }
    await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }finally{
    await touch.detach();
  }
}
async function checkSlide(p,title){
  const stage=p.locator('.lt-stage-panel');
  await stage.locator('.lt-slide:not([inert])[aria-label="'+title+'"]').waitFor();
  assert.equal(await stage.locator('.lt-slide[inert]').count(),2);
  const caption=stage.locator('.lt-caption');
  await caption.waitFor();
  assert.equal(await caption.innerText(),title,'标题匹配当前窗口');
  assert.equal(await stage.locator('.lt-indicators [aria-current="true"]').getAttribute('aria-label'),'查看'+title);
  assert.ok(await caption.evaluate(el=>el.getBoundingClientRect().bottom<=
    el.closest('.lt-stage-panel').querySelector('.lt-slide:not([inert])').getBoundingClientRect().top+1),
  '标题及播放控件应位于当前窗口上方');
}
async function checkCarousel(p){
  const stage=p.locator('.lt-stage-panel'),summary=p.locator('.lt-metrics-card');
  const form=registration(p);
  const positions=()=>Promise.all([summary.boundingBox(),form.boundingBox()]);
  const original=await positions();
  const [banner,signup]=original,preview=await stage.boundingBox();
  assert.ok(banner.y+banner.height<=preview.y && Math.abs(banner.x-preview.x)<=1 &&
    Math.abs(banner.width-preview.width)<=1,'案例说明应横跨左侧示例窗口上方');
  assert.ok(signup.x>=preview.x+preview.width && signup.y<preview.y+preview.height &&
    signup.y+signup.height>preview.y,'注册表单位于轮播右侧');
  async function verify(title){
    await checkSlide(p,title);
    const now=await positions();
    assert.ok(original.every((box,i)=>Object.keys(box).every(k=>Math.abs(now[i][k]-box[k])<=1)),
      '切换窗口时说明横条和右侧注册表单应保持原位');
  }
  assert.equal(await stage.getByRole('tab').count(),0);
  assert.equal(await stage.locator('.lt-slide').count(),3);
  assert.ok(await stage.locator('.lt-slide').evaluateAll(slides=>slides.every(slide=>{
    const shell=getComputedStyle(slide),app=getComputedStyle(slide.querySelector('.lt-app'));
    return shell.borderWidth==='0px' && shell.padding==='0px' &&
      app.borderWidth==='1px' && parseFloat(app.borderRadius)>0;
  })),'每个窗口只由应用自身绘制 1px 圆角边框，外层不包边');
  assert.deepEqual(await summary.locator('.lt-metrics-row b').allTextContents(),['命题要素','论证关系','独立论证图']);
  const rows=await summary.locator('.lt-metrics-row > div').evaluateAll(items=>items.map(item=>{
    const mid=el=>{const r=el.getBoundingClientRect();return r.top+r.height/2;};
    const number=item.querySelector('strong'),label=item.querySelector('b');
    const rect=item.getBoundingClientRect();
    return {x:rect.x,y:mid(item),offset:Math.abs(mid(item)-mid(label)),size:parseFloat(getComputedStyle(label).fontSize),
      color:getComputedStyle(number).color.match(/\d+/g).map(Number)};
  }));
  assert.ok(rows.every((r,i)=>r.offset<1 && r.size>=14 && Math.abs(r.y-rows[0].y)<1 && (!i || r.x>rows[i-1].x)),
    '案例说明横条中的三个指标应从左到右排列，标签垂直居中');
  const [[red,rg],[gold,gg,gb],[gr,green]]=rows.map(row=>row.color);
  assert.ok(red>rg*2 && gold>gg && gg>gb*2 && green>gr*2,'三个指标数字依次为红、金黄、绿');
  await verify('互动试标');
  await button(stage,'上一张').click();
  await verify('七步协作流程');
  await button(stage,'下一张').click();
  await verify('互动试标');
  await button(stage,'查看四类命题示例').click();
  await verify('四类命题示例');
  await stage.press('End');
  await verify('七步协作流程');
  await stage.press('Home');
  await verify('互动试标');

  await p.emulateMedia({reducedMotion:'no-preference'});
  const active=stage.locator('.lt-slide:not([inert])');
  const bar=await active.locator('.lt-window-bar').boundingBox();
  const body=await active.locator('.lt-sandbox-grid').boundingBox();
  const x=bar.x+bar.width/2,y=bar.y+bar.height/2;
  await p.mouse.move(x,y);
  await p.mouse.down();
  await p.mouse.move(x-145,y,{steps:8});
  assert.ok((await active.locator('.lt-window-bar').boundingBox()).x<bar.x-50 &&
    (await active.locator('.lt-sandbox-grid').boundingBox()).x<body.x-50,'拖动时标题栏和内容应一起移动');
  await verify('互动试标');
  await p.mouse.up();
  await p.emulateMedia({reducedMotion:'reduce'});
  await verify('四类命题示例');
  await summary.hover();
  await p.mouse.wheel(-180,0);
  await verify('互动试标');
}
async function checkModernGestures(p){
  const stage=p.locator('.lt-stage-panel');
  assert.equal(await stage.getAttribute('data-playing'),'false');
  async function checkEdges(){
    assert.ok(await stage.evaluate(el=>{
      const front=el.querySelector('.lt-slide:not([inert])').getBoundingClientRect();
      const apps=[...el.querySelectorAll('.lt-slide[inert] > .lt-app')];
      const back=apps.map(app=>app.getBoundingClientRect());
      return back.some(r=>r.left<front.left && r.right>front.left) &&
        back.some(r=>r.right>front.right && r.left<front.right) && back.every(r=>r.height<front.height) &&
        apps.every(app=>{
          const opacity=getComputedStyle(app).opacity*getComputedStyle(app.parentElement).opacity;
          return opacity>0 && opacity<1 && getComputedStyle(app).visibility==='visible' &&
            app.querySelector('.lt-window-title')?.textContent.trim();
        });
    }),'左右两侧应露出缩小、淡化后的原窗口内容');
  }
  await checkEdges();

  // Use deterministic event times so a slow test runner cannot turn an
  // inertial tail into a separate swipe. Autoplay stays off throughout.
  const wheel=async samples=>stage.evaluate((el,samples)=>{
    for(const [timeStamp,deltaX] of samples){
      const event=new WheelEvent('wheel',{deltaX,bubbles:true,cancelable:true});
      Object.defineProperty(event,'timeStamp',{value:timeStamp});
      el.dispatchEvent(event);
    }
  },samples);
  await wheel([[1000,19],[1040,15],[1080,9],[1120,4]]);
  await checkSlide(p,'四类命题示例');
  await checkEdges();
  await wheel([[1140,21]]);
  await checkSlide(p,'七步协作流程');
  await wheel([[1150,-18]]);
  await checkSlide(p,'四类命题示例');
  const bar=await stage.locator('.lt-slide:not([inert]) .lt-window-bar').boundingBox();
  const x=bar.x+bar.width/2,y=bar.y+bar.height/2;
  await p.mouse.move(x,y);
  await p.mouse.down();
  await p.mouse.move(x+46,y+5,{steps:5});
  await p.mouse.up();
  await checkSlide(p,'互动试标');
}
async function checkAutoplay(pageFor,reducedMotion){
  const p=await pageFor(null,'overview');
  await p.emulateMedia({reducedMotion});
  // Start the page with a paused clock so loading and clicks never consume slide time.
  await p.clock.install({time:new Date()});
  await p.clock.pauseAt(new Date(Date.now()+1000));
  await p.reload();
  const playing=p.locator('.lt-stage-panel[data-playing=true]');
  const after=async(ms,title)=>{
    await p.clock.fastForward(ms);
    await checkSlide(p,title);
  };
  await after(12000,'互动试标');
  await p.locator('.studio-body>main').evaluate(el=>el.scrollTo({top:el.clientHeight,behavior:'instant'}));
  if(reducedMotion==='no-preference'){
    await playing.waitFor();
    await after(4999,'互动试标');
    await after(1,'四类命题示例');
    await after(3000,'四类命题示例');
    await button(p,'下一张').click();
    await checkSlide(p,'七步协作流程');
    // Manual navigation stops automatic rotation, even after leaving the controls.
    assert.equal(await playing.count(),0);
    await p.mouse.move(0,0);
    await after(6000,'七步协作流程');
    await button(p,'开始自动播放').click();
    await p.mouse.move(0,0,{steps:5});
    await playing.waitFor();
    await after(4999,'七步协作流程');
    await after(1,'互动试标');
    await button(p,'暂停自动播放').click();
  }
  await button(p,'开始自动播放').waitFor();
  await after(20000,'互动试标');
  await button(p,'开始自动播放').click();
  // The icon under the pointer is replaced when play changes to pause.
  await p.mouse.move(0,0,{steps:5});
  await playing.waitFor();
  await after(5000,'四类命题示例');
  const name=field(registration(p),'用户名');
  await name.focus();
  await playing.waitFor({state:'hidden'});
  await p.keyboard.press('4');
  await p.keyboard.press('ArrowLeft');
  await after(10000,'四类命题示例');
  assert.equal(await name.inputValue(),'4','在注册表单中输入不应激活左侧快捷键');
  assert.equal(await button(p.locator('.lt-window'),'GM').getAttribute('aria-pressed'),'false');
  await p.close();
}
async function checkPreviewScroll(p){
  const code=p.locator('.lt-sandbox-json pre');
  await code.hover();
  const main=p.locator('.studio-body>main');
  const top=await main.evaluate(el=>el.scrollTop);
  assert.ok(top>0);
  // The JSON preview can sit below the fold on a phone. Include any scroll
  // needed to reach it before sending a small upward wheel gesture.
  const second=await p.locator('.lt-hero').evaluate(el=>el.offsetHeight);
  if(top>second+1){
    await p.mouse.wheel(0,second-top);
    await waitForSecondScreen(p);
  }
  await p.mouse.wheel(0,-118);
  await p.waitForFunction(()=>document.querySelector('.studio-body>main').scrollTop===0);
  assert.equal(await code.evaluate(el=>el.scrollTop),0,'滚轮应滚动页面并保留 JSON 开头');
}
async function checkSplitLogin(pageFor){
  const p=await pageFor(null,'overview');
  await p.emulateMedia({reducedMotion:'no-preference'});
  const main=p.locator('.studio-body>main'),stage=p.locator('.lt-stage-panel');
  const actions=p.locator('.lt-hero-actions');
  const open=async origin=>{
    // Focus scrolling can displace the dialog after an otherwise correct first frame.
    const start=await p.evaluateHandle(()=>{
      const sample={frames:[]};
      const observer=new MutationObserver(()=>{
        const surface=document.querySelector('dialog[open] .login-surface');
        if(!surface)return;
        observer.disconnect();
        const rect=surface.getBoundingClientRect();
        const trigger=document.querySelector('.entry-login').getBoundingClientRect();
        Object.assign(sample,{x:rect.left,width:rect.width,buttonX:trigger.left,buttonWidth:trigger.width,
          viewport:innerWidth,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches});
        const dialog=surface.closest('dialog');
        if(dialog.dataset.origin!=='right' || sample.reduced)return;
        const pane=dialog.querySelector('.login-pane');
        const began=performance.now();
        const record=()=>{
          if(!surface.isConnected)return;
          sample.frames.push({elapsed:performance.now()-began,x:surface.getBoundingClientRect().left,
            form:pane.getBoundingClientRect().left,scroll:dialog.scrollLeft});
          requestAnimationFrame(record);
        };
        record();
      });
      observer.observe(document.body,{childList:true,subtree:true});
      return sample;
    });
    const d=await openLogin(p,origin);
    if(origin==='right')await p.keyboard.press('Tab');
    await d.evaluate(async el=>{
      await Promise.all(el.getAnimations({subtree:true}).map(animation=>animation.finished));
    });
    const initial=await start.jsonValue();
    await start.dispose();
    if(!initial.reduced){
      if(origin==='hero')assert.ok(Math.abs(initial.x-initial.buttonX)<1 && Math.abs(initial.width-initial.buttonWidth)<1,
        '首屏登录应从登录按钮展开');
      else{
        const {frames,viewport}=initial;
        const edge=viewport>800?viewport*.55:0;
        assert.ok(initial.x>=viewport-1,'其他登录入口应从视口右侧展开');
        assert.ok(frames.every(f=>f.scroll===0 && f.x>=edge-1 && f.form>=edge-1),
          '聚焦及切换输入框时，底板和表单全程不得越过目标左边界');
        const halfway=frames.find(f=>f.x<=(edge+viewport)/2);
        assert.ok(halfway?.elapsed>=220,'滑入前半段应平缓加速');
      }
    }
    assert.ok(await d.evaluate(el=>{
      const surface=el.querySelector('.login-surface');
      const r=surface.getBoundingClientRect();
      const radius=parseFloat(getComputedStyle(surface).borderTopLeftRadius);
      const content=el.querySelector('.case-auth').getBoundingClientRect();
      if(Math.abs(r.left+r.width/2-content.left-content.width/2)>1)return false;
      if(innerWidth<=800)return !radius && !r.top && !r.left && r.width===innerWidth && r.height===innerHeight;
      return Math.abs(r.left-innerWidth*.55)<1 && r.top>=16 && r.top<=24 && radius>=20 &&
        Math.abs(innerWidth-r.right-r.top)<1 && Math.abs(innerHeight-r.bottom-r.top)<1;
    }),'桌面悬浮面板三侧等距，手机使用全屏，表单居中');
    assert.ok(await d.evaluate(el=>{
      const surface=el.querySelector('.login-surface').getBoundingClientRect();
      const form=el.querySelector('.case-auth').getBoundingClientRect();
      const stacks=[...el.querySelectorAll('.login-lines')].map(stack=>
        [...stack.querySelectorAll(':scope > i')].map(line=>line.getBoundingClientRect()));
      if(stacks.length!==2 || stacks.some(lines=>lines.length!==8))return false;
      const [lights,steps]=stacks;
      if(lights.at(-1).bottom-lights[0].top>=steps[0].bottom-steps.at(-1).top)return false;
      // Both groups run from the card edge towards the form.
      if(lights.slice(1).some((line,i)=>line.top<=lights[i].bottom))return false;
      const gaps=steps.slice(1).map((line,i)=>steps[i].top-line.bottom);
      if(!gaps.every((gap,i)=>gap>0 && (!i || gap<gaps[i-1])))return false;
      return stacks.every((lines,index)=>{
        const inset=index?surface.bottom-lines[0].bottom:lines[0].top-surface.top;
        return Math.abs(inset-16)<1 && Math.abs(lines.at(-1).width-form.width)<1 &&
          lines.every((line,i)=>line.height>0 && (index?line.top>form.bottom:line.bottom<form.top) &&
            (!i || line.width<lines[i-1].width));
      });
    }),'上下各八条，从距边缘 16px 处缩至表单宽度。上方更紧凑，下方越接近表单越密');
    assert.ok(await d.evaluate(el=>{
      const plain=node=>['::before','::after'].every(side=>getComputedStyle(node,side).content==='none');
      return [...el.querySelectorAll('.login-pane,.login-surface,.login-lines')].every(plain) &&
        [...el.querySelectorAll('.login-lines > i')].every(line=>{
          const style=getComputedStyle(line),radius=line.getBoundingClientRect().height/2;
          return plain(line) && style.backgroundColor==='rgb(255, 255, 255)' &&
            style.backgroundImage==='none' && style.boxShadow==='none' &&
            [style.borderTopLeftRadius,style.borderTopRightRadius,style.borderBottomLeftRadius,style.borderBottomRightRadius]
              .every(value=>parseFloat(value)>=radius);
        });
    }),'登录卡片保留纯白圆头横条，无两侧纹理、反光和阴影');
    assert.ok(await d.locator('.login-lines').evaluateAll(stacks=>stacks.every(stack=>{
      const lines=[...stack.querySelectorAll(':scope > i')].map(line=>({
        opacity:Number(getComputedStyle(line).opacity),height:line.getBoundingClientRect().height
      }));
      const outer=lines[0],inner=lines.at(-1);
      return outer.opacity===1 && inner.opacity>0 && inner.height<outer.height &&
        lines.slice(1).every((line,i)=>line.opacity<lines[i].opacity && line.height<=lines[i].height);
    })),'上下两组白条从外到内由不透明逐条变淡，厚度不增加，最内侧更细且可见');
    assert.equal(await d.locator('.theme-picker').count(),0);
    assert.equal(await p.locator('.studio-bar .theme-picker').evaluate(el=>getComputedStyle(el).opacity),'0');
    return d;
  };
  await p.setViewportSize(desktop);
  await openLogin(p);
  await closeLogin(p,true); // Esc also works during the opening animation.
  await open('hero');
  await closeLogin(p);
  const home=await actions.boundingBox();
  const midway=await main.evaluate(async(el,y)=>{
    el.scrollTo({top:y,behavior:'instant'});
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    const box=el.querySelector('.lt-hero-actions').getBoundingClientRect();
    return {x:box.x,y:box.y,width:box.width,scroll:el.scrollTop};
  },home.y-85);
  assert.ok(midway.scroll>0 && Math.abs(midway.y+midway.scroll-home.y)<=1 &&
    midway.x===home.x && midway.width===home.width,'下滑时主屏按钮应随内容等距上移且宽度不变');
  await p.waitForFunction(()=>document.querySelector('.studio-body>main').scrollTop===0);
  await p.mouse.move(20,home.y);
  await p.mouse.wheel(0,96);
  await waitForSecondScreen(p);
  for(const [width,height] of [entrySizes[0],entrySizes[3],entrySizes[4]]){
    await p.setViewportSize({width,height});
    await main.evaluate(el=>el.scrollTo({top:el.querySelector('.lt-hero').offsetHeight,behavior:'instant'}));
    await waitForSecondScreen(p);
    const top=await reachLoginLink(p);
    const before=await stage.locator('.lt-caption').innerText();
    const d=await open('right');
    assert.equal(await stage.getAttribute('data-playing'),'false','登录时轮播必须暂停');
    await field(d,'密码').fill('test-login');
    await button(d,'显示密码').click();
    assert.equal(await field(d,'密码').getAttribute('type'),'text');
    await button(d,'隐藏密码').click();
    assert.equal(await field(d,'密码').getAttribute('type'),'password');
    await closeLogin(p);
    assert.equal(await main.evaluate(el=>el.scrollTop),top,'关闭后应留在第二屏原位置');
    assert.equal(await stage.locator('.lt-caption').innerText(),before);
    await p.emulateMedia({reducedMotion:'reduce'});
  }
  const form=registration(p);
  const ready=()=>p.waitForFunction(()=>{
    const input=document.querySelector('form[aria-label="注册账号"] input[name="username"]');
    const box=input?.getBoundingClientRect();
    return box && input===document.activeElement && input.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));
  });
  await main.evaluate(el=>el.scrollTo({top:0,behavior:'instant'}));
  await button(actions,'注册').click();
  await ready();
  await field(form,'用户名').fill('注册草稿');
  await reachLoginLink(p);
  const d=await openLogin(p,'right');
  assert.equal(await field(d,'用户名').inputValue(),'','登录和注册不共用输入');
  await field(d,'密码').fill('login-only');
  await button(d,'注册新账号').click();
  await d.waitFor({state:'hidden'});
  await ready();
  assert.equal(await field(form,'用户名').inputValue(),'注册草稿');
  assert.equal(await field(form,'密码').inputValue(),'','登录密码不能带入注册表单');
  await p.close();
}
async function checkLoginArrival(pageFor,actor){
  const p=await pageFor(null,'overview');
  await p.emulateMedia({reducedMotion:'no-preference'});
  const dialog=await openLogin(p);
  await field(dialog,'用户名').fill(actor.username);
  await button(dialog,'登录').click();
  await dialog.getByRole('alert').waitFor();
  assert.equal(await p.locator('.login-arriving').count(),0);
  await field(dialog,'密码').fill(actor.password);
  await button(dialog,'登录').click();
  await p.locator('.login-arriving .login-split').waitFor();
  await p.keyboard.press('Escape');
  const welcome=p.locator('.login-welcome');
  await welcome.waitFor();
  assert.equal(await welcome.textContent(),'欢迎回来，'+actor.username);
  await p.locator('.studio-rail').waitFor();
  await welcome.waitFor({state:'detached'});
  await button(p,actor.username).waitFor();
  await p.close();
}
async function checkSandbox(p,key){
  await explore(p);
  const stage=p.locator('.lt-stage-panel');
  await checkCarousel(p);
  if(key==='legaltech')await checkModernGestures(p);
  const panel=p.getByRole('group',{name:'裁判理由试标'});
  const json=async()=>JSON.parse(await panel.locator('pre').innerText());
  const prose=panel.locator('.lt-statute-prose');
  const first=prose.locator('mark').first();
  const baseline=await json();
  assert.equal(await prose.textContent(),example.text.slice(example.props[6].start,example.props[8].end));
  const offset=example.props[6].start;
  assert.deepEqual(baseline.props,example.props.slice(6,9).map(({id,label,start,end})=>({
    id,label,start:start-offset,end:end-offset,text:example.text.slice(start,end)
  })));
  assert.deepEqual(baseline.rels,[example.rels[3]]);
  assert.equal(await panel.locator('.lt-support code').innerText(),'S(p7, p8)');
  if(key==='avantgarde'){
    assert.ok(await first.evaluate(mark=>{
      const style=getComputedStyle(mark);
      return style.borderLeftWidth==='0px' && style.borderTopWidth==='0px' && style.color==='rgb(255, 255, 255)' && style.backgroundColor==='rgb(30, 58, 138)';
    }),'先锋原文只使用色底和下划线');
  }
  for(const [i,label] of ['SF','SM','GF','GM'].entries()){
    const hotkey=String(i+1);
    assert.ok((await panel.locator('[aria-keyshortcuts="'+hotkey+'"]').innerText()).includes(label));
    if(!i)await first.click();
    assert.equal(await first.getAttribute('aria-pressed'),'true');
    await p.keyboard.press(hotkey);
    const draft=await json();
    assert.equal(draft.props[0].label,label);
    assert.equal(await first.getAttribute('data-label-base'),label);
    assert.equal(draft.rels.length,label==='SF'?1:0,'改动原命题时不再展示示例推理');
  }
  await button(panel,'重置').click();
  await prose.locator('mark').nth(1).click();
  await p.keyboard.press('2');
  assert.equal((await json()).props[1].label,'SM');
  assert.match(await panel.locator('.lt-support').textContent(),/已移除/);
  await button(panel,'重置').click();
  // Select a partial phrase through nested text. Badge text must not alter coordinates.
  await first.locator('.lt-tag-head').evaluate(el=>{
    const range=document.createRange();
    range.selectNodeContents(el);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    el.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));
  });
  p.once('dialog',d=>d.accept());
  await panel.locator('.lt-tag-btn').first().click();
  const partial=await json();
  assert.equal(partial.props[0].text,baseline.props[0].text.slice(0,4));
  assert.equal(partial.props[0].end,4);
  assert.equal(partial.rels.length,0);
  assert.equal(partial.props[0].id,'P10');
  await button(panel,'撤销').click();
  assert.deepEqual(await json(),baseline);
  await button(panel,'重置').click();
  assert.deepEqual(await json(),baseline);
  await first.press('Enter');
  await button(panel,'移除标注').click();
  assert.equal((await json()).rels.length,0);
  await button(panel,'重置').click();
  await stage.press('ArrowRight');
  await checkSlide(p,'四类命题示例');
  const preview=p.locator('.lt-window');
  await p.keyboard.press('4');
  assert.equal(await button(preview,'GM').getAttribute('aria-pressed'),'true');
  await p.keyboard.press('4');
  await p.keyboard.press('ArrowRight');
  await checkSlide(p,'七步协作流程');
  await p.locator('.studio-body>main').evaluate(el=>el.scrollTo({top:0,behavior:'instant'}));
  await explore(p);
  await p.keyboard.press('ArrowLeft');
  await checkSlide(p,'四类命题示例');
  if(key==='avantgarde'){
    const colors=await preview.locator('mark').evaluateAll(marks=>Object.fromEntries(marks.map(mark=>[
      mark.dataset.labelBase,getComputedStyle(mark).backgroundColor.match(/\d+/g).map(Number)
    ])));
    assert.ok(colors.SF[2]>colors.SF[1] && colors.GM[1]>colors.GM[0] && colors.GM[2]-colors.GM[1]<10,'先锋法理分别用蓝色和青色区分 SF 和 GM');
  }
  const rules=preview.getByRole('button',{name:/合同义务/});
  await rules.click();
  await rules.press('4');
  assert.equal(await preview.locator('mark[data-label-base="GM"]:not(.is-dim)').count(),3,'法条 GM-L 应按一般规范筛选');
  await button(preview,'全部').click();
  await preview.getByRole('button',{name:/四类命题示例/}).click();
  await button(stage,'下一张').click();
  await checkSlide(p,'七步协作流程');
  assert.equal(await p.locator('.lt-flow li').count(),7);
  await button(stage,'下一张').click();
  await checkSlide(p,'互动试标');
  await p.locator('.studio-body>main').evaluate(el=>el.scrollTo(0,0));
}
async function checkWidth(p,label){
  const extra=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
  assert.ok(extra<=1,label+' 横向溢出 '+extra+'px');
}
async function shot(p,name){
  if(process.env.QA_EVIDENCE_DIR)
    await p.screenshot({path:process.env.QA_EVIDENCE_DIR+'/'+name+'.png',animations:'disabled'});
}

await runBrowserCheck(async({api,pageFor,account})=>{
  await checkAutoplay(pageFor,'no-preference');
  await checkAutoplay(pageFor,'reduce');
  const teacher=await account('陈老师'),writer=await account('课堂标注示例用户');
  await checkSplitLogin(pageFor);
  await checkLoginArrival(pageFor,teacher);
  await promoteLead(api,teacher);
  await promoteTeacher(api,teacher);
  let {case:item}=await api('/cases',teacher,{
    title:example.title+'（关系标注中）',type:'普通裁判文书',text:example.text,
    reviewerId:teacher.id,annotatorIds:[writer.id]
  });
  async function update(user,action,data){
    item=(await api('/cases/'+item.id+'/'+action,user,{revision:item.revision,...data})).case;
  }
  const spans=example.props.map(({start,end})=>({start,end}));
  await update(writer,'cuts',{spans,submit:true});
  await update(teacher,'unify',{spans});
  await update(writer,'elements',{props:example.props,submit:true});
  await update(teacher,'approve-elements',{});
  await update(writer,'annotations',{props:example.props,rels:example.rels.slice(0,6),submit:false});

  const visitor=await pageFor(null,'overview');
  await visitor.emulateMedia({reducedMotion:'reduce'});
  await visitor.evaluate(()=>localStorage.setItem('argument-showcase-theme-v1','showcase'));
  await visitor.reload();
  await button(visitor.locator('.lt-hero'),'注册').waitFor();
  await checkThemeMenu(visitor);
  await selectTheme(visitor,'classic','经典原版');
  const dialog=await openLogin(visitor);
  await field(dialog,'用户名').fill('访客试填');
  await field(dialog,'密码').fill('draft-password');
  await visitor.setViewportSize(desktop);
  for(const [key,name] of dialogThemes){
    await selectTheme(visitor,key,name,dialog);
    assert.equal(await field(dialog,'用户名').inputValue(),'访客试填');
    assert.equal(await field(dialog,'密码').inputValue(),'draft-password');
    assert.ok(await button(dialog,'登录').evaluate(submit=>
      submit.offsetWidth>submit.parentElement.clientWidth/2),'登录按钮占主位');
  }
  await closeLogin(visitor);
  for(const [key,name] of themes){
    await visitor.setViewportSize(desktop);
    await selectTheme(visitor,key,name);
    {
      await visitor.locator('.lt-sandbox-json pre').waitFor();
      assert.equal(await visitor.locator('.studio-rail').count(),0);
      await checkSandbox(visitor,key);
      assert.deepEqual(await visitor.locator('.lt-metrics-row strong').allTextContents(),['13','10','2']);
      if(key==='blueprint'){
        const fieldStyle=await visitor.locator('.argument-field').evaluate(el=>{
          const style=getComputedStyle(el);
          return {backgroundImage:style.backgroundImage,backgroundSize:style.backgroundSize};
        });
        assert.match(fieldStyle.backgroundImage,/linear-gradient/);
        assert.doesNotMatch(fieldStyle.backgroundImage,/radial-gradient/);
        assert.match(fieldStyle.backgroundSize,/24px 24px/);
        assert.equal(await visitor.locator('.lt-slide:not([inert]) .lt-window-bar').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(11, 42, 69)');
        const radii=await visitor.locator('.lt-app,.lt-metrics-card,.lt-tag-btn').evaluateAll(items=>
          items.map(el=>parseFloat(getComputedStyle(el).borderTopLeftRadius)));
        assert.ok(radii.length>=3 && radii.every(radius=>radius>=2 && radius<=3),
          '法理蓝图应使用 2 至 3px 的制图式小圆角');
      }
      if(key==='avantgarde')assert.doesNotMatch(await visitor.locator('.lt-showcase').innerText(),/荧光笔|棉纸/);
      const fonts=await visitor.evaluate(async()=> (await document.fonts.load('500 13px "Workspace Mono"','1234')).length);
      assert.ok(fonts>0,'应能从本机加载等宽数字');
      await shot(visitor,name+'访客首页');
    }
    await visitor.locator('.studio-body>main').evaluate(el=>el.scrollTo(0,0));
    for(const [width,height] of entrySizes){
      await visitor.setViewportSize({width,height});
      await checkWidth(visitor,name+'首页 '+width);
      assert.ok(await visitor.locator('.lt-hero-copy').evaluate(copy=>{
        const group=copy.getBoundingClientRect(),hero=copy.parentElement.getBoundingClientRect();
        return Math.abs(group.top+group.height/2-hero.top-hero.height*.4)<1;
      }),name+' '+width+'px 主屏标题和按钮整体应位于可用高度的 40% 处');
      if(key==='legaltech')assert.ok(await visitor.locator('.lt-hero-sub').evaluate(el=>{
        const top=el.previousElementSibling.getBoundingClientRect().bottom;
        const sub=el.getBoundingClientRect();
        const bottom=el.nextElementSibling.getBoundingClientRect().top;
        return sub.top>top && Math.abs(sub.top-top-2*(bottom-sub.bottom))<1;
      }),width+'px 副标题到标题及按钮的间距应为 2:1');
      assert.ok(await visitor.locator('#showcase-title').evaluate(async title=>{
        await document.fonts.ready;
        const style=getComputedStyle(title);
        return parseFloat(style.fontSize)<=(innerWidth<=390?34:48) &&
          title.offsetHeight<=parseFloat(style.lineHeight)+1 && title.scrollWidth<=innerWidth-32;
      }),name+' '+width+'px 主标题应紧凑、单行显示并保留两侧边距');
      if(width===390 || width===1280)await shot(visitor,name+'主屏'+width);
      await checkEntry(visitor);
      if(key==='legaltech'){
        assert.equal(await visitor.locator('.login-example').count(),0,'登录时不再显示案件讲解');
        assert.doesNotMatch(await dialog.textContent(),/劳务合同纠纷|P6 与 P8/);
      }
      if(width===390 || width===1280)await shot(visitor,name+'首页登录'+width);
      await closeLogin(visitor);

      if(width<=1000 && await button(visitor,'展开 JSON').isVisible()){
        await button(visitor,'展开 JSON').click();
        await visitor.locator('.studio-body>main').evaluate(el=>el.scrollTo({top:0,behavior:'instant'}));
      }
      assert.ok(await visitor.locator('.lt-sandbox-json pre').evaluate(
        el=>el.scrollWidth<=el.clientWidth+1 && el.scrollHeight<=el.clientHeight+1 && el.clientHeight>90),
      'JSON 必须完整显示，无需在面板内滚动');
      const inks=await visitor.locator(key==='avantgarde'?'.lt-tag-btn':'.lt-tag-btn kbd').evaluateAll(keys=>
        keys.filter(el=>el.clientWidth>0 || el.getClientRects().length).map(el=>getComputedStyle(el).backgroundColor));
      assert.equal(new Set(inks).size,4,name+' '+width+'px 应保留四色键帽');
      if(width===390 || width===1280){
        await scrollToSandbox(visitor);
        await shot(visitor,name+'首页试标'+width);
        if(width===1280)assert.ok(await visitor.locator('.lt-sandbox-json').evaluate(el=>{
          const rect=el.getBoundingClientRect();
          return rect.top>=0 && rect.bottom<=innerHeight;
        }),'投影画面可同时看到命题和关系');
        await checkPreviewScroll(visitor);
      }
    }
  }
  await visitor.close();

  const instructor=await pageFor(teacher,'overview');
  await instructor.emulateMedia({reducedMotion:'reduce'});
  await instructor.setViewportSize(desktop);
  for(const [key,name] of themes){
    const p=await pageFor(writer,'overview');
    await p.emulateMedia({reducedMotion:'reduce'});
    await p.setViewportSize(desktop);
    await selectIdentity(p,'researcher');
    await button(p,'继续标注').waitFor();
    await selectTheme(p,key,name);
    await p.reload();
    await button(p,'切换展示主题，当前为'+name).waitFor();
    await button(p,'继续标注').waitFor();
    if(key!=='classic') await shot(p,name+'工作概览');
    await p.setViewportSize(phone);
    await checkWidth(p,name+'概览');
    assert.ok(await p.locator('.studio-bar').evaluate(el=>el.clientHeight<65));
    assert.ok(await p.locator('.title-suffix').evaluate(el=>el.getClientRects().length===1));
    await p.setViewportSize(desktop);
    await button(p,'案件工作台').click();
  await button(p,'我参与的').click();
    await p.getByRole('heading',{name:'案件工作台',exact:true}).waitFor();
    await p.setViewportSize({width:375,height:812});
    const filters=await p.locator('.case-queue select').evaluateAll(items=>items.map(el=>{
      const r=el.getBoundingClientRect();
      return [r.y,r.height];
    }));
    assert.equal(filters.length,3);
    assert.ok(filters.every(([y,h])=>y===filters[0][0] && h===filters[0][1] && h>=36));
    await p.setViewportSize(desktop);
    assert.equal(await button(p,'课堂讲解').count(),0);
    await selectTheme(instructor,key,name);
    await button(instructor,'课堂讲解').click();
    const lesson=instructor.getByRole('dialog',{name:'课堂讲解',exact:true});
    const project=button(lesson,'放映'),exit=button(lesson,'退出讲解');
    await exit.hover();
    const box=btn=>btn.evaluate(el=>el.getBoundingClientRect().height);
    assert.ok(Math.abs(await box(project)-await box(exit))<=3,name+' 讲解操作应等高');
    assert.ok(await exit.evaluate(el=>{
      const style=getComputedStyle(el);
      return style.paddingLeft===style.paddingRight && style.borderLeftColor===style.borderRightColor;
    }),'分隔线应位于退出按钮的悬停范围外');
    if(key==='avantgarde')assert.ok(await project.evaluate(el=>getComputedStyle(el).borderTopWidth==='2px'));
    await button(lesson,'完整论证图').click();
    await button(lesson,'图节点 p10').waitFor();
    if(key==='legaltech')await shot(instructor,'现代法科讲解全图');
    await button(lesson,'退出讲解').click();
    await lesson.waitFor({state:'hidden'});
    await p.locator('.studio-table').waitFor();
    const sort=p.getByRole('columnheader',{name:/案件名称/}).getByRole('button');
    await sort.click();
    assert.ok(await sort.evaluate(b=>getComputedStyle(b).color===getComputedStyle(b.querySelector('span')).color));
    await button(p,'继续标注').click();
    await button(p,'图节点 p13').waitFor();
    assert.equal(await p.getByRole('button',{name:/切换展示主题/}).count(),0);
    assert.ok(await p.locator('.case-focus-bar').evaluate(el=>el.clientHeight<70),name+'桌面顶栏');
    assert.ok(await button(p,'案件信息').evaluate(el=>el.innerText.startsWith('案件信息')),name+' 案件信息用连续文本显示');
    const dossier=p.locator('.classic-dossier');
    if(key==='classic'){
      await dossier.waitFor();
      assert.ok((await dossier.boundingBox()).height<=44);
      await button(dossier,'卷宗索引与页边批注').click();
      const index=dossier.getByRole('dialog');
      await index.waitFor();
      assert.deepEqual(await dossier.locator('.classic-dossier-facts>div').evaluateAll(items=>
        items.map(item=>item.dataset.record)),['source','case-number','evidence','clause','revision'],
      '经典原版应显示完整的卷宗索引');
      assert.match(await dossier.locator('.classic-dossier-spine').innerText(),/阅读进度\s*\d+%/);
      assert.match(await dossier.locator('[data-record=source]').innerText(),/案件创建记录/);
      assert.match(await dossier.locator('[data-record=case-number]').innerText(),/内部记录 #/);
      assert.match(await dossier.locator('[data-record=evidence]').innerText(),/未编证据号/);
      assert.doesNotMatch(await dossier.locator('[data-record=evidence]').innerText(),/证据[一二三四五六七八九十0-9A-Za-z]+号/,
        '原文没有证据编号时不得生成假编号');
      assert.match(await dossier.locator('[data-record=clause]').innerText(),/GM-L 规范 × 3/);
      assert.match(await dossier.locator('[data-record=revision] b').innerText(),/^r\d+/);
      const notes=dossier.locator('.classic-dossier-margin li');
      assert.equal(await notes.count(),8);
      assert.ok(await notes.locator('p').evaluateAll(lines=>lines.every(el=>
        parseFloat(getComputedStyle(el).fontSize)>=14 && el.clientWidth>=el.scrollWidth-1 && el.clientHeight>=el.scrollHeight-1)));
      assert.equal(await notes.nth(2).locator('p').textContent(),example.text.slice(example.props[2].start,example.props[2].end));
      assert.match(await dossier.locator('.classic-dossier-margin').innerText(),/页边批注/);
      await captureEvidence(index,'完整卷宗与批注');
      await button(index,'下一页').click();
      assert.equal(await notes.count(),5);
      await button(index,'关闭详情').click();
      await p.setViewportSize({width:1280,height:720});
      await p.waitForFunction(()=>document.querySelector('.graph-editor-scroll')?.clientHeight>=270);
      await shot(p,'经典原版短屏画布');
      await p.setViewportSize(desktop);
    }else{
      assert.equal(await dossier.count(),0,'卷宗索引只应出现在经典原版');
    }
    await checkWidth(p,name+'标注');
    const p1=button(p,'图节点 p1');
    const firstMark=p.locator('.marked-prose mark[data-number=p1]');
    const firstUnit=p.locator('.case-unit').first();
    for(const target of [firstMark,firstUnit,p1])assert.equal(await target.getAttribute('data-label-base'),'GM','GM-L 必须映射为一般规范');
    if(key==='legaltech'){
      const ink=await firstUnit.locator('.unit-label').evaluate(el=>getComputedStyle(el).color);
      assert.equal(await firstMark.evaluate(el=>getComputedStyle(el,'::before').color),ink);
      assert.equal(await p1.locator('.ge-type-mark').evaluate(el=>getComputedStyle(el).stroke),ink);
      assert.ok(await firstMark.evaluate(el=>getComputedStyle(el.parentElement).fontFamily.includes('serif')));
    }else if(key==='blueprint'){
      const wire=p.locator('.ge-edge:not(.edge-A)').first();
      assert.equal(await wire.evaluate(el=>getComputedStyle(el).stroke),'rgb(11, 95, 137)');
      const canvas=await p.locator('.ge-canvas').evaluate(el=>getComputedStyle(el).backgroundImage);
      assert.match(canvas,/linear-gradient/);
      assert.doesNotMatch(canvas,/radial-gradient/);
    }else if(key==='avantgarde'){
      const wire=p.locator('.ge-edge:not(.edge-A)').first();
      assert.equal(await wire.evaluate(el=>getComputedStyle(el).stroke),'rgb(17, 17, 17)');
      assert.equal(await p.locator('.version-summary summary').evaluate(el=>getComputedStyle(el).color),'rgb(17, 17, 17)');
    }
    await shot(p,name+'关系标注');
    await p.setViewportSize(phone);
    const tab=name=>p.getByRole('tab',{name,exact:true});
    await tab('论证图').waitFor();
    assert.equal(await tab('论证图').getAttribute('aria-selected'),'true');
    if(key==='classic'){
      await dossier.getByText('原文长度').waitFor();
      await button(dossier,'卷宗索引与页边批注').click();
      const index=dossier.getByRole('dialog');
      await index.getByText(/p13 ·/).waitFor();
      assert.ok(await index.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await p.keyboard.press('Escape');
      await index.waitFor({state:'detached'});
    }
    await checkWidth(p,name+'手机标注');
    await button(p,'更多').click();
    assert.ok(await button(p,'下一条').evaluate(el=>el.innerText.includes('下一条')),name+' 手机菜单保留下一条文字');
    await p.keyboard.press('Escape');
    assert.ok(await p.locator('.workflow-steps li[aria-current]').evaluate(el=>
      parseFloat(getComputedStyle(el,'::after').width)>=12),name+' 当前阶段后应有可见连线');
    assert.ok(await p.locator('.version-summary summary').evaluate(el=>
      el.getBoundingClientRect().bottom+scrollY<=innerHeight),name+' 手机首屏应完整显示命题角色');
    await tab('原文').click();
    await p.locator('.marked-original').waitFor();
    const report=button(p.locator('.marked-original'),'反馈原文范围');
    await report.click();
    const feedback=p.getByRole('dialog',{name:'反馈原文范围'});
    await feedback.waitFor();
    assert.ok(await feedback.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await p.keyboard.press('Escape');
    await feedback.waitFor({state:'hidden'});
    if(key==='classic'){
      await dossier.getByText('阅读进度').waitFor();
      await p.getByRole('region',{name:'编号原文'}).evaluate(el=>el.scrollTop=el.scrollHeight);
      await dossier.getByText('100%',{exact:true}).waitFor();
    }
    await tab('原文').press('ArrowRight');
    await p.locator('.case-unit').first().waitFor();
    await tab('论证图').click();
    await button(p,'图节点 p13').waitFor();
    if(key==='avantgarde')assert.ok(await p.locator('.ge-overview').evaluate(map=>{
      const canvas=map.closest('.ge-canvas').getBoundingClientRect(),bounds=map.getBoundingClientRect();
      return canvas.right-bounds.right>=8 && canvas.bottom-bounds.bottom>=8;
    }),'小地图及右下阴影应有余量');
    await shot(p,name+'手机论证图');
    await p.setViewportSize(desktop);
    await button(p,'返回案件列表').click();
    await button(p,'裁定练习（本机示例）').click();
    await p.getByRole('heading',{name:'复核清单'}).waitFor();
    assert.equal(await button(p,'案件工作台').getAttribute('aria-current'),'page');
    assert.equal(await currentIdentity(p),'researcher');
    assert.equal(await field(p,'演示角色').count(),0);
    assert.equal(await p.locator('.review-premises li').count(),6);
    await button(p,'采用版本 B').click();
    await field(p,'裁定理由').fill('检查切换案例的未保存保护');
    p.once('dialog',d=>d.dismiss());
    await p.locator('.review-index button').nth(1).click();
    assert.equal(await field(p,'裁定理由').inputValue(),'检查切换案例的未保存保护');
    await button(p,'保存裁定草稿').click();
    await p.locator('.page-notice').waitFor();
    assert.equal(await p.locator('.toast').count(),0);
    if(key==='avantgarde'){
      const disabled=button(p,'导出裁定记录与历史');
      assert.ok(await disabled.isDisabled());
      assert.ok(await disabled.evaluate(el=>getComputedStyle(el).boxShadow==='none' && getComputedStyle(el).opacity==='1'));
      await captureEvidence(p.locator('body'),'先锋法理裁定练习');
      await selectIdentity(p,'student');
      await button(p,'自主练习').click();
      await button(p,'保存标注草稿').click();
      const notice=p.locator('.version-summary .practice-notice');
      await notice.waitFor();
      assert.match(await notice.innerText(),/草稿已保存/);
      assert.equal(await p.locator('.toast').count(),0,'练习页的提示不应盖住底栏');
      await button(p,'开始新的独立练习').click();
      await button(p,'确认开始').click();
      await notice.filter({hasText:'新练习已开始'}).waitFor();
      assert.equal(await p.locator('.toast').count(),0,'新建后继续使用底栏提示');
    }
    await p.close();
  }
  await button(instructor,'标注指南').click();
  await instructor.locator('.guide-grid:not(.guide-grid-aux)').waitFor();
  assert.equal(await instructor.locator('.import-area input').count(),0);
  await instructor.close();
  const studentPage=await pageFor(writer,'overview');
  await button(studentPage,'标注指南').click();
  await studentPage.locator('.guide-grid:not(.guide-grid-aux)').waitFor();
  assert.equal(await currentIdentity(studentPage),'student');
  const upload=studentPage.locator('.import-area input');
  const main=studentPage.locator('.studio-body>main');
  const chooser=button(studentPage,'选择文件');
  const preview=studentPage.getByRole('dialog',{name:'导入预览',exact:true});
  const position=()=>main.evaluate(el=>[el.scrollTop,el.querySelector('.guide-heading').getBoundingClientRect().top]);
  await main.evaluate(el=>el.scrollTop=40);
  const beforeImport=await position();
  await upload.setInputFiles({name:'导入预览.txt',mimeType:'text/plain',buffer:Buffer.from('待核对指南')});
  const activate=button(preview,'确认规则并新建练习');
  await field(preview,'指南版本').waitFor();
  const actionPosition=()=>activate.evaluate(el=>[el.offsetLeft,el.offsetTop,el.offsetWidth,el.offsetHeight]);
  const beforeValidation=await actionPosition();
  await activate.click();
  await preview.getByRole('alert').waitFor();
  assert.deepEqual(await actionPosition(),beforeValidation,'指南校验失败不推动确认按钮');
  await field(preview,'指南版本').fill('v1.2');
  assert.equal(await studentPage.getByRole('alert').count(),0);
  await field(preview,'指南名称').clear();
  await activate.click();
  await preview.getByRole('alert').waitFor();
  await button(preview,'取消导入').click();
  await preview.waitFor({state:'detached'});
  assert.equal(await studentPage.getByRole('alert').count(),0);
  assert.ok(await chooser.evaluate(el=>el===document.activeElement));
  assert.deepEqual(await position(),beforeImport);
  await upload.setInputFiles({name:'损坏.json',mimeType:'application/json',buffer:Buffer.from('{')});
  await preview.getByRole('alert').filter({hasText:'无法解析指南 JSON'}).waitFor();
  assert.ok(await activate.isDisabled());
  await studentPage.keyboard.press('Escape');
  await preview.waitFor({state:'detached'});
  assert.ok(await chooser.evaluate(el=>el===document.activeElement));
  assert.deepEqual(await position(),beforeImport);
  await main.evaluate(node=>node.scrollTop=node.scrollHeight);
  assert.ok(await main.evaluate(node=>node.scrollTop>0));
  await selectTheme(studentPage,'avantgarde','先锋法理');
  await button(studentPage,'我的作业').click();
  await studentPage.getByRole('heading',{name:'我的作业',exact:true}).waitFor();
  assert.equal(await main.evaluate(node=>node.scrollTop),0);
  await studentPage.close();
  console.log('PASS  主题回退、四主题主屏与登录弹窗、法理蓝图制图视觉、两屏吸附、试标草稿、说明横条与注册表单、轮播和输入隔离、四色键帽、离线字体、三栏标签、手机首屏、裁定练习与禁用态');
});
