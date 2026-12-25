import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {classroomExample,lectureModel,premiseLeaves} from './lectureModel.js';
import {GUIDE_EXAMPLE} from './data';
import {caseRequest} from './CaseApi';
import Icon from './Icon';
import GraphCanvas from './GraphCanvas';
import './graphEditor.css';
import './lectureRoom.css';

const answerLabel={S:'结论',M:'匹配依据',A:'反对对象',J:'关系',I:'关系'};
const question={S:'这些理由支持什么结论？',M:'可以匹配哪一项一般判断？',A:'它反对哪一个判断或推理？',J:'这些命题是什么关系？',I:'这些命题是什么关系？'};

function Statement({node}){
  return <div className="lesson-statement">
    <div>{node.number} · {node.name}</div>
    <p>{node.content}</p>
  </div>;
}

function ReasoningStep({step,model,shown,onReveal,visit}){
  const {byId}=model;
  const output=useRef(null);
  useLayoutEffect(()=>{
    if(shown)output.current.scrollIntoView({block:'nearest'});
  },[shown]);
  const premises=premiseLeaves(step,byId);
  const nested=step.sources.map(id=>byId.get(id)).filter(n=>n?.kind==='relation');
  const target=byId.get(step.target);
  // J and I only group members. They have no implied conclusion or direction.
  return <div className="lesson-proof" data-many={premises.length>2} data-shown={shown}>
    {nested.length>0 && <div className="lesson-citations">
      {nested.map(r=><button key={r.id} className="lesson-cite" onClick={()=>visit(r.id)} title="回看引用的关系">
        <span>回看 {r.number} · {r.name}</span>{' '}<code>{r.label}</code>
      </button>)}
    </div>}
    <div className="lesson-leaves">{premises.map(n=><Statement node={n} key={n.id}/>)}</div>
    <div className="lesson-joint" data-relation={step.base}>
      <span>{step.number} · {shown||target?step.name:'?'}</span>
    </div>
    <div ref={output} className="lesson-output" aria-live="polite">
      {!shown?<button className="lesson-guess" onClick={onReveal}>
        <span>{question[step.base]}</span><small>点击揭晓 <kbd>空格</kbd></small></button>
      :<>
        {target?.kind==='prop'?<Statement node={target}/>
        :target?<button className="lesson-cite lesson-reference" title="回看被反对的关系" onClick={()=>visit(target.id)}>
          <span>{target.number} · {target.name} ↗</span><code>{target.label}</code>
          <p>{byId.get(target.target)?.content}</p></button>
        :<div className="lesson-statement"><div>{step.number} · {step.label}</div>
          <p>{step.description||step.name}</p></div>}
        {target && (step.note || target.note) && <p className="lesson-note"><strong>讲评提示：</strong>{step.note || target.note}</p>}
      </>}
    </div>
  </div>;
}

// Keep pointer updates local to the overlay. On the reasoning board it
// scrolls with the proof, so a circle stays on the words it marks.
function InkLayer({active}) {
  const [strokes,setStrokes]=useState([]);
  const pen=useRef(null);
  function start(e) {
    if(!active || !e.isPrimary || e.button!==0 || pen.current!==null)return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    pen.current=e.pointerId;
    const box=e.currentTarget.getBoundingClientRect();
    const point=(e.clientX-box.left)+' '+(e.clientY-box.top);
    setStrokes(lines=>[...lines,'M'+point+'L'+point]);
  }
  function trace(e) {
    if(pen.current!==e.pointerId)return;
    const box=e.currentTarget.getBoundingClientRect();
    const samples=e.nativeEvent.getCoalescedEvents?.();
    const segment=(samples?.length?samples:[e]).map(p=>'L'+(p.clientX-box.left)+' '+(p.clientY-box.top)).join('');
    setStrokes(lines=>[...lines.slice(0,-1),lines.at(-1)+segment]);
  }
  function stop(e) {
    if(pen.current===e.pointerId)pen.current=null;
  }
  return <svg className="lesson-ink" aria-hidden="true" data-active={active}
    onPointerDown={start} onPointerMove={trace} onPointerUp={e=>{trace(e);stop(e);}}
    onPointerCancel={stop} onLostPointerCapture={stop}>
    {strokes.map((line,i)=><path key={i} d={line}/>)}
  </svg>;
}

function Timeline({steps,index,choose}){
  const track=useRef(null);
  useLayoutEffect(()=>{
    const row=track.current;
    const active=row?.querySelector('[aria-current]');
    if(!active)return;
    row.scrollLeft=active.offsetLeft+(active.offsetWidth-row.clientWidth)/2;
  },[index,steps.length]);
  return <div className="lesson-track" ref={track} role="group" aria-label="讲解进度">
    {steps.map((step,i)=><button key={step.id} aria-label={'第 '+(i+1)+' 步'} aria-current={index===i?'step':undefined}
      onClick={()=>choose(i)}>{i+1}</button>)}
  </div>;
}

