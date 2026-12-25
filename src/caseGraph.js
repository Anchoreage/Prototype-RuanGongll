import { identityIndex, isPropositionLabel, numbering, relationBase } from './annotationRules.js';
import { layoutFigure } from './graphLayout.js';

const publicationInk = '#244d42';
const xml = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]));

// Build drawing nodes independently of the stored relation IDs: the guide
// deliberately uses one visual node for M(J(...), p) and for aliases under I.
export function buildGraphFigures(props, rels, guide, ink=publicationInk) {
  if(!/^#[0-9a-f]{6}$/i.test(ink))throw Error('图示颜色无效');
  rels=rels.map(r=>{
    const type=relationBase(r.type,guide);
    if (!type) throw Error('论证图含指南未定义的关系。');
    return {...r,type};
  });
  const names = numbering(props, rels);
  const nodes = new Map(), relationById = new Map(rels.map(r => [r.id, r]));
  const {root}=identityIndex(props,rels);
  for (const p of [...props].sort((a,b) => a.start-b.start)) {
    if (!isPropositionLabel(p.label,guide)) continue;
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
      if (from !== center) edges.push({from,to:center,arrow:false,type:r.type});
    }
    if (r.target) edges.push({from:center,to:alias(r.target),arrow:true,type:r.type});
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
    figures.push(draw([...ids].map(key => nodes.get(key)), edges.filter(edge => ids.has(edge.from)),ink));
  }
  return figures;
}

function draw(nodes, edges, ink) {
  const {width,height,positions,paths}=layoutFigure(nodes,edges);
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="论证图" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="white"/>`];
  for (const {from,to,arrow,points,type} of paths) {
    const d='M'+points.map(p=>p.x+','+p.y).join(' L');
    parts.push(`<path d="${d}" data-from="${xml(from)}" data-to="${xml(to)}" data-type="${xml(type)}" stroke="${ink}" stroke-width="1.25" fill="none"/>`);
    // Draw the arrowhead explicitly. Standalone SVG renderers may not resolve
    // marker URLs, and inline figures must not share document-level marker IDs.
    if (arrow) {
      const {x,y}=points.at(-1);
      const base=x-7*Math.sign(x-points.at(-2).x);
      parts.push(`<polygon points="${x},${y} ${base},${y-3} ${base},${y+3}" fill="${ink}"/>`);
      if (type==='M') {
        const a=points[0],b=points.at(-1);
        const mx=(a.x+b.x)/2,my=(a.y+b.y)/2;
        parts.push(`<rect x="${mx-9}" y="${my-8}" width="18" height="16" rx="3" fill="white" stroke="${ink}" stroke-width="1"/>`);
        parts.push(`<text x="${mx}" y="${my+4}" text-anchor="middle" font-size="11" font-weight="700" font-family="sans-serif" fill="${ink}">M</text>`);
      }
    }
  }
  for (const n of nodes) {
    const {x:cx,y,hw,hh}=positions.get(n.id);
    if (n.caption) parts.push(`<g data-prop-id="${xml(n.memberIds.at(-1))}" data-prop-ids="${xml(JSON.stringify(n.memberIds))}"><rect x="${cx-hw}" y="${y-hh}" width="${2*hw}" height="${2*hh}" fill="white" stroke="${ink}"/>`);
    else parts.push(`<circle cx="${cx}" cy="${y}" r="${hw}" data-node-id="${xml(n.id)}" fill="${n.type==='S'?ink:'white'}" stroke="${ink}"/>`);
    const label = n.caption ? n.caption.join('/') : ['M','J'].includes(n.type) ? '+' : '';
    if (label) parts.push(`<text x="${cx}" y="${y+5}" text-anchor="middle" font-size="14" font-family="sans-serif" fill="${ink}">${xml(label)}</text>`);
    if (n.caption) parts.push('</g>');
  }
  return {width,height,svg:parts.join('')+'</svg>'};
}
