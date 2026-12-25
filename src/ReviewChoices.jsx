import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {ReviewOriginal,ReviewFigure} from './ReviewEvidence';
import {subchainKeys} from './reviewConsensus';
import Icon from './Icon';

function Status({entry,result,recheck}){
  const chosen=result.choices[entry.key];
  const state=chosen?'已裁':entry.agreed?'一致':recheck.includes(entry.key)?'需复查':'待裁';
  return <span className="rv-state" data-state={state}>{state}</span>;
}

// Each relation key already encodes type, direction and the full dependency
// tree. A missing relation is a separate group, never an implicit vote.
function groupsFor(entry,authors){
  const groups=new Map();
  for(const id of authors){
    const node=entry.byAuthor.get(id);
    const key=node?.sources?'标有此关系':node?.label||'未标此关系';
    if(!groups.has(key))groups.set(key,{key,node,people:[]});
    groups.get(key).people.push(id);
  }
  return [...groups.values()];
}

function Records({entry,groups,model,name,labels}){
  const {authors,item}=model;
  return <aside className="rv-records">
    <div className="rv-line">
      <h3><Icon name="users"/>多人裁定记录</h3>
      <span>{authors.length} 人 · {groups.length} 组</span>
    </div>
    <div className="rv-counts">{groups.map(({key,people})=><span key={key}>{key} · {people.length}</span>)}</div>
    <div className="rv-roll" role="region" aria-label="按相同标注结果分组的独立稿" tabIndex={0}>
      {groups.map(({key,node,people})=><details key={key} open>
        <summary>{key} {labels.get(key)}<span>{people.length} 人</span></summary>
        {people.map(id=><div className="rv-person" key={id}>
          <strong>标注员 {name(id)}</strong>
          <span>{entry.byAuthor.get(id)?.number||'未标'} · 第 {item.annotations[id].version} 版</span>
        </div>)}
      </details>)}
    </div>
  </aside>;
}

function ChainActions({entry,model,result,name,adoptChain,compact=false}){
  // Consider every author, even if neither selected column shows this relation.
  const chains=useMemo(()=>[...entry.byAuthor.keys()].map(id=>({
    id,count:subchainKeys(model,result,entry.key,id).length
  })).filter(chain=>chain.count>1),[model,result,entry]);
  if(!chains.length)return null;
  return <div className="rv-chains">
    {chains.map(({id,count})=>{
      const label='一键采纳 '+name(id)+' 稿整条推理链（共 '+count+' 项）';
      return <button key={id} type="button" className={compact?'rv-quick':'button primary'}
        aria-label={label} title={label} onClick={e=>{e.stopPropagation();adoptChain(entry.key,id);}}>
        {compact?'采纳 '+name(id)+' 稿整链 · '+count+' 项':label}
      </button>;
    })}
  </div>;
}

function Decision({entry,model,result,inspect,name,decide,adoptChain,recheck,undo,error,notice,onReturn,labels}){
  const [enlarged,setEnlarged]=useState(false);
  const {authors,item,rows}=model;
  const {pending,choices}=result;
  const groups=groupsFor(entry,authors);
  const choice=choices[entry.key];
  const relation=!!entry.node.sources;
  const index=rows.indexOf(entry);
  const next=rows.slice(index+1).concat(rows.slice(0,index)).find(r=>!r.agreed && !choices[r.key]);
  const first=entry.byAuthor.keys().next().value;
  const other=[...labels].filter(([code])=>!groups.some(g=>g.key===code));
  return <>
    <header className="rv-line rv-detail-head">
      <button type="button" className="plain-action" onClick={()=>inspect(null)}><Icon name="back"/>返回对照</button>
      <h2 tabIndex={-1}>{relation?'关系裁定':entry.title+' · 要素裁定'}</h2>
      <Status {...{entry,result,recheck}}/>
      <span>全员待裁 {pending.length} 项</span>
    </header>
    <div className="rv-detail-body" data-relation={relation||undefined}>
      <section className="rv-source">
        <div>
          <h3>裁判理由原文</h3>
          <ReviewOriginal text={item.text} spans={item.unified} ranges={entry.node.ranges}/>
        </div>
        {relation && <div className="rv-local" data-enlarged={enlarged}>
          <div className="rv-line">
            <h3>局部论证图</h3>
            <code className="rv-expression">{entry.title}</code>
            <button type="button" className="icon-button" aria-pressed={enlarged} aria-label="查看局部论证图"
              title={enlarged?'适合宽度':'放大查看'} onClick={()=>setEnlarged(!enlarged)}>
              <Icon name={enlarged?'refresh':'plus'} size={16}/>
            </button>
          </div>
          <ReviewFigure node={entry.node} version={item.annotations[first]} guide={item.guide} title={entry.title}/>
        </div>}
      </section>
      <section className="rv-decide">
        <div className="rv-line">
          <h3>当前操作</h3>
          <button type="button" className="case-link" onClick={onReturn}>退回修正</button>
        </div>
        {entry.agreed?<p>全员一致 · {entry.node.label||'标有此关系'}</p>:<>
          {relation && <ChainActions {...{entry,model,result,name,adoptChain}}/>}
          <div className="rv-options">
            {(relation?[...groups].sort((a,b)=>(b.node?1:0)-(a.node?1:0)):groups).map(({key,node,people})=>{
              const selected=node?people.includes(choice?.author):!!choice?.skip;
              const text=relation?(node?'采纳此关系':'不采纳此关系'):key+' · '+labels.get(key);
              return <button key={key} type="button" aria-pressed={selected}
                onClick={()=>decide(entry.key,node?{author:people[0]}:{skip:true})}>
                {text}<span>{selected?<><Icon name="check" size={15}/>已选</>:'选择'}</span>
              </button>;
            })}
            {!relation && <select aria-label="另选标签" value={choice?.label||''}
              onChange={e=>decide(entry.key,{label:e.target.value})}>
              <option value="" disabled>另选标签</option>
              {other.map(([code,title])=><option key={code} value={code}>{code} · {title}</option>)}
            </select>}
          </div>
        </>}
        <div className="rv-feedback">
          {error?<p role="alert" className="case-error">{error}</p>:<span role="status">{notice ||
            (choice?'已记录本项裁定':entry.agreed?'此项无需裁定':'请选择本项的裁定结果')}</span>}
        </div>
        <div className="rv-line">
          <button type="button" className="plain-action" onClick={undo} disabled={!undo}><Icon name="undo"/>撤销上次采纳</button>
          <button type="button" className="button primary" onClick={()=>inspect(next?.key||null)}>
            {next?'下一待裁项':pending.length?'返回列表':'查看裁定结果'}<Icon name="arrow" size={16}/>
          </button>
        </div>
      </section>
      <Records {...{entry,groups,model,name,labels}}/>
    </div>
  </>;
}