// Load the two private lists independently, and only fetch a graph on selection.
function LessonPicker({current,token,value,onChange}){
  const [cases,setCases]=useState([]);
  const [standards,setStandards]=useState([]);
  const [status,setStatus]=useState('');
  const pending=useRef(null);
  useEffect(()=>{
    if(!token)return;
    const ctrl=new AbortController();
    caseRequest('/cases',token,'GET',undefined,ctrl.signal).then(data=>{
      if(!ctrl.signal.aborted)setCases(data.cases.filter(c=>c.stage==='final'));
    }).catch(()=>{if(!ctrl.signal.aborted)setStatus('无法载入我的定稿');});
    caseRequest('/standards',token,'GET',undefined,ctrl.signal).then(data=>{
      if(!ctrl.signal.aborted)setStandards(data.standards.filter(s=>s.managedByMe));
    }).catch(()=>{if(!ctrl.signal.aborted)setStatus('无法载入我发布的教学任务');});
    return ()=>{ctrl.abort();pending.current?.abort();};
  },[token]);
  async function choose(key){
    pending.current?.abort();
    setStatus('');
    const example={current,printing:classroomExample,course:GUIDE_EXAMPLE}[key];
    if(example){onChange({key,lesson:example});return;}
    const ctrl=new AbortController();
    pending.current=ctrl;
    setStatus('正在读取讲解材料…');
    try{
      if(key.startsWith('standard:')){
        const id=key.slice('standard:'.length);
        const {lesson}=await caseRequest('/teaching/standards/'+encodeURIComponent(id)+'/lesson',token,'GET',undefined,ctrl.signal);
        if(ctrl.signal.aborted)return;
        setStatus('');
        onChange({key,lesson});
        return;
      }
      const {case:item}=await caseRequest('/cases/'+encodeURIComponent(key),token,'GET',undefined,ctrl.signal);
      if(ctrl.signal.aborted)return;
      if(!item.final?.rels.length){setStatus('这份定稿没有可讲解的关系');return;}
      setStatus('');
      const {props,rels}=item.final;
      onChange({key,lesson:{stored:true,title:item.title,text:item.text,guide:item.guide,props,rels}});
    }catch{if(!ctrl.signal.aborted)setStatus('无法读取讲解材料，请刷新后再试');}
  }
  return <span className="lesson-choice">
    <select aria-label="讲解案例" value={value} onChange={e=>choose(e.target.value)}>
      {current && <option value="current">当前论证图 · {current.title||'当前稿件'}</option>}
      <option value="printing">{classroomExample.title}</option>
      <option value="course">余某、徐某劳务合同纠纷 · 课程指南</option>
      {!!standards.length && <optgroup label="我发布的教学任务">
        {standards.map(s=><option value={'standard:'+s.id} key={s.id}>{s.title} · 版本 {s.version}</option>)}
      </optgroup>}
      {!!cases.length && <optgroup label="我的定稿">
        {cases.map(c=><option value={c.id} key={c.id}>{c.title}</option>)}
      </optgroup>}
    </select>
    {status && <small role="status">{status}</small>}
  </span>;
}

