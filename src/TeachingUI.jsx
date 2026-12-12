import React from 'react';
import {progressNames} from './teachingProgress';
export {Pages,Drawer} from './SharedUI';

export function Status({value}) {
  return <span className={'teach-status '+value}>{progressNames[value]}</span>;
}

export function Completion({totals}) {
  const {completion,submitted,total}=totals;
  return <div className="teach-completion">
    {completion!==null && <progress aria-label="作业完成率" max={total} value={submitted}/>}
    <strong>{completion===null?'—':Number((completion*100).toFixed(1))+'%'}</strong>
  </div>;
}
