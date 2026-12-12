// Analyze source directly. Importing an application module here would risk
// starting its server or touching a real workspace.
import {readFileSync,readdirSync} from 'node:fs';
import {posix,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isBuiltin} from 'node:module';
import {parseAst} from 'rollup/parseAst';

const root=fileURLToPath(new URL('../',import.meta.url));
const extensions=['.js','.jsx','.mjs','.cjs'];
const adapters=new Set(['CaseApi.js','caseDocument.js','caseExport.js','useWorkspace.js','downloadJSON.js']);
const allowed={
  entry:['server'],browser:['browser','shared'],server:['server','shared'],shared:['shared']
};

function layer(file) {
  if (file.startsWith('server/')) return 'server';
  if (!file.startsWith('src/')) return 'entry';
  return file.endsWith('.jsx') || adapters.has(posix.basename(file)) ? 'browser' : 'shared';
}

function projectSources() {
  const files=new Map();
  function add(path) {
    files.set(path,readFileSync(resolve(root,path),'utf8'));
  }
  function walk(dir) {
    for (const item of readdirSync(resolve(root,dir),{withFileTypes:true})) {
      const file=posix.join(dir,item.name);
      if (item.isDirectory()) walk(file);
      else if (item.isFile() && extensions.includes(posix.extname(file))) add(file);
    }
  }
  walk('src'); walk('server');
  add('tools/serve.cjs'); add('vite.config.js');
  return files;
}

function references(source) {
  const found=[];
  function record(node,spec,kind) {
    const path=spec?.type==='Literal' ? spec.value :
      spec?.type==='TemplateLiteral' && !spec.expressions.length ? spec.quasis[0].value.cooked : null;
    found.push({line:source.slice(0,node.start).split('\n').length,kind,path:typeof path==='string'?path:null});
  }
  function visit(node) {
    if (!node || typeof node.type!=='string') return;
    if (node.type==='ImportDeclaration') record(node,node.source,'static');
    if ((node.type==='ExportNamedDeclaration' || node.type==='ExportAllDeclaration') && node.source)
      record(node,node.source,'reexport');
    if (node.type==='ImportExpression') record(node,node.source,'dynamic');
    if (node.type==='CallExpression' && node.callee.type==='Identifier' && node.callee.name==='require')
      record(node,node.arguments[0],'require');
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach(visit);
      else if (child && typeof child==='object') visit(child);
    }
  }
  visit(parseAst(source,{jsx:true}));
  return found;
}

// Tarjan's algorithm. A multi-file strongly connected component can
// contain more than one cycle. Include single-file self imports as well.
function cyclicComponents(files,edges) {
  const adjacent=new Map(files.map(file=>[file,[]]));
  for (const {from,to} of edges) adjacent.get(from).push(to);
  const index=new Map(),low=new Map(),active=new Set(),stack=[],cycles=[];
  function visit(v) {
    index.set(v,index.size); low.set(v,index.get(v));
    active.add(v); stack.push(v);
    for (const w of adjacent.get(v)) {
      if (!index.has(w)) {
        visit(w);
        low.set(v,Math.min(low.get(v),low.get(w)));
      } else if (active.has(w)) low.set(v,Math.min(low.get(v),index.get(w)));
    }
    if (low.get(v)!==index.get(v)) return;
    const component=[];
    let current;
    do {
      current=stack.pop();
      component.push(current); active.delete(current);
    } while (current!==v);
    if (component.length>1 || adjacent.get(v).includes(v)) cycles.push(component.sort());
  }
  for (const file of files) if (!index.has(file)) visit(file);
  return cycles;
}

const countBy=(list,key)=>list.reduce((map,x)=>{
  const k=key(x); map[k]=(map[k]||0)+1;
  return map;
},Object.create(null));

export function analyzeDependencies(sources) {
  const files=[...sources.keys()].sort(),pairs=new Map(),external=[],resources=[],unresolved=[];
  for (const from of files) {
    for (const ref of references(sources.get(from))) {
      const use={from,...ref};
      if (!ref.path) {unresolved.push(use);continue;}
      const path=ref.path.split(/[?#]/)[0];
      if (!path.startsWith('.')) {
        const pkg=path.split('/').slice(0,path.startsWith('@')?2:1).join('/');
        external.push({...use,package:isBuiltin(path)?'node':pkg});continue;
      }
      const base=posix.join(posix.dirname(from),path);
      if (/\.(css|json|svg|png|jpg|woff2?)$/i.test(base)) {resources.push(use);continue;}
      const to=[base,...extensions.map(ext=>base+ext),...extensions.map(ext=>base+'/index'+ext)]
        .find(name=>sources.has(name));
      if (!to) {unresolved.push(use);continue;}
      const key=JSON.stringify([from,to]);
      if (!pairs.has(key)) pairs.set(key,{from,to,uses:[]});
      pairs.get(key).uses.push(ref);
    }
  }
  const edges=[...pairs.values()];
  const direct=edges.filter(e=>e.uses.some(u=>u.kind!=='dynamic'));
  const dynamic=edges.filter(e=>e.uses.some(u=>u.kind==='dynamic'));
  const violations=edges.filter(e=>!allowed[layer(e.from)].includes(layer(e.to)));
  const inCount=countBy(edges,e=>e.to),outCount=countBy(edges,e=>e.from);
  const modules=files.map(file=>({file,layer:layer(file),in:inCount[file]||0,out:outCount[file]||0}));
  return {modules,edges,dynamic,resources,external,unresolved,violations,
    totals:{modules:files.length,edges:edges.length,direct:direct.length,dynamic:dynamic.length,
      byLayer:countBy(files,layer),byDirection:countBy(edges,e=>layer(e.from)+' → '+layer(e.to)),
      external:countBy(external,e=>e.package),resources:resources.length},
    staticCycles:cyclicComponents(files,direct),cycles:cyclicComponents(files,edges)};
}

function show(result) {
  console.log(JSON.stringify(result.totals,null,2));
  for (const [key,title] of [['staticCycles','静态循环分量'],['cycles','含动态导入的循环分量'],
    ['violations','越层依赖'],['unresolved','未解析引用'],['dynamic','内部动态导入']]) {
    console.log(title,result[key].length,JSON.stringify(result[key]));
  }
  for (const [key,title] of [['in','扇入'],['out','扇出']]) {
    const ranked=[...result.modules].sort((a,b)=>b[key]-a[key]).slice(0,10);
    console.log(title,ranked.map(m=>m.file+' ('+m[key]+')').join('、'));
  }
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const result=analyzeDependencies(projectSources());
  if (process.argv.includes('--json')) console.log(JSON.stringify(result,null,2));
  else show(result);
  if (process.argv.includes('--check') && (result.unresolved.length || result.cycles.length || result.violations.length))
    process.exitCode=1;
}
