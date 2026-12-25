import {compareRelations} from '../src/relationComparison.js';
import {dice,dimensions,qualitySummary} from '../src/qualityMetrics.js';
import {caseResult} from '../src/casePurpose.js';
import {reviewers} from './cases.js';

const methods=[
  '仅含已定稿案件，按成果类型分别统计。负责人可查看本人所建案件的团队对照，裁定者可查看匿名对照，标注员可查看本人提交与定稿的差异。',
  '标注员之间按案两两比较，每对计一次。单人案件无同伴样本。与定稿对照时，每份提交各计一次。',
  '一致率为 Dice 系数，即 2 × 匹配数 ÷ 双方条目数之和。汇总时先合计条目数。双方均为空或缺少提交凭据时不计入有效样本。',
  '切割比较末轮提交的 UTF-16 半开区间，与定稿对照时使用统一边界。正式多人标注的两两最低一致率须超过 80%，团队试标保留低一致性样本。',
  '标签按区间和完整标签代码匹配。采用通过复核的要素稿，旧案使用已提交标注稿。关系按端点区间、完整代码、方向和嵌套逐条匹配，代码相同且重叠的同一组合并计一次。',
  '按北京时间的定稿月份分组。退回记录仅统计有对应已提交稿件的轮次，不重复计入一致率。各项分歧每侧最多列三例。'
];

const keyOf=p=>p.start+':'+p.end;
const range=p=>'['+p.start+', '+p.end+')';
function metric(left,right,matched,leftOnly,rightOnly) {
  return {left,right,matched,score:dice(left,right,matched),
    leftOnly:leftOnly.slice(0,3),rightOnly:rightOnly.slice(0,3)};
}

function excerpt(text,{start,end}) {
  if(!text || start<0 || end>text.length || start>=end)return '';
  // Never reproduce an entire short document, even in a single-span case.
  const whole=start===0 && end===text.length;
  const chars=Array.from(text.slice(start,Math.min(start+32,end)).replace(/[\s\p{Cc}\p{Cf}]+/gu,' ').trim());
  const limit=whole?Math.min(14,chars.length-1):14;
  const sample=chars.slice(0,limit).join('');
  return sample?'「'+sample+(chars.length>limit || end-start>32?'…':'')+'」':'';
}

function spans(left,right,labels,text,dispute) {
  if (!left || !right) return null;
  const key=p=>labels ? keyOf(p)+':'+p.label : keyOf(p);
  const index=list=>new Map(list.map((p,i)=>[key(p),i]));
  const a=index(left),b=index(right);
  function only(list,x,y) {
    const examples=[];
    let count=0;
    for(const [id,i] of x) {
      if(y.has(id))continue;
      const p=list[i];
      if(labels)dispute?.('label',p.label);
      if(++count<=3)examples.push((labels?'p'+(i+1)+' '+p.label+' ':'')+range(p)+excerpt(text,p));
    }
    return {count,examples};
  }
  const extra=only(left,a,b);
  return metric(a.size,b.size,a.size-extra.count,extra.examples,only(right,b,a).examples);
}

function compare(a,b,{guide,text},dispute) {
  const rows=compareRelations(a.annotation,b.annotation,guide);
  const matched=rows.filter(row=>row.status==='correct').length;
  const examples=side=>rows.filter(row=>row.status!=='correct' && row[side])
    .map(row=>{
      dispute?.('relation',row[side].type);
      return row[side].number+' '+row[side].expression;
    });
  const left=examples('expected'),right=examples('actual');
  return {left:a.name,right:b.name,
    cuts:spans(a.cuts,b.cuts,false,text),labels:spans(a.labels,b.labels,true,text,dispute),
    relations:metric(matched+left.length,matched+right.length,matched,left,right)};
}

function submitted(versions,id,decision) {
  const version=versions?.[id];
  if (!version?.submitted) return null;
  const references=decision?.submittedVersions;
  if (references && !references.some(v=>v.userId===id && v.version===version.version)) return null;
  return version;
}

function returnCounts(c,entries) {
  const rounds=(history,field)=>(history||[]).filter(h=>entries.some(e=>
    (!h.targets || h.targets.includes(e.author)) && h[field]?.[e.author]?.submitted)).length;
  return {cuts:rounds(c.history,'cuts'),labels:rounds(c.elementHistory,'elements'),relations:rounds(c.annotationHistory,'annotations')};
}

