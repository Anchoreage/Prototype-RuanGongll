import {STANDARD_PROPS} from './data.js';
import {canonicalizeRelation, checkRelation, expression, relationBase} from './annotationRules.js';

export function parseExpression(text, caseProps=STANDARD_PROPS, guide) {
  if (typeof text !== 'string' || !text.trim()) throw Error('请输入一条完整的关系表达式。');
  const input = text.replace(/\s/g,'');
  const tokens = input.match(/[A-Z][A-Z0-9_-]*|p\d+|[(),]/g) || [];
  if (tokens.join('') !== input) throw Error('表达式只能包含关系代码、当前案件的命题编号、括号和逗号。');
  const props = [...caseProps].sort((a,b) => a.start-b.start || a.end-b.end);
  const rels = [];
  let index = 0;
  function read(depth) {
    if (depth > 100) throw Error('表达式的嵌套层级过多。');
    const token = tokens[index++];
    if (/^[pP]\d+$/.test(token || '') && tokens[index]!=='(') {
      const p = props[Number(token.slice(1))-1];
      if (!p || token.toLowerCase() !== 'p'+Number(token.slice(1))) throw Error('命题编号不存在。');
      return p.id;
    }
    const base=relationBase(token,guide);
    if (!base || tokens[index++] !== '(') throw Error('请使用本指南中的关系代码和完整表达式，例如 S(p1,p2)。');
    const args = [read(depth+1)];
    while (tokens[index] === ',') {index++; args.push(read(depth+1));}
    if (tokens[index++] !== ')') throw Error('括号不匹配。');
    const directed = ['S','A','M'].includes(base);
    if (directed && args.length !== 2) throw Error('有向关系必须有起点和终点两个参数。');
    const candidate = {type:token,sources:directed ? [args[0]] : args,target:directed ? args[1] : null};
    const normalized = canonicalizeRelation(candidate,props,rels,guide);
    // Shared subexpressions refer to the same relation node.
    const prior = rels.find(r => r.type === normalized.type && r.target === normalized.target && r.sources.length === normalized.sources.length && r.sources.every((id,i) => normalized.sources[i] === id));
    if (prior) return prior.id;
    const error = checkRelation(candidate,props,rels,guide);
    if (error) throw Error(error);
    let id = 'expr-r'+rels.length;
    while (props.some(p => p.id === id) || rels.some(r => r.id === id)) id += '_';
    rels.push({...normalized,id});
    return id;
  }
  const result = read(0);
  if (index !== tokens.length || !rels.some(r => r.id === result)) throw Error('请输入一条完整的关系表达式。');
  return {props,rels};
}

export function validateExpression(text, caseProps, guide) {
  const {props,rels}=parseExpression(text,caseProps,guide);
  // The parser emits children before their parent, ending with the root.
  return expression(rels.at(-1).id,props,rels,{guide}).replace(/\s/g,'');
}

// Live previews may receive an incomplete expression on every keystroke.
// Submission still uses validateExpression for the specific validation error.
export function expressionToVersion(expressionText, props, guide) {
  try { return parseExpression(expressionText,props,guide); }
  catch { return null; }
}
