import React,{useState} from 'react';
import {EditHistory,useEditHistory} from './EditHistory';
import {SpanEditor} from './CaseCut';
import {VersionEditor} from './VersionEditor';
import TeachingFeedback from './TeachingFeedback';
import {saveRehearsal,startRehearsal} from './rehearsal';
import {chapters,lesson,lessonState,readProgress,seedChapter} from './lessonProgress';
import Icon from './Icon';
import {useTheme} from './ThemeSwitch';
import './assignment.css';
import './tutorial.css';

// The list scrolls independently. The native popover stays above its clip
// and returns keyboard focus to the row when dismissed with Escape.
function CutOptions({number,children}){
  const id=React.useId();
  const label='片段 '+number+' 的更多操作';
  return <>
    <button className="button" type="button" popoverTarget={id} aria-label={label}>
      更多<Icon name="chevron" size={14}/>
    </button>
    <div popover="auto" id={id} className="lesson-cut-options" role="group" aria-label={label}
      onClick={e=>{if(e.target.closest('button'))e.currentTarget.hidePopover();}}>
      {children}
    </div>
  </>;
}

function Chapter({index,initial,next,skip,retry}){
  const [removed,setRemoved]=useState(false);
  const editor=React.useRef(null);
  const history=useEditHistory(()=>initial);
  const version=history.value;
  const {done,instruction}=lessonState(index,version,removed,!!history.redo,useTheme().theme==='legaltech');
  const last=index===chapters.length-1;
  function change(value){
    if(index===4 && version.rels.length===2 && value.rels.length===1 && value.rels[0].type==='J')setRemoved(true);
    history.change(value);
  }
  return <section className="panel case-box attempt">
    <div className="case-bar lesson-objective">
      <div role="status">{done && !last && <Icon name="check"/>}<span>{instruction}</span></div>
      <div className="case-actions">
        <EditHistory history={history}/>
        <button className="case-link" type="button" onClick={retry}>重试</button>
        {!done && !last && <button className="case-link" type="button" onClick={skip}>跳过</button>}
        <button className="button primary" disabled={!done} onClick={()=>{if(editor.current?.ready()!==false)next(version);}}>{last?'模拟提交':'下一步'}</button>
      </div>
    </div>
    {index===0?<SpanEditor text={lesson.text} guide={lesson.guide} version={version} onChange={change} More={CutOptions}/>:
      <VersionEditor ref={editor} item={lesson} version={version} setVersion={change} elementsOnly={index===1} labelsLocked={index>1} student/>}
  </section>;
}

function read(key){
  try{return readProgress(localStorage,key);}catch{return {chapter:0,done:[]};}
}
export default function Tutorial({actorId,exit}){
  const key='annotation.tutorial.v1.'+actorId;
  const [progress,setProgress]=useState(()=>read(key));
  const {chapter,done}=progress;
  const [draft,setDraft]=useState(()=>seedChapter(chapter));
  const [feedback,setFeedback]=useState(null);
  const [revision,setRevision]=useState(0);
  function visit(index,version,completed=false,reset=false){
    const next={chapter:index,done:chapters.map((_,i)=>(!reset && !!done[i]) || (completed&&i===chapter))};
    setProgress(next);
    try{localStorage.setItem(key,JSON.stringify(next));}catch{ /* The tutorial also works in memory. */ }
    setFeedback(null);
    setDraft(version||seedChapter(index));setRevision(n=>n+1);
  }
  function advance(version){
    if(chapter<chapters.length-1){visit(chapter+1,version,true);return;}
    const result=saveRehearsal(startRehearsal(lesson),{...version,phase:'annotate',revision:1,submit:true},lesson.final);
    if(result){visit(chapter,version,true);setFeedback(result.attempt.feedback);}
  }
  const missed=done.findIndex(status=>!status);
  return <div className="case-ui teaching-space">
    <div className="case-detail assignment tutorial">
      <div className="case-bar">
        <h1>互动教程 <small>{lesson.title}</small></h1>
        <button className="button" onClick={exit}>退出教程</button>
      </div>
      <div className="lesson-chapters" role="group" aria-label="教程章节">
        {chapters.map((name,i)=><button key={name} aria-current={i===chapter?'step':undefined}
          onClick={()=>{if(i!==chapter)visit(i);}}><span>{done[i]?<Icon name="check" size={16}/>:i+1}</span>
          {name}{done[i]&&<span className="case-sr">已完成</span>}</button>)}
      </div>
      {feedback?<>
        <div className="case-bar">
          <h2>{missed<0?'教程已完成':'模拟提交成功'}</h2>
          <button className="button" onClick={()=>missed<0?visit(0,null,false,true):visit(missed)}>{missed<0?'重新练习':'补做跳过的章节'}</button>
        </div>
        <TeachingFeedback feedback={feedback} guide={lesson.guide} text={lesson.text} answerText={lesson.text}/>
      </>:<Chapter key={revision} index={chapter} initial={draft} next={advance}
        skip={()=>visit(chapter+1)} retry={()=>visit(chapter)}/>}
    </div>
  </div>;
}
