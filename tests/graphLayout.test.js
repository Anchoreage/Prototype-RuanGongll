import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGraphFigures} from '../src/caseGraph.js';
import {GUIDE_EXAMPLE} from '../src/data.js';

const props=n=>Array.from({length:n},(_,i)=>({id:'p'+(i+1),start:i,end:i+1,label:'SF'}));
const r=(id,type,sources,target=null)=>({id,type,sources,target});
const support=(a,b)=>r('s'+a+'-'+b,'S',['p'+a],'p'+b);

function overlaps([x,y],[u,v],box) {
  // Clip the segment to an unrelated node's bounding box plus 2 px clearance.
  let start=0,end=1;
  for (const [p,d,lo,hi] of [[x,u-x,box.x-2,box.right+2],[y,v-y,box.y-2,box.bottom+2]]) {
    if (!d) {
      if (p<lo || p>hi) return false;
    } else {
      const a=(lo-p)/d,b=(hi-p)/d;
      start=Math.max(start,Math.min(a,b));
      end=Math.min(end,Math.max(a,b));
    }
  }
  return start<=end;
}

// Read the rendered paths, ports, arrowheads and boxes from the actual SVG.
function verify(fig) {
  const {svg,width,height}=fig;
  const boxes=new Map();
  for (const [,id,x,y,w,h] of svg.matchAll(/<g data-prop-id="([^"]+)"[^>]*><rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/g)) {
    boxes.set(id,{x:+x,y:+y,right:+x + +w,bottom:+y + +h});
  }
  for (const [,x,y,r,id] of svg.matchAll(/<circle cx="([^"]+)" cy="([^"]+)" r="([^"]+)" data-node-id="([^"]+)"/g)) {
    boxes.set(id,{x:x-r,y:y-r,right:+x + +r,bottom:+y + +r});
  }
  assert.ok(boxes.size>0);
  for (const b of boxes.values()) assert.ok(b.x>0 && b.y>0 && b.right<width && b.bottom<height);
  const arrows=new Set([...svg.matchAll(/<polygon points="([^ ]+) /g)].map(m=>m[1]));
  assert.equal(arrows.size,(svg.match(/<polygon /g)||[]).length,'箭头不得重合');
  const paths=[];
  const ports=new Set();
  for (const [,d,from,to,type] of svg.matchAll(/<path d="M([^"]+)" data-from="([^"]+)" data-to="([^"]+)" data-type="([^"]+)"/g)) {
    const points=d.split(' L').map(v=>v.split(',').map(Number));
    assert.ok(boxes.has(from) && boxes.has(to));
    assert.ok(points.every(([x,y])=>x>0 && y>0 && x<width && y<height));
    for (const end of [points[0],points.at(-1)]) {
      const key=end.join(',');
      assert.ok(!ports.has(key),'同端口重叠 '+key);
      ports.add(key);
    }
    for (const [id,box] of boxes) {
      if (id===from || id===to) continue;
      for (let i=1;i<points.length;i++) {
        assert.equal(overlaps(points[i-1],points[i],box),false,from+' → '+to+' 穿过 '+id);
      }
    }
    paths.push({from,to,type,arrow:arrows.has(points.at(-1).join(','))});
  }
  assert.equal(paths.filter(p=>p.arrow).length,arrows.size);
  return paths;
}

test('课程文书第一图 p8 到组合节点避开 p6，组合与匹配共用加号，两个独立论证分别输出',()=>{
  const {props,rels}=GUIDE_EXAMPLE;
  const figures=buildGraphFigures(props,rels);
  assert.equal(figures.length,2);
  const [one,two]=figures.map(verify);
  assert.ok(one.some(p=>p.from==='P8' && p.to==='R5' && !p.arrow));
  assert.ok(one.some(p=>p.from==='R5' && p.to==='P3' && p.arrow));
  assert.ok(one.some(p=>p.from==='P3' && p.to==='R7' && !p.arrow));
  assert.equal(one.filter(p=>p.arrow).length,5);
  assert.equal(two.filter(p=>p.arrow).length,3);
  assert.deepEqual(buildGraphFigures(props,rels),figures);
});

test('支持和反对同一个命题时端口错开，直接反对与反对关系节点的箭头指向可区分',()=>{
  const rels=[support(1,2),support(2,3),support(2,5),r('a','A',['p4'],'p5')];
  const paths=verify(buildGraphFigures(props(5),rels)[0]);
  assert.deepEqual(paths.filter(p=>p.to==='p5' && p.arrow).map(p=>p.type),['S','A']);
  const nested=verify(buildGraphFigures(props(5),[...rels,r('b','A',['p3'],'s2-5')])[0]);
  assert.ok(nested.some(p=>p.from==='b' && p.to==='s2-5' && p.arrow));
});

test('宽同一组、交叉跨层连线、循环方向、同一结论多条入边保持端口和图形边界',()=>{
  const identity=r('i','I',Array.from({length:12},(_,i)=>'p'+(i+1)));
  const rels=[identity,support(1,14),support(13,14),support(14,15),support(15,13),
    ...Array.from({length:18},(_,i)=>support(16+i,15))];
  const fig=buildGraphFigures(props(33),rels)[0];
  assert.match(fig.svg,/>p1\/p2\/p3\/p4\/p5\/p6\/p7\/p8\/p9\/p10\/p11\/p12</);
  const paths=verify(fig);
  assert.equal(paths.filter(p=>p.arrow).length,22);
  assert.ok(paths.some(p=>p.from==='s15-13' && p.to==='p13' && p.arrow));
});

test('继承基础图元的标签、同一、匹配、组合和支持关系使用对应规范图，非命题不入图',()=>{
  const guide={tags:[{code:'X',base:'SF'},{code:'T',base:'AS'}],subtypes:[{code:'N',base:'GM-L'}],
    relations:['S','J','M','I','A'].map(base=>({code:'custom-'+base,base}))};
  const ps=['X','X','N','SM','X','T'].map((label,i)=>({...props(6)[i],label}));
  const rels=[r('i','custom-I',['p1','p5']),r('j','custom-J',['p1','p2']),
    r('m','custom-M',['j'],'p3'),r('s','custom-S',['m'],'p4'),r('a','custom-A',['p2'],'s')];
  const fig=buildGraphFigures(ps,rels,guide)[0];
  const paths=verify(fig);
  assert.equal(paths.length,7);
  assert.equal(paths.filter(p=>p.arrow).length,3);
  assert.match(fig.svg,/>p1\/p5</);
  assert.doesNotMatch(fig.svg,/>p6</);
  assert.ok(paths.some(p=>p.from==='p5' && p.to==='j'));
  assert.ok(paths.some(p=>p.from==='j' && p.to==='p3' && p.arrow));
});

test('长文本拆为多图，保持案内三位数命题编号，所有连线清晰',()=>{
  const rels=[];
  for(let i=1;i<=180;i+=6) rels.push(support(i,i+1),support(i+1,i+2),support(i+2,i+4),support(i+3,i+4),support(i+4,i+5));
  const figures=buildGraphFigures(props(180),rels);
  assert.equal(figures.length,30);
  for (const fig of figures) assert.equal(verify(fig).length,10);
  assert.match(figures.at(-1).svg,/>p180</);
});