export default function ReviewChoices({model,result,visible,side,pendingOnly,showAll,focus,current,inspect,recheck,queueScroll,...actions}){
  const {item,rows}=model;
  const shown=pendingOnly?result.pending:rows;
  const root=useRef(null),table=useRef(null),position=useRef(null);
  const labels=new Map([...item.guide.tags,...item.guide.subtypes].map(t=>[t.code,t.name]));
  const relations=new Map(item.guide.relations.map(t=>[t.code,t.name]));
  useLayoutEffect(()=>{
    table.current.scrollTop=queueScroll.current;
  },[queueScroll]);
  function focusRow(index){
    const box=table.current;
    const buttons=box.querySelectorAll('tbody th>button');
    const target=box.querySelector('[aria-current] th>button')||buttons[Math.min(index,buttons.length-1)]||box.querySelector('button');
    target?.focus({preventScroll:true});
  }
  function keepKeyboardFocus(e,index){
    const button=e.target.closest('.rv-quick');
    if(!button || e.detail!==0)return;
    // An adopted chain button (or a whole pending row) can disappear.
    requestAnimationFrame(()=>{
      if(table.current && !button.isConnected)focusRow(index);
    });
  }
  // Keep the list mounted, including its filter, keyboard position and pair.
  useLayoutEffect(()=>{
    const page=root.current.closest('main');
    if(current){
      root.current.querySelector('h2')?.focus({preventScroll:true});
      root.current.scrollIntoView({block:'start'});
    }else if(position.current){
      const {offset,scroll,index}=position.current;
      const box=table.current;
      box.scrollTop=scroll;
      page.scrollTop=offset;
      focusRow(index);
      position.current=null;
    }
  },[current?.key]);
  function open(entry,index){
    position.current={offset:root.current.closest('main').scrollTop,scroll:table.current.scrollTop,index};
    inspect(entry.key);
  }
  return <section className="review-choices" aria-label="全部独立稿的裁定" ref={root}>
    <div className="rv-table rv-queue" ref={table} hidden={!!current}
      onScroll={e=>{if(!current)queueScroll.current=e.currentTarget.scrollTop;}}>
      <table aria-label="全员独立稿对照">
        <thead><tr>
          <th scope="col">原文与关系</th>
          <th scope="col">{side(0)}</th><th scope="col">{side(1)}</th>
          <th scope="col">全员状态</th>
        </tr></thead>
        <tbody>{shown.map((entry,i)=>{
          const {key,node,title}=entry;
          const [start,end]=node.ranges[0].split(':').map(Number);
          const choice=result.choices[key];
          return <tr key={key} aria-current={focus?.key===key||undefined} onClick={()=>open(entry,i)}
            onClickCapture={e=>keepKeyboardFocus(e,i)}>
            <th scope="row">
              <button type="button" aria-label={'查看 '+title+' 详情'}>
                <b>{node.sources?relations.get(node.type)||node.type:title}</b>
                <span className="rv-fragment">{node.sources?title:item.text.slice(start,end)}</span>
              </button>
              {node.sources && !entry.agreed && <ChainActions compact entry={entry} model={model} result={result}
                name={actions.name} adoptChain={actions.adoptChain}/>}
            </th>
            {visible.map(id=>{
              const value=entry.byAuthor.get(id);
              const selected=value?choice?.author===id:!!choice?.skip;
              return <td key={id}>
                <div className="rv-cell">
                  <div>{node.sources?value?.number||'未标':<>
                    <b>{value.label}</b><small>{labels.get(value.label)}</small>
                  </>}</div>
                  {!entry.agreed && <button type="button" className="rv-quick" aria-pressed={selected}
                    aria-label={value?'采纳版本 '+actions.name(id)+' 的 '+value.number:'按版本 '+actions.name(id)+' 不采纳 '+title}
                    onClick={e=>{e.stopPropagation();actions.decide(key,value?{author:id}:{skip:true});}}>
                    {selected?'已选':value?'采纳':'不采纳'}
                  </button>}
                </div>
              </td>;
            })}
            <td><Status {...{entry,result,recheck}}/><Icon name="arrow" size={15}/></td>
          </tr>;
        })}</tbody>
      </table>
      {!shown.length && <div className="rv-empty">没有待裁条目　<button type="button" className="case-link" onClick={showAll}>查看全部条目</button></div>}
    </div>
    {current && <Decision key={current.key} entry={current} {...{model,result,inspect,recheck,labels,...actions}}/>}
  </section>;
}
