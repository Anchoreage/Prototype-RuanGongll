import React,{lazy,Suspense,useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import ErrorBoundary from './ErrorBoundary';
import Icon from './Icon';

const LectureRoom=lazy(()=>import('./LectureRoom'));
export default function LectureLaunch({lesson,token,course,focusId,showMap=false,startOpen=false,onLeave}){
  const [open,setOpen]=useState(startOpen);
  useEffect(()=>setOpen(startOpen),[startOpen]);
  function close(){
    setOpen(false);
    onLeave?.();
  }
  return <>
    <button type="button" aria-label="课堂讲解" title={lesson?'讲解当前论证图':'课堂讲解 · 打开教学示例'} aria-haspopup="dialog"
      className="lecture-launch" onClick={()=>setOpen(true)}>
      <Icon name="projector" size={19}/><span>课堂讲解</span>
    </button>
    {open && createPortal(<ErrorBoundary onClose={close}>
      <Suspense fallback={<div className="toast" role="status">正在准备讲解…</div>}>
        <LectureRoom {...{lesson,token,course,focusId,showMap,close}}/>
      </Suspense>
    </ErrorBoundary>,document.body)}
  </>;
}
