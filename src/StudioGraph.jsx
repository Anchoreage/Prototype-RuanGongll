import React,{useLayoutEffect,useRef} from 'react';
import {relationBase} from './annotationRules';
import {connectionCandidate,relatedPropositions} from './graphEditing';
import {makeId} from './makeId';
import {badgeWidth} from './workspaceLayout';
import {lineHeight} from './workspaceCaptions';
import {ease} from './workspaceMotion';
import IdentityMotion from './IdentityMotion';
import JointMotion from './JointMotion';
import GraphCanvas from './GraphCanvas';
import {RelationControls} from './RelationControls';
import {CommonTools} from './StudioTools';
import './graphEditor.css';
import './studio-graph.css';

function nodeLabel(node,hw,caption,progress=1){
  const code=node.mixed?'':node.kind==='prop'?node.label:node.type;
  const width=badgeWidth(code);
  const y=caption?(11-caption.hh)*progress:0;
  const inset=node.kind==='prop'?7:9;
  return <g className="aw-node-label" data-ink={node.base} aria-hidden="true">
    <text x={code?inset-hw:0} textAnchor={code?'start':'middle'} y={y+4.5}>{node.number}</text>
    {code && <>
      <rect x={hw-width-inset} y={y-9} width={width} height={18} rx="4"/>
      <text className="aw-node-code" x={hw-width/2-inset} y={y+4.5} textAnchor="middle"
        textLength={code.length>4?width-12:undefined} lengthAdjust="spacingAndGlyphs">{code}</text>
    </>}
    {caption && <svg x={3-hw} y={y+10} width={2*hw-6} height={Math.max(0,(2*caption.hh-22)*progress)}
      overflow="hidden" opacity={ease(progress,.55,.98)}>
      <text className="aw-node-excerpt" textAnchor={caption.lines.length===1?'middle':'start'}>
        {caption.lines.map((line,i)=><tspan key={i} x={caption.lines.length===1?hw-3:3} y={11+i*lineHeight}>{line}</tspan>)}
      </text>
    </svg>}
  </g>;
}

export default function StudioGraph({draft,session,diagram,layoutKey,focusId,previewId,revealId,onPreview,onPin,tool,compact,zoom,setZoom,openTools,closeTools}){
  const {byId,op,readOnly}=draft;
  const {guide,text}=session;
  const {nodes,canvasId,originalId,groups}=diagram;
  // The tool stays selected while the user edits an existing relation.
  // Only a new connection can use it, whether started by click or drag.
  const canCreate=!draft.pending || op.step==='target';
  const drawing=!readOnly && canCreate && !!relationBase(tool,guide);
  const moving=!readOnly && tool==='select' && !draft.pending;
  const active=op.members || (op.from?[op.from]:[]);
  const group=['J','I'].includes(relationBase(tool,guide));
  // A combined box has a layout ID only. Every edit still targets an original
  // proposition or a specific, independently removable identity record.
  const canvasDraft={...draft,op:{...op,from:canvasId(op.from)},
    reconnect:(part,id)=>draft.reconnect(part,originalId(id))};

  // The pointer chooses endpoints, never the relationship type. Validation
  // and the single undoable write are shared with other formal editors.
  function connect(from,to){
    if(!drawing)return;
    if(from===to){draft.cancel();return;}
    draft.save(connectionCandidate(makeId(),tool,[from,to],guide));
  }
  function pick(key){
    const identity=groups.get(key)?.identity;
    const id=originalId(key);
    if(readOnly){onPin(id);return;}
    if(op.step==='members'){
      draft.pick(op.members.find(member=>canvasId(member)===key)??id);
      return;
    }
    if(op.step==='reconnect'){draft.pick(id);return;}
    if(!canCreate)return;
    if(drawing){
      if(op.from)connect(op.from,id);
      else draft.start(id);
    }else if(identity || byId.get(id)?.kind==='relation'){
      const relation=identity?(identity.includes(focusId)?focusId:identity.at(-1)):id;
      if(tool!=='erase' || (identity?.length>1 && !identity.includes(focusId)))draft.inspect(relation);
      else draft.remove(relation);
    }else{
      if(op.id)draft.reset();
      onPin(id);
    }
  }
  useLayoutEffect(()=>{
    if(op.step==='remove' || op.step==='view')openTools?.();
    else if(op.step==='members' || op.step==='reconnect')closeTools?.();
  },[op.step,op.id]);

  return <section className="aw-graph" aria-label="图上编辑关系" data-tool={tool}
    data-unfinished-relation={draft.pending||undefined}
    onKeyDown={e=>{
      if(e.key==='Escape' && draft.pending && !e.nativeEvent.isComposing){
        e.preventDefault();
        draft.cancel();
      }
    }}>
    {nodes.length?<GraphCanvas key={layoutKey} layoutKey={layoutKey} nodes={nodes} text={text} guide={guide}
      draft={canvasDraft} disabled={readOnly} focusId={canvasId(focusId)} previewId={canvasId(previewId)}
      revealId={canvasId(revealId)??null} selected={active.map(canvasId)}
      workspaceScale={1.4}
      editingId={op.id} moving={moving} creating={drawing} grouping={group}
      snippets={!compact} renderLabel={nodeLabel} zoomPercent={zoom} onZoomChange={setZoom}
      Motion={IdentityMotion} JointMotion={JointMotion}
      onConnect={(a,b)=>connect(originalId(a),originalId(b))} onPick={pick} onPreview={id=>onPreview(originalId(id))} onPickEdge={draft.pending?null:id=>{
        if(tool==='erase' || readOnly)pick(id);
        else draft.inspect(id);
      }}/>
      :<p className="ge-empty">{readOnly?'暂无可显示的命题。':'先在要素标注中为片段标注命题类型。'}</p>}
  </section>;
}

