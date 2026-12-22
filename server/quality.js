import {compareRelations} from '../src/relationComparison.js';
import {dice,qualitySummary} from '../src/qualityMetrics.js';
import {caseResult} from '../src/casePurpose.js';

const methods=[
  '正式成果、团队试标、单人试标和减员后的单稿分别统计。仅含已定稿案件。研究负责人可以查看本人所建案件的团队对照，其他案件仅统计本人提交与定稿的差异。',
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

function spans(left,right,labels) {
  if (!left || !right) return null;
  const key=p=>labels ? keyOf(p)+':'+p.label : keyOf(p);
  const name=(p,i)=>labels?'p'+(i+1)+' '+p.label+' '+range(p):range(p);
  const a=new Map(left.map((p,i)=>[key(p),name(p,i)]));
  const b=new Map(right.map((p,i)=>[key(p),name(p,i)]));
  const only=(x,y)=>[...x].filter(([id])=>!y.has(id)).map(([,label])=>label);
  const extra=only(a,b);
  return metric(a.size,b.size,a.size-extra.length,extra,only(b,a));
}

function compare(a,b,guide) {
  const rows=compareRelations(a.annotation,b.annotation,guide);
  const matched=rows.filter(row=>row.status==='correct').length;
  const examples=side=>rows.filter(row=>row.status!=='correct' && row[side])
    .map(row=>row[side].number+' '+row[side].expression);
  const left=examples('expected'),right=examples('actual');
  return {left:a.name,right:b.name,
    cuts:spans(a.cuts,b.cuts,false),labels:spans(a.labels,b.labels,true),
    relations:metric(matched+left.length,matched+right.length,matched,left,right)};
}

function submitted(versions,id,decision) {
  const version=versions?.[id];
  if (!version?.submitted) return null;
  const references=decision?.submittedVersions;
  if (references && !references.some(v=>v.userId===id && v.version===version.version)) return null;
  return version;
}

function caseReport(c,{id,canCreate}) {
  const team=canCreate && c.creatorId===id;
  if (!team && !c.annotatorIds.includes(id)) return null;
  const result=caseResult(c,{stored:true});
  if(!result.submissionCount)return null;
  const entries=[];
  for (const [i,author] of c.annotatorIds.entries()) {
    if (!team && author!==id) continue;
    const annotation=submitted(c.annotations,author,c.final);
    if (!annotation) continue;
    const cut=submitted(c.cuts,author);
    const elements=c.elementDecision ? submitted(c.elements,author,c.elementDecision) : null;
    const labels=c.elementDecision ? elements?.props : annotation.props;
    const name=team?'标注员 '+(i<26?String.fromCharCode(65+i):i+1):'我的提交';
    entries.push({author,annotation,labels,cuts:cut?.spans,name,cutVersion:cut?.version,elementVersion:elements?.version});
  }
  if (!entries.length) return null;

  const peer=[];
  for (let i=0;i<entries.length;i++) {
    for (let j=i+1;j<entries.length;j++) peer.push(compare(entries[i],entries[j],c.guide));
  }
  const final=entries.map(e=>compare(e,{name:'定稿',cuts:c.unified,labels:c.final.props,annotation:c.final},c.guide));
  const returns=(history,field)=>(history||[]).filter(h=>entries.some(e=>
    (!h.targets || h.targets.includes(e.author)) && h[field]?.[e.author]?.submitted)).length;

  // Whitelist every field. Never send the text, original versions, user IDs,
  // adjudicator comments, individual corrections or other private case fields.
  return {id:c.id,title:c.title,type:c.type,guideVersion:c.final.guideVersion ?? c.guide.version,
    date:new Date(Date.parse(c.final.at)+8*3600000).toISOString().slice(0,10),
    scope:team?'team':'self',...result,single:result.submissionCount===1,version:c.final.version,
    choice:c.final.choice,elementReviewed:Boolean(c.elementDecision),
    returns:{cuts:returns(c.history,'cuts'),labels:returns(c.elementHistory,'elements'),relations:returns(c.annotationHistory,'annotations')},
    submissions:entries.map(e=>({name:e.name,cutVersion:e.cutVersion,elementVersion:e.elementVersion,version:e.annotation.version})),
    peer,final};
}

export function qualityReport(db,user) {
  const cases=[];
  const rows=db.prepare("SELECT data FROM cases WHERE json_extract(data,'$.stage')='final' ORDER BY json_extract(data,'$.final.at') DESC, id").iterate();
  for (const row of rows) {
    const c=JSON.parse(row.data);
    if (!c.final) continue;
    const result=caseReport(c,user);
    if (result) cases.push(result);
  }
  const summaries=outcome=>{
    const selected=cases.filter(c=>c.outcome===outcome);
    return {peer:qualitySummary(selected.filter(c=>c.scope==='team'),'peer'),final:qualitySummary(selected,'final')};
  };
  return {generatedAt:new Date().toISOString(),methods,cases,...summaries('formal'),
    teamPilot:summaries('team-pilot'),soloPilot:summaries('solo-pilot'),single:summaries('single')};
}
