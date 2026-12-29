import test from 'node:test';
import assert from 'node:assert/strict';
import {graphEditorNodes,editGraphRelation,removeGraphRelation} from '../src/graphEditing.js';
import {editorLayout} from '../src/graphEditorLayout.js';
import {workspaceIdentity} from '../src/workspaceIdentity.js';
import {workspaceLayout} from '../src/workspaceLayout.js';

const props=['SM','Non-O','SM-C','SM','SF','SF'].map((label,i)=>({
  id:'P'+(i+1),label,start:i*4,end:i*4+3
}));
const same={id:'rA',type:'I',sources:['P3','P1']};
const incoming={id:'in',type:'S',sources:['P5'],target:'P1'};
const outgoing={id:'out',type:'S',sources:['P1'],target:'P6'};

test('无同一关系时沿用原节点，组合关系仍独立显示',()=>{
  const nodes=graphEditorNodes(props,[{id:'joint',type:'J',sources:['P1','P4']}]);
  const view=workspaceIdentity(nodes);
  assert.equal(view.nodes,nodes);
  assert.equal(view.groups.size,0);
  for(const id of ['P1','joint',null,undefined]){
    assert.equal(view.canvasId(id),id);
    assert.equal(view.originalId(id),id);
  }
});

test('同一组以原文序号同框显示，历史引用两端连到新框，保留原稿和代表命题',()=>{
  for(const stored of [false,true]){
    const nodes=graphEditorNodes([...props].reverse(),[incoming,same,outgoing],undefined,{stored});
    const before=structuredClone(nodes);
    const {nodes:cards,groups,canvasId,originalId}=workspaceIdentity(nodes);
    const id=canvasId('P1'),group=groups.get(id);
    assert.equal(cards.length,nodes.length-2);
    assert.ok(!nodes.some(n=>n.id===id));
    assert.equal(canvasId('rA'),id);
    assert.equal(canvasId('P3'),id);
    assert.equal(originalId(id),'P3');
    assert.deepEqual(group,{...nodes.find(n=>n.id==='P3'),id,number:'p1/p3',
      members:['P1','P3'],identity:['rA'],mixed:true});
    assert.equal(cards.find(n=>n.id===id),group);
    assert.deepEqual(cards.find(n=>n.id==='in').members,['P5',id]);
    assert.deepEqual(cards.find(n=>n.id==='out').members,[id,'P6']);
    const {edges,points}=editorLayout(cards,620,true,true);
    assert.ok(!points.has('rA') && !points.has('P1') && !points.has('P3'));
    assert.ok(edges.some(e=>e.from==='in' && e.to===id));
    assert.ok(edges.some(e=>e.from===id && e.to==='out'));
    assert.deepEqual(nodes,before);
  }
});

test('自定义同一关系按传递闭包合并。更换标注顺序和补切不改变组 ID',()=>{
  const guide={relations:[{code:'EQ',base:'I'},{code:'I'}]};
  const other={id:'rB',type:'EQ',sources:['P4','P3']};
  const apart={id:'rC',type:'I',sources:['P5','P6']};
  const view=workspaceIdentity(graphEditorNodes(props,[other,apart,same],guide));
  const id=view.canvasId('rB');
  assert.equal(id,view.canvasId('rA'));
  assert.equal(view.nodes.length,2);
  assert.equal(view.groups.get(id).number,'p1/p3/p4');
  assert.deepEqual(view.groups.get(id).identity,['rB','rA']);
  assert.equal(view.originalId(id),'P4');
  assert.equal(view.groups.get(view.canvasId('rC')).number,'p5/p6');
  const shifted=workspaceIdentity(graphEditorNodes(props.filter(p=>p.id!=='P2'),[same,other,apart],guide));
  assert.equal(shifted.canvasId('P3'),id);
  assert.equal(shifted.groups.get(id).number,'p1/p2/p3');
});

test('合并后可通过代表命题连线，解散恢复旧端点，撤销解散时恢复同一个框',()=>{
  const view=rels=>workspaceIdentity(graphEditorNodes(props,rels));
  const merged=editGraphRelation(props,[incoming],same).rels;
  const {canvasId,originalId}=view(merged);
  const id=canvasId('P1');
  const linked=editGraphRelation(props,merged,{...outgoing,sources:[originalId(id)]});
  assert.equal(linked.error,null);
  assert.deepEqual(linked.rels.at(-1).sources,['P3']);
  const split=removeGraphRelation(props,linked.rels,'rA');
  assert.equal(split.error,null);
  const separate=view(split.rels);
  assert.equal(separate.groups.size,0);
  assert.equal(separate.nodes.find(n=>n.id==='in').target,'P1');
  assert.deepEqual(separate.nodes.find(n=>n.id==='out').sources,['P3']);
  assert.equal(view(linked.rels).canvasId('P3'),id);
});

test('再次合并按已移动的两个框取中点，避开已排好的节点',()=>{
  const second={id:'rB',type:'I',sources:['P5','P6']};
  const joined={id:'rC',type:'I',sources:['P3','P6']};
  const separate=workspaceIdentity(graphEditorNodes(props,[same,second]));
  const view=workspaceIdentity(graphEditorNodes(props,[same,second,joined]));
  const positions=new Map();
  for(const [i,node] of Array.from(separate.groups.values()).entries()){
    positions.set(node.id,{x:i?180:-220,y:i?100:0});
    for(const id of node.members)positions.set(id,{x:0,y:0,foldedInto:node.id});
  }
  const layout=editorLayout(view.nodes,620,true,true);
  const place=()=>workspaceLayout(layout,positions,{width:620,height:520}).points;
  const key=view.canvasId('P1');
  const center=place().get(key);
  assert.equal(center.x,-20);
  assert.equal(center.y,50);
  positions.set('P4',{x:-20,y:50});
  const result=place();
  const other=result.get('P4'),box=result.get(key);
  assert.equal(other.x,-20);
  assert.equal(other.y,50);
  assert.ok(Math.abs(other.y-box.y)>=other.hh+box.hh || Math.abs(other.x-box.x)>=other.hw+box.hw);
});