// Show the effective (identity-normalized) ends in the same order as the
// arrows. A relation can itself be an endpoint. Do not flatten its direction
// into a single string of premises, or assign direction to an unordered group.
function RelationDetail({draft,session,node,tool,previewId,onPreview,onLocate}){
  const {byId,op}=draft;
  const from=op.from;
  const code=from?tool:node.type;
  const entry=session.guide.relations.find(r=>r.code===code);
  const base=relationBase(code,session.guide);
  const group=base==='I'||base==='J';
  const candidate=from && previewId!==from?byId.get(previewId):null;
  const members=from?[from,candidate?.id]:op.step==='members'?op.members:node.members;
  function passage(id,i){
    const item=byId.get(id);
    const role=group?'成员':i===0?'起点':'终点';
    if(!item)return <div key="pending" className="aw-waiting">{group?'选择另一成员':'选择终点'}</div>;
    const sentence=item.kind==='prop'?session.text.slice(item.start,item.end):item.label;
    return <button type="button" key={id} data-ink={item.base} className="aw-endpoint"
      data-candidate={!!from && i===1 || undefined}
      aria-label={role+' '+item.number+' '+sentence}
      onPointerEnter={e=>{if(!from && e.pointerType!=='touch')onPreview(id);}}
      onPointerLeave={()=>{if(!from)onPreview(null);}}
      onClick={()=>onLocate(id)}>
      <span><b>{item.number}</b> {item.type||item.label}</span>
      <span>{sentence}
        {item.kind==='relation' && relatedPropositions(byId,id).map(p=>
          <span className="aw-nested" key={p.id}><b>{p.number}</b> {session.text.slice(p.start,p.end)}</span>)}
      </span>
    </button>;
  }
  return <div className="aw-relation-detail" data-ink={base} data-draft={!!from||undefined}>
    <div className="aw-link-title">
      <span>{from?'连线中':node.number}</span>
      <b>{entry?.name||code}</b>
      <span>{members.map(key=>draft.name(key)||'…').join(base==='I'?' / ':group?' + ':' → ')}</span>
    </div>
    <div className="aw-passages aw-scroll">{members.map(passage)}</div>
  </div>;
}

export function RelationTools({draft,session,tool,setTool,focusId,previewId,onPreview,onLocate}){
  const {nodes,byId,op,readOnly}=draft;
  const links=nodes.filter(n=>n.kind==='relation');
  const actions=useRef(null);
  const active=byId.get(op.id || focusId);
  const inspecting=active?.kind==='relation' && !op.from;
  const editing=!['idle','target'].includes(op.step);
  useLayoutEffect(()=>{
    if(op.step!=='target')actions.current?.scrollIntoView({block:'nearest'});
  },[op.step,op.id,focusId]);
  return <>
    {!readOnly && <>
      <CommonTools tool={tool} onPick={setTool}/>
      <div className="aw-relations" role="group" aria-label="关系类型">
        {session.guide.relations.map(({code,name,description})=><button type="button" key={code}
          className="aw-tool" data-tool={code} data-ink={relationBase(code,session.guide)}
          title={description} aria-pressed={code===tool} onClick={()=>setTool(code)}>
          <b>{code}</b>{name}
        </button>)}
      </div>
    </>}
    {(inspecting || op.from || editing) && <div className="aw-link-actions" ref={actions}>
      {(inspecting || op.from) && <RelationDetail {...{draft,session,tool,previewId,onPreview,onLocate}}
        key={op.from || active.id} node={active}/>}
      {editing && !readOnly && <RelationControls draft={draft}/>}
    </div>}
    {!!links.length && <>
      <h3>已建关系 · {links.length}</h3>
      <div className="aw-links">
        {links.map(n=><button key={n.id} type="button" data-number={n.number} data-ink={n.base}
          title={n.label} aria-current={active?.id===n.id||undefined}
          data-preview={previewId===n.id && active?.id!==n.id||undefined}
          onPointerEnter={e=>{if(!op.from && e.pointerType!=='touch')onPreview(n.id);}}
          onPointerLeave={()=>onPreview(null)}
          onClick={()=>onLocate(n.id)}>
          <small>{n.number}</small><b>{n.type}</b>
          <span>{n.sources.map(draft.name).join(n.base==='I'?' / ':' + ')}{n.target && ' → '+draft.name(n.target)}</span>
        </button>)}
      </div>
    </>}
  </>;
}