export default function LectureRoom({lesson:current,course,token,focusId,showMap,close,onLessonChange}){
  const [choice,setChoice]=useState(()=>current?{key:'current'}:
    course?{key:'course',lesson:GUIDE_EXAMPLE}:{key:'printing',lesson:classroomExample});
  const lesson=choice.key==='current'?current:choice.lesson;
  const model=useMemo(()=>lectureModel(lesson),[lesson]);
  const {steps,byId,indices}=model;
  // Keep the current relation when a draft changes order. If it disappears,
  // resume at the first available step without revealing its answer.
  const [stepId,setStepId]=useState(()=>steps[indices.get(focusId)??0]?.id);
  const index=indices.get(stepId)??0;
  const [focus,setFocus]=useState(focusId||null);
  const [map,setMap]=useState(showMap);
  const [revealed,setRevealed]=useState(()=>new Set());
  const [trail,setTrail]=useState([]);
  const [tool,setTool]=useState('');
  const [clearCount,setClearCount]=useState(0);
  const spot=tool==='spot',draw=tool==='draw';
  const [projecting,setProjecting]=useState(false);
  const room=useRef(null),surface=useRef(null),graph=useRef(null);
  const ownsFullscreen=useRef(false);
  const step=steps[index];
  const shown=!!step && step.id===stepId && revealed.has(step.id);
  const back=indices.get(trail.at(-1));
  // The request is context for this course example, not an additional
  // premise of S(p11,p13). Other cases can reuse the same relation IDs.
  const request=choice.key==='course' && step?.id==='R10'?byId.get('P10'):null;
  const focused=byId.get(focus);
  const noStep=map && !!focused && !indices.has(focus);
  useLayoutEffect(()=>{
    const dialog=room.current;
    dialog.showModal();
    document.body.classList.add('lecture-open');
    surface.current.focus({preventScroll:true});
    return ()=>{
      document.body.classList.remove('lecture-open');
      dialog.close();
    };
  },[]);
  useEffect(()=>{
    function update(){
      if(document.fullscreenElement!==document.documentElement){
        ownsFullscreen.current=false;
        setProjecting(false);
      }
    }
    document.addEventListener('fullscreenchange',update);
    return ()=>{
      document.removeEventListener('fullscreenchange',update);
      // A history navigation can unmount the room without clicking “退出讲解”.
      if(ownsFullscreen.current && document.fullscreenElement===document.documentElement){
        document.exitFullscreen().catch(()=>{});
      }
    };
  },[]);
  function changeLesson(next){
    setChoice(next);
    onLessonChange?.(next.key);
    setStepId(null);setRevealed(new Set());setTrail([]);setFocus(null);setTool('');setMap(false);
    surface.current.focus({preventScroll:true});
  }
  function select(i,history=[]){
    if(!Number.isInteger(i) || i<0 || i>=steps.length)return;
    setStepId(steps[i].id);setFocus(steps[i].id);setTrail(history);
    surface.current.focus({preventScroll:true});
  }
  function pick(id){
    if(!byId.has(id))return;
    setFocus(id);
    const picked=steps[indices.get(id)];
    if(picked)setStepId(picked.id);
    setTrail([]);
  }
  function toggleReveal(){
    const next=new Set(revealed);
    if(shown)next.delete(step.id);else next.add(step.id);
    setStepId(step.id);
    setRevealed(next);
  }
  function switchView(){
    if(noStep)return;
    setMap(!map);
    surface.current.focus({preventScroll:true});
    setTool('');
  }
  function toggleTool(name){
    setTool(tool===name?'':name);
    surface.current.focus({preventScroll:true});
  }
  async function project(){
    if(projecting){
      if(ownsFullscreen.current && document.fullscreenElement===document.documentElement){
        await document.exitFullscreen().catch(()=>{});
      }
      setProjecting(false);
    }else{
      if(document.documentElement.requestFullscreen && !document.fullscreenElement){
        try{
          await document.documentElement.requestFullscreen();
          if(!room.current){await document.exitFullscreen();return;}
          ownsFullscreen.current=true;
        }catch{/* use the compact projection layout */}
      }
      setProjecting(true);
    }
    surface.current?.focus({preventScroll:true});
  }
  function escape(){
    if(tool)setTool('');
    else if(projecting)project();
    else close();
  }
  function keys(e){
    // Prevent the mounted editor from consuming the presenter's keystrokes.
    e.stopPropagation();
    if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.key==='Escape'){
      e.preventDefault();
      escape();
      return;
    }

    if(!step || e.target.closest('select'))return;
    if(map)graph.current?.keyboard(e);
    if(e.defaultPrevented)return;
    switch(e.key.toLowerCase()){
      case 'arrowleft':case 'pageup':select(index-1);break;
      case 'arrowright':case 'pagedown':select(index+1);break;
      case 'home':select(0);break;
      case 'end':select(steps.length-1);break;
      case ' ':
        if(e.repeat)break;
        if(e.target.closest('button:focus-visible') && !e.target.closest('.lesson-action'))return;
        if(map)switchView();else toggleReveal();
        break;
      case 'p':if(!e.repeat)toggleTool('spot');break;
      case 'd':if(!e.repeat)toggleTool('draw');break;
      case 'g':if(!e.repeat)switchView();break;
      default:return;
    }
    e.preventDefault();
  }
  function moveSpot(e){
    if(!spot)return;
    const el=surface.current,box=el.getBoundingClientRect();
    el.style.setProperty('--spot-x',(e.clientX-box.left)+'px');
    el.style.setProperty('--spot-y',(e.clientY-box.top)+'px');
  }
  const reveal=step && (shown?'收起':'揭晓')+answerLabel[step.base];
  const ink=step && <InkLayer key={JSON.stringify([choice.key,step.id,clearCount])} active={draw}/>;
  return <dialog aria-label="课堂讲解" className={'lesson lesson-room'+(projecting?' is-projecting':'')} data-empty={!step} ref={room}
    onKeyDown={keys} onCancel={e=>{e.preventDefault();escape();}}>
    <header className="lesson-head">
      <strong><Icon name="scale" size={28}/>课堂讲解</strong>
      <LessonPicker current={current} token={token} value={choice.key} onChange={changeLesson}/>
      {step && <button className="lesson-project" onClick={project} aria-pressed={projecting}
        aria-label="放映" title="全屏放映">
        <Icon name="projector" size={20}/><span>放映</span>
      </button>}
      <button onClick={close} aria-label="退出讲解" title="退出讲解 (Esc)"><Icon name="close" size={21}/><span>退出讲解</span></button>
    </header>
    {projecting && <button className="lesson-exit" onClick={project} title="退出放映 (Esc)">
      <Icon name="close" size={16}/>退出放映
    </button>}
    {step && <div className="lesson-tools">
      <div role="group" aria-label="讲解视图">
        <button aria-pressed={!map} disabled={noStep} title={noStep?'请先选择其他节点或步骤':'逐步讲解 (G)'} onClick={()=>map&&switchView()}>逐步讲解</button>
        <button aria-keyshortcuts="G" aria-pressed={map} title="完整论证图 (G)" onClick={()=>!map&&switchView()}>完整论证图</button>
      </div>
      {map && <span className="lesson-map-info" aria-live="polite">{focused?
        <>{noStep && <strong>无对应讲解步骤，请另选节点或步骤。 </strong>}{focused.number} · {focused.name}　{focused.content}</>:'点选节点查看原文或关系，切换到逐步讲解可展开对应推理。'}</span>}
      {!map && request && <span className="lesson-context" aria-live="polite">
        <strong>相关请求</strong>　{request.content.replace(/[，。]$/u,'')}
      </span>}
      {!map && back!=null && <button className="lesson-back" onClick={()=>select(back,trail.slice(0,-1))}>
        返回第 {back+1} 步
      </button>}
      <div className="lesson-pens" role="group" aria-label="讲解工具">
        <button aria-keyshortcuts="P" aria-label="聚光灯" aria-pressed={spot} onClick={()=>toggleTool('spot')} title="聚光灯 (P)">
          <Icon name="eye" size={19}/><span>聚光灯</span>
        </button>
        <button className="lesson-draw" aria-keyshortcuts="D" aria-label="红笔圈画" aria-pressed={draw}
          onClick={()=>toggleTool('draw')} title="红笔圈画 (D)">
          <Icon name="pen" size={19}/><span>红笔圈画</span>
        </button>
        <button aria-label="清空画笔" onClick={()=>setClearCount(n=>n+1)} title="清空画笔">
          <Icon name="trash" size={18}/><span>清空画笔</span>
        </button>
      </div>
    </div>}
    <div className="lesson-surface" tabIndex={-1} ref={surface} data-spot={!!step && spot} onPointerMove={moveSpot} onPointerDown={moveSpot}>
      {!step?<p className="lesson-empty" role="status">{model.message}</p>
      :map?<>
        <div className="graph-editor lesson-map">
          <GraphCanvas key={choice.key} ref={graph} nodes={model.nodes} text={model.text} guide={model.guide} visible disabled
            selected={[]} focusId={focus} onPick={pick} fitOnResize/>
        </div>
        {ink}
      </>:<div className="lesson-board" key={step.id}>
        <div className="lesson-sheet">
          <ReasoningStep step={step} model={model} shown={shown}
            onReveal={()=>{surface.current.focus({preventScroll:true});toggleReveal();}} visit={id=>select(indices.get(id),[...trail,step.id])}/>
          {ink}
        </div>
      </div>}
    </div>
    {step && <footer className="lesson-footer">
      <button aria-keyshortcuts="ArrowLeft PageUp" title="上一步 (←)" disabled={!index} onClick={()=>select(index-1)}><Icon name="arrow"/>上一步</button>
      {projecting?<span className="lesson-count">{index+1} / {steps.length}</span>:
        <Timeline steps={steps} index={noStep?null:index} choose={select}/>}
      <button aria-keyshortcuts="ArrowRight PageDown" title="下一步 (→)" disabled={index===steps.length-1} onClick={()=>select(index+1)}>下一步<Icon name="arrow"/></button>
      <button aria-keyshortcuts="Space" className="lesson-action" disabled={noStep}
        title={noStep?'请先选择其他节点或步骤':map?'讲解此步 (G)':reveal+' (空格)'} onClick={map?switchView:toggleReveal}>
        {map?'讲解此步':reveal}
      </button>
    </footer>}
  </dialog>;
}
