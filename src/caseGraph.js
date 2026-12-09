import { isPropositionLabel, numbering } from './data.js';

const ink = '#244d42';
const xml = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]));

// Build drawing nodes independently of the stored relation IDs: the guide
// deliberately uses one visual node for M(J(...), p) and for aliases under I.
export function buildGraphFigures(props, rels) {
  const names = numbering(props, rels);
  const nodes = new Map(), relationById = new Map(rels.map(r => [r.id, r]));
  const groups = new Map();
  function root(id) {
    let next = id;
    while (groups.has(next)) next = groups.get(next);
    return next;
  }
  for (const r of rels.filter(r => r.type === 'I')) {
    const first = root(r.sources[0]);
    for (const id of r.sources.slice(1)) {
      const other = root(id);
      if (other !== first) groups.set(other, first);
    }
  }
  for (const p of [...props].sort((a,b) => a.start-b.start)) {
    if (!isPropositionLabel(p.label)) continue;
    const id = root(p.id);
    if (!nodes.has(id)) nodes.set(id, {id, type:'prop', caption:[], memberIds:[]});
    nodes.get(id).caption.push(names[p.id]);
    nodes.get(id).memberIds.push(p.id);
  }
  const alias = id => {
    const r = relationById.get(id);
    if (r?.type === 'I') return root(r.sources[0]);
    if (r?.type === 'M' && relationById.get(r.sources[0])?.type === 'J') return r.sources[0];
    return root(id);
  };
  const edges = [];
  for (const r of rels) {
    const center = alias(r.id);
    if (r.type === 'I') continue;
    if (!nodes.has(center)) nodes.set(center, {id:center,type:relationById.get(center).type});
    for (const source of r.sources) {
      const nested = relationById.get(source);
      const from = alias(r.type === 'S' && nested?.type === 'M' ? nested.target : source);
      if (from !== center) edges.push({from,to:center,arrow:false});
    }
    if (r.target) edges.push({from:center,to:alias(r.target),arrow:true});
  }
  // Keep independent arguments in separate figures, retaining case-wide numbering.
  const neighbors = new Map([...nodes.keys()].map(id => [id, []]));
  for (const {from,to} of edges) {
    if (!nodes.has(from) || !nodes.has(to)) throw Error('论证图含无效端点。');
    neighbors.get(from).push(to); neighbors.get(to).push(from);
  }
  const visited = new Set(), figures = [];
  for (const id of nodes.keys()) {
    if (visited.has(id)) continue;
    if (rels.length && !neighbors.get(id).length && nodes.get(id).memberIds?.length === 1) continue;
    const ids = new Set([id]);
    for (const current of ids) {
      visited.add(current);
      for (const other of neighbors.get(current)) ids.add(other);
    }
    figures.push(draw([...ids].map(key => nodes.get(key)), edges.filter(edge => ids.has(edge.from))));
  }
  return figures;
}

function draw(nodes, edges) {
  const levels = new Map(nodes.map(n => [n.id, 0]));
  const counts = new Map(levels);
  const outgoing = new Map(nodes.map(n => [n.id, []]));
  for (const e of edges) {
    counts.set(e.to, counts.get(e.to)+1);
    outgoing.get(e.from).push(e.to);
  }
  const queue = nodes.filter(n => !counts.get(n.id)).map(n => n.id);
  for (let i=0; i<queue.length; i++) {
    const id = queue[i];
    for (const next of outgoing.get(id)) {
      levels.set(next, Math.max(levels.get(next), levels.get(id)+1));
      counts.set(next,counts.get(next)-1);
      if (!counts.get(next)) queue.push(next);
    }
  }
  const columns = new Map(), positions = new Map();
  for (const node of nodes) {
    const column = levels.get(node.id);
    if (!columns.has(column)) columns.set(column, []);
    columns.get(column).push(node);
  }
  const maxRows = Math.max(...Array.from(columns.values(), col=>col.length));
  const height = Math.max(110, maxRows*68+32);
  let x = 24;
  for (const [,column] of [...columns].sort(([a],[b])=>a-b)) {
    const width = Math.max(40,...column.map(n => n.caption ? n.caption.join('/').length*9+18 : 32));
    column.forEach((n,i) => positions.set(n.id, {x:x+width/2,y:(height-68*(column.length-1))/2+i*68,
      hw:n.caption ? Math.max(19,n.caption.join('/').length*4.5+8) : 11}));
    x += width+54;
  }
  const width = x-30;
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="论证图" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs><marker id="tip" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L8 4L0 8Z" fill="${ink}"/></marker></defs><rect width="100%" height="100%" fill="white"/>`];
  for (const e of edges) {
    const a=positions.get(e.from), b=positions.get(e.to);
    if (a.x === b.x && a.y === b.y) continue;
    const vertical = a.x===b.x, sign = Math.sign(b.x-a.x);
    const x1=vertical?a.x:a.x+sign*a.hw, x2=vertical?b.x:b.x-sign*b.hw;
    const down = Math.sign(b.y-a.y);
    const y1=vertical?a.y+down*14:a.y, y2=vertical?b.y-down*14:b.y;
    parts.push(`<path d="M${x1},${y1} L${x2},${y2}" stroke="${ink}" fill="none"${e.arrow?' marker-end="url(#tip)"':''}/>`);
  }
  for (const n of nodes) {
    const {x:cx,y,hw}=positions.get(n.id);
    if (n.caption) parts.push(`<g data-prop-id="${xml(n.memberIds.at(-1))}" data-prop-ids="${xml(JSON.stringify(n.memberIds))}"><rect x="${cx-hw}" y="${y-13}" width="${2*hw}" height="26" fill="white" stroke="${ink}"/>`);
    else parts.push(`<circle cx="${cx}" cy="${y}" r="11" fill="${n.type==='S'?ink:'white'}" stroke="${ink}"/>`);
    const label = n.caption ? n.caption.join('/') : ['M','J'].includes(n.type) ? '+' : '';
    if (label) parts.push(`<text x="${cx}" y="${y+5}" text-anchor="middle" font-size="14" font-family="sans-serif" fill="${ink}">${xml(label)}</text>`);
    if (n.caption) parts.push('</g>');
  }
  return {width,height,svg:parts.join('')+'</svg>'};
}