// Collect every unmatched code on both sides of submission/final comparisons.
// Peer comparisons and the three-example display limit do not affect counts.
function teamMetrics() {
  const members=new Map(),rules=new Map();
  function dispute(kind,code) {
    const key=kind+':'+code;
    if(!rules.has(key))rules.set(key,{kind,code,count:0});
    rules.get(key).count++;
  }
  function record(userId,pair,returns) {
    if(!members.has(userId))members.set(userId,{userId,cases:0,returns:0});
    const member=members.get(userId);
    member.cases++;
    member.returns+=returns.cuts+returns.labels+returns.relations;
    for(const key of Object.keys(dimensions)){
      const total=member[key]??={matched:0,left:0,right:0,score:null};
      const m=pair[key];
      if(!m)continue;
      total.matched+=m.matched;total.left+=m.left;total.right+=m.right;
      total.score=dice(total.left,total.right,total.matched);
    }
  }
  function summary(db) {
    const names=new Map();
    if(members.size) {
      const rows=db.prepare('SELECT id,display FROM users WHERE id IN (SELECT value FROM json_each(?))');
      for(const u of rows.iterate(JSON.stringify([...members.keys()])))names.set(u.id,u.display);
    }
    return {
      memberStats:[...members.values()].map(m=>({...m,displayName:names.get(m.userId)||m.userId})),
      ruleDisputes:[...rules.values()].sort((a,b)=>b.count-a.count || a.code.localeCompare(b.code)).slice(0,10)
    };
  }
  return {dispute,record,summary};
}

function caseReport(c,{id,canCreate},groups) {
  const team=canCreate && c.creatorId===id;
  const scope=team?'team':c.annotatorIds.includes(id)?'self':reviewers(c).includes(id)?'review':null;
  if (!scope) return null;
  const result=caseResult(c,{stored:true});
  if(!result.submissionCount)return null;
  const entries=[];
  for (const [i,author] of c.annotatorIds.entries()) {
    if (scope==='self' && author!==id) continue;
    const annotation=submitted(c.annotations,author,c.final);
    if (!annotation) continue;
    const cut=submitted(c.cuts,author);
    const elements=c.elementDecision ? submitted(c.elements,author,c.elementDecision) : null;
    const labels=c.elementDecision ? elements?.props : annotation.props;
    const name=scope==='self'?'我的提交':'标注员 '+(i<26?String.fromCharCode(65+i):i+1);
    entries.push({author,annotation,labels,cuts:cut?.spans,name,cutVersion:cut?.version,elementVersion:elements?.version});
  }
  if (!entries.length) return null;

  const peer=[];
  for (let i=0;i<entries.length;i++) {
    for (let j=i+1;j<entries.length;j++) peer.push(compare(entries[i],entries[j],c));
  }
  const stats=team && groups.get(result.outcome);
  const final=entries.map(e=>{
    const pair=compare(e,{name:'定稿',cuts:c.unified,labels:c.final.props,annotation:c.final},c,stats?.dispute);
    if(stats)stats.record(e.author,pair,returnCounts(c,[e]));
    return pair;
  });

  // Keep each case anonymous. Only the separate creator summary identifies authors.
  return {id:c.id,title:c.title,type:c.type,guideVersion:c.final.guideVersion ?? c.guide.version,
    date:new Date(Date.parse(c.final.at)+8*3600000).toISOString().slice(0,10),
    scope,...result,single:result.submissionCount===1,version:c.final.version,
    choice:c.final.choice,itemized:Boolean(c.itemDecision),elementReviewed:Boolean(c.elementDecision),
    returns:returnCounts(c,entries),
    submissions:entries.map(e=>({name:e.name,cutVersion:e.cutVersion,elementVersion:e.elementVersion,version:e.annotation.version})),
    peer,final};
}

export function qualityReport(db,user) {
  const cases=[];
  const groups=new Map();
  if(user.canCreate)for(const key of ['formal','team-pilot','solo-pilot','single'])groups.set(key,teamMetrics());
  const rows=db.prepare("SELECT data FROM cases WHERE json_extract(data,'$.stage')='final' ORDER BY json_extract(data,'$.final.at') DESC, id").iterate();
  for (const row of rows) {
    const c=JSON.parse(row.data);
    if (!c.final) continue;
    const result=caseReport(c,user,groups);
    if (result) cases.push(result);
  }
  const summaries=outcome=>{
    const selected=cases.filter(c=>c.outcome===outcome);
    return {peer:qualitySummary(selected.filter(c=>c.scope!=='self'),'peer'),final:qualitySummary(selected,'final'),
      ...groups.get(outcome)?.summary(db)};
  };
  return {generatedAt:new Date().toISOString(),methods,cases,...summaries('formal'),
    teamPilot:summaries('team-pilot'),soloPilot:summaries('solo-pilot'),single:summaries('single')};
}
