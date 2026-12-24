import React,{lazy,Suspense,useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import ErrorBoundary from './ErrorBoundary';
import Icon from './Icon';

const LectureRoom=lazy(()=>import('./LectureRoom'));
export default function LectureLaunch({lesson,token,course,focusId,showMap=false,startOpen=false,showTrigger=true,label,onOpen,onLeave,onLessonChange}){
  const [open,setOpen]=useState(startOpen);
  useEffect(()=>setOpen(startOpen),[startOpen]);
  const triggerLabel=label || (lesson?'演示此图':'课堂讲解');
  function close(){
    setOpen(false);
    onLeave?.();
  }
  return <>
    {showTrigger && <button type="button" aria-label={triggerLabel} title={lesson?'演示当前论证图':'课堂讲解'} aria-haspopup="dialog"
      className="lecture-launch" onClick={onOpen||(()=>setOpen(true))}>
      <Icon name="projector" size={18}/><span>{triggerLabel}</span>
    </button>}
    {open && createPortal(<ErrorBoundary onClose={close}>
      <Suspense fallback={<div className="toast" role="status">正在准备讲解…</div>}>
        <LectureRoom {...{lesson,token,course,focusId,showMap,close,onLessonChange}}/>
      </Suspense>
    </ErrorBoundary>,document.body)}
  </>;
}
