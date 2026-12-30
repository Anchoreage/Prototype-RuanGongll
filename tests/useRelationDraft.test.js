import assert from 'node:assert/strict';
import test from 'node:test';
import {createElement,useState} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {runnerImport} from 'vite';
import {DEFAULT_GUIDE} from '../src/data.js';

const {module:{useRelationDraft}}=await runnerImport('./src/useRelationDraft.jsx',{configFile:false});
const props=['a','b','c'].map((id,start)=>({id,start,end:start+1,label:'SF'}));
const relation={id:'link',type:'S',sources:['a'],target:'b'};

// Drive the controlled hook through successive React renders. Each action
// gets the snapshot committed by the previous render, just as in the editor.
function exercise(initial,...actions){
  let index=0;
  function Editor(){
    const [rels,setRels]=useState(initial);
    const [focus,onFocus]=useState(null);
    const draft=useRelationDraft(DEFAULT_GUIDE,props,rels,{
      onFocus,onChange(next,id){setRels(next);onFocus(id);}
    });
    if(index<actions.length)actions[index++](draft,focus,setRels);
    return null;
  }
  renderToStaticMarkup(createElement(Editor));
  assert.equal(index,actions.length);
}

test('changing relation type retains the updated selection for the next edit',()=>{
  exercise([relation],
    draft=>draft.inspect('link'),
    draft=>draft.move({step:'type',id:'link'}),
    draft=>draft.choose(draft.choices.find(item=>item.code==='A')),
    (draft,focus)=>{
      assert.deepEqual(draft.op,{step:'view',id:'link'});
      assert.deepEqual(draft.choices,[]);
      assert.equal(draft.pending,false);
      assert.equal(focus,'link');
      assert.equal(draft.current.type,'A');
      draft.reconnect('target','c');
    },
    (draft,focus,setRels)=>{
      assert.deepEqual(draft.op,{step:'view',id:'link'});
      assert.equal(focus,'link');
      assert.deepEqual(draft.current,{...relation,type:'A',target:'c'});
      setRels([relation]);
    },
    draft=>assert.equal(draft.op.step,'idle')
  );
});

test('creating and removing relations finish idle and clear deleted focus',()=>{
  exercise([],
    draft=>draft.start('a'),
    (draft,focus)=>{
      assert.deepEqual(draft.op,{step:'target',from:'a'});
      assert.equal(focus,'a');
      assert.equal(draft.pending,true);
      assert.deepEqual(draft.choices,[]);
      draft.save(relation);
    },
    (draft,focus)=>{
      assert.equal(draft.op.step,'idle');
      assert.equal(draft.pending,false);
      assert.equal(focus,'link');
      draft.inspect(focus);
    },
    draft=>draft.remove(draft.op.id),
    (draft,focus)=>{
      assert.equal(draft.op.step,'idle');
      assert.equal(draft.pending,false);
      assert.equal(focus,null);
      assert.ok(!draft.byId.has('link'));
    }
  );
});

test('换终点忽略过期的起点拖放，非法终点不退出重连，修正后只修改原关系',()=>{
  const op={step:'reconnect',id:'link',part:'target'};
  exercise([relation],
    draft=>draft.inspect('link'),
    draft=>draft.move(op),
    draft=>{
      draft.reconnect('source','c');
      draft.reconnect('target','a');
    },
    draft=>{
      assert.ok(draft.error);
      assert.deepEqual(draft.op,op);
      assert.equal(draft.current,relation);
      draft.reconnect('target','c');
    },
    draft=>{
      assert.equal(draft.error,'');
      assert.equal(draft.pending,false);
      assert.deepEqual(draft.current,{...relation,target:'c'});
      assert.equal(draft.nodes.length,props.length+1);
    }
  );
});

test('cancelling a pending endpoint leaves the saved graph and focus clean',()=>{
  exercise([relation],
    draft=>draft.start('b'),
    draft=>draft.cancel(),
    (draft,focus)=>{
      assert.equal(draft.op.step,'idle');
      assert.equal(focus,null);
      assert.ok(draft.byId.has('link'));
      assert.equal(draft.pending,false);
    }
  );
});
