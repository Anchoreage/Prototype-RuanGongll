import React,{useState} from 'react';
import AnnotationEditor from './AnnotationEditor';
import {StudioMenu} from './StudioToolbar';
import {useEditHistory} from './useEditHistory';
import TeachingFeedback from './TeachingFeedback';
import {saveRehearsal,startRehearsal} from './rehearsal';
import {chapters,lesson,lessonState,readProgress,seedChapter} from './lessonProgress';
import Icon from './Icon';
import './assignment.css';
import './tutorial.css';

function Chapters({chapter,done,visit}){
  return <div className="lesson-chapters" role="group" aria-label="教程章节">
    {chapters.map((name,i)=><button key={name} aria-current={i===chapter?'step':undefined}
      aria-label={`${i+1} ${name}${done[i]?' 已完成':''}`} onClick={()=>{if(i!==chapter)visit(i);}}>
      <span>{done[i]?<Icon name="check" size={16}/>:i+1}</span>
      {name}
    </button>)}
  </div>;
}

function Chapter({index,initial,next,visit,exit,chaptersMenu}){
  const history=useEditHistory(()=>initial);
  const {value:version,undo,redo,redoValue}=history;
  const {done,instruction}=lessonState(index,version,redoValue);
  const last=index===chapters.length-1;
  const scope=index===0?'cut':index===1?'elements':'relations';
  const options=<StudioMenu label="教程选项">
    <div className="aw-record"><strong>{lesson.title}</strong></div>
    {chaptersMenu}
    <button onClick={()=>visit(index)}>重试</button>
    {!done && !last && <button onClick={()=>visit(index+1)}>跳过</button>}
    <button onClick={exit}>退出教程</button>
  </StudioMenu>;
  return <AnnotationEditor {...{scope,version,undo,redo,options}} title={lesson.title} text={lesson.text}
    guide={lesson.guide} onChange={history.change} guidance={instruction}
    stageTitle={<span className="lesson-stage"><span>{index+1}/{chapters.length}</span>{chapters[index]}</span>}
    renderPrimary={pending=><button className="aw-primary" disabled={!done || !!pending}
      onClick={()=>next(version)}>{last?'模拟提交':'下一步'}</button>}/>;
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
  const chaptersMenu=<Chapters {...{chapter,done,visit}}/>;
  // Each chapter starts a new undo history. Only progress, never editor or
  // assignment data, is persisted across tutorial sessions.
  if(!feedback)return <Chapter key={revision} index={chapter} initial={draft} next={advance}
    {...{visit,exit,chaptersMenu}}/>;
  const missed=done.findIndex(status=>!status);
  return <div className="case-ui teaching-space">
    <div className="case-detail assignment tutorial">
      <div className="case-bar">
        <h1>互动教程 <small>{lesson.title}</small></h1>
        <button className="button" onClick={exit}>退出教程</button>
      </div>
      {chaptersMenu}
      <div className="case-bar">
        <h2>{missed<0?'教程已完成':'模拟提交成功'}</h2>
        <button className="button" onClick={()=>missed<0?visit(0,null,false,true):visit(missed)}>{missed<0?'重新练习':'补做跳过的章节'}</button>
      </div>
      <TeachingFeedback feedback={feedback} guide={lesson.guide} text={lesson.text} answerText={lesson.text}/>
    </div>
  </div>;
}
