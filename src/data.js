import {COURSE_CASE} from './courseCase.js';
import {isPropositionLabel,labelBase,numbering,validateRelations} from './annotationRules.js';
import {compareRelations} from './relationComparison.js';
export {numbering,expression,isPropositionLabel,checkRelation,canonicalizeRelation,validateRelations} from './annotationRules.js';

export const TAGS = [
  { code: 'SF', name: '个别事实判断', description: '关于本案具体对象、行为或证据的事实判断。', example: '原告已依约提供劳务。' },
  { code: 'GF', name: '一般事实判断', description: '经验法则、常识或科学规律等一般性事实判断。', example: '通常情况下，转账记录可反映资金往来。' },
  { code: 'SM', name: '个别规范判断', description: '对本案作出的法律评价，包括法律关系和裁判结论。', example: '被告应向原告支付该11000元。' },
  { code: 'GM', name: '一般规范判断', description: '可以适用于不特定案件的一般规范依据。', example: '当事人应当按照约定全面履行自己的义务。' },
  { code: 'IS', name: '争议焦点', description: '法院对本案争议的概括表达。', example: '本案争议焦点为……' },
  { code: 'AS', name: '态度声明', description: '法院就有关主张表明态度。结合上下文区分个案规范判断。', example: '本院不予采纳。' },
  { code: 'SS', name: '总结性陈述', description: '位于整体说理末尾，概括法院的总结。', example: '综上所述，……' },
  { code: 'JG', name: '判决依据', description: '法院在总结性陈述后列举裁判依据。', example: '依照……第二款规定，' },
  { code: 'JD', name: '判决结果', description: '法院最终作出的裁判决定。', example: '裁定如下：驳回谢某的再审申请。' },
  { code: 'Non-O', name: '其它非论证成分', description: '无法归入前五类的非论证文本。', example: '法院认为：' },
];
// The published v1.2 template and saved guide digests contain only code and
// name for subtypes. Keep the teaching notes available on the live guide
// without adding fields to that serialized snapshot.
function subtype(code,name,description,example){
  return Object.defineProperties({code,name},{
    description:{value:description},example:{value:example}
  });
}
export const SUBTYPES = [
  subtype('GM-L','法律条文','直接引用或完整转述法律、司法解释等法源中的规范。','《民法典》第五百零九条第一款规定：“当事人应当按照约定全面履行自己的义务。”'),
  subtype('GM-I','法律解释','阐明法条的含义、适用范围或条件，包含对条文的理解。','本院认为，判断催告后的“合理期限”，应结合履行难度和交易习惯确定。'),
  subtype('GM-U','习惯与行业惯例','以社会习惯、交易习惯或行业通行做法为依据，说明应当如何行为。','依当地茶叶交易惯例，收购方应按扣除包装后的净重结算。'),
  subtype('GM-M','道德与价值观念','依据公平、诚信、公序良俗等原则或价值观念提出的一般行为要求。','基于诚信原则，经营者不得利用信息优势故意隐瞒商品瑕疵。'),
  subtype('GM-O','其他规范判断','无法归入前四类的一般规范，如不具法源性质的管理规定。','依该园区的车辆管理规定，外来货车应在指定区域卸货。'),
  subtype('SM-C','合同及合同解释','说明本案合同条款约定的权利义务，或解释该条款的含义。','案涉租赁合同约定，承租人应于每月五日前支付当月租金。')
];
export const RELATIONS = [
 {code:'S',name:'支持',description:'起点为终点的成立提供理由。',symbol:'●',example:'S(p5, p6)'},
 {code:'A',name:'反对',description:'反对者指向被反对命题或支持关系；真实转折论证中也可反对已有反对关系。',symbol:'○',example:'A(p3, S(p1, p2))'},
 {code:'J',name:'组合',description:'至少两个成员缺一不可地共同成立。成员按原文编号升序排列。',symbol:'⊕',example:'J(p2, p3)'},
 {code:'M',name:'匹配',description:'个别判断对应一般判断的构成要件；方向为个别到一般。',symbol:'⊕',example:'M(J(p2, p3), p1)'},
 {code:'I',name:'同一',description:'至少两个命题具有相同语义，后续关系使用同组最大序号命题。',symbol:'/',example:'I(p1, p2)'},
];
// Keep the published v1.2 snapshot stable for imports and teaching digests.
export function tagDescription(tag){
  return tag.code==='Non-O' && tag.description==='无法归入前五类的非论证文本。'
    ? '不属于 IS、AS、SS、JG 或 JD 的其他非论证文本。' : tag.description;
}
export const DEFAULT_GUIDE = {name:'中文裁判文书说理部分法律论证结构标注与图示指南',version:'v1.2',tags:TAGS,subtypes:SUBTYPES,relations:RELATIONS,sourceName:'课程标注与图示指南 v1.2（修订版）',sourceText:'',importedAt:null};
export const SENTENCES = [
 '当事人应当按照约定全面履行自己的义务。',
 '本案中，原、被告之间系劳务合同关系，',
 '原告已依约提供劳务，',
 '被告应按照原、被告之间的约定给付劳务报酬。',
 '根据原告提交的欠条、微信转账记录可以认定，',
 '被告尚欠原告劳务报酬11000元。',
];
export const CASE_TEXT = SENTENCES[0]+'\n\n'+SENTENCES.slice(1,4).join('')+'\n\n'+SENTENCES.slice(4).join('');
export const STANDARD_PROPS = SENTENCES.map((text,i)=>({id:'std-p'+(i+1),start:CASE_TEXT.indexOf(text),end:CASE_TEXT.indexOf(text)+text.length,label:['GM-L','SM','SF','SM','SF','SF'][i]}));
export const STANDARD_RELS = [
 {id:'std-r1',type:'J',sources:['std-p2','std-p3'],target:null},
 {id:'std-r2',type:'M',sources:['std-r1'],target:'std-p1'},
 {id:'std-r3',type:'S',sources:['std-r2'],target:'std-p4'},
 {id:'std-r4',type:'S',sources:['std-p5'],target:'std-p6'},
];
const guideSentences = [
  '依法成立的合同，自成立时生效。', SENTENCES[0],
  '当事人一方未支付价款、报酬、租金、利息，或者不履行其他金钱债务的，对方可以请求其支付。',
  ...SENTENCES.slice(1,5), '被告尚欠原告劳务报酬11000元，',
  '被告应向原告支付该11000元。','原告主张另有劳务报酬600元，','但其提供的证据不足以证明其主张，',
  '对其主张被告支付该600元劳务报酬的请求，','本院不予支持。',
];
const guideLabels = ['GM-L','GM-L','GM-L','SM','SF','SM','SF','SF','SM','SF','SF','SM','SM'];
export const GUIDE_EXAMPLE = {
  ...COURSE_CASE,
  props:guideSentences.map((text,i) => {
    const start = COURSE_CASE.text.indexOf(text);
    return {id:'P'+(i+1),start,end:start+text.length,label:guideLabels[i]};
  }),
  rels:[
    {id:'R1',type:'J',sources:['P4','P5'],target:null},
    {id:'R2',type:'M',sources:['R1'],target:'P2'},
    {id:'R3',type:'S',sources:['R2'],target:'P6'},
    {id:'R4',type:'S',sources:['P7'],target:'P8'},
    {id:'R5',type:'J',sources:['P6','P8'],target:null},
    {id:'R6',type:'M',sources:['R5'],target:'P3'},
    {id:'R7',type:'S',sources:['R6'],target:'P9'},
    {id:'R8',type:'S',sources:['P10'],target:'P12'},
    {id:'R9',type:'A',sources:['P11'],target:'P10'},
    {id:'R10',type:'S',sources:['P11'],target:'P13'},
  ],
};
const legacyExample = {title:'劳务报酬纠纷（六命题练习）',text:CASE_TEXT,props:STANDARD_PROPS,rels:STANDARD_RELS};
export function caseForAttempt(state) {
  return state.caseKey === 'guide-v1.2' ? GUIDE_EXAMPLE : legacyExample;
}
export const REVIEW_ITEMS = [
 {id:'c1',props:STANDARD_PROPS,title:'组合结构是否完整',text:'本案中，原、被告之间系劳务合同关系，原告已依约提供劳务，被告应按照约定给付劳务报酬。',a:'S(p3, p4)',b:'S(M(J(p2, p3), p1), p4)',suggestion:'B',explanation:'合同法律关系与已经履行劳务须共同对应履行义务规范；单独的事实命题没有表达完整的规范适用结构。'},
 {id:'c2',props:STANDARD_PROPS,title:'支持关系的方向',text:'根据原告提交的欠条、微信转账记录可以认定，被告尚欠原告劳务报酬11000元。',a:'S(p5, p6)',b:'S(p6, p5)',suggestion:'A',explanation:'欠条及转账记录是认定欠款事实的理由，方向应从证据判断 p5 指向欠款判断 p6。'},
];
export const FLOW_STAGES = [
 {code:'annotation',name:'标注',task:'要素标注与关系构建'},
 {code:'revision',name:'复核修订',task:'检查并修改标注'},
];
export const REVIEW_CHECKS = [
 {code:'boundaries',name:'要素边界',description:'已对照原文检查选区范围与完整性'},
 {code:'labels',name:'标签类型',description:'已依据当前指南检查标签及子类型'},
 {code:'relations',name:'关系结构',description:'已检查关系方向、端点及嵌套结构'},
];
export function emptyReviewChecks(){return Object.fromEntries(REVIEW_CHECKS.map(x=>[x.code,false]));}
export function practiceReview(state){
  const {props,rels,guide,reviewChecks,submitted,stage}=state;
  const propositions=props.filter(p=>isPropositionLabel(p.label,guide)).length;
  const pending=REVIEW_CHECKS.filter(check=>reviewChecks?.[check.code]!==true);
  // A partial exercise can cover non-argument text alone. A relation is optional.
  const issue=submitted?'练习已提交。':!props.length?'请至少标注一个要素。':
    props.some(p=>!p.label)?'请先选择待标片段并补全标签。':validateRelations(props,rels,{guide});
  const reason=issue || (stage!=='revision'?'请先进入复核修订。':
    pending.length?'请确认'+pending.map(check=>check.name).join('、')+'。':'');
  return {propositions,nonPropositions:props.length-propositions,pending,
    canReview:stage==='annotation'&&!issue,canSubmit:!reason,issue,reason};
}
export function reviewComplete(state){return practiceReview(state).canSubmit;}
export function freshAttempt(guided=false, guide=DEFAULT_GUIDE, caseKey=guide.tags.some(t => t.code === 'Non-O') ? 'guide-v1.2' : 'legacy') {
  const revised = caseKey === 'guide-v1.2';
  const props = revised ? GUIDE_EXAMPLE.props.slice(0,5) : STANDARD_PROPS.slice(0,3);
  const rels = revised ? GUIDE_EXAMPLE.rels.slice(0,2) : STANDARD_RELS.slice(0,2);
  return {schemaVersion:1,caseKey,guide,props:guided?props:[],rels:guided?rels:[],mode:guided?'guided':'independent',stage:'annotation',trainingConfirmedAt:null,trialResult:null,reviewChecks:emptyReviewChecks(),reviewConfirmedAt:null,submitted:false,submittedAt:null,startedAt:Date.now(),elapsedSeconds:null};
}
export function validateGuide(g,{legacy=false}={}){
 if(!g||typeof g!=='object'||Array.isArray(g))return '指南必须是 JSON 对象。';
 if(typeof g.name!=='string'||!g.name.trim()||typeof g.version!=='string'||!g.version.trim())return '指南须包含名称 name 和版本 version。';
 const current = !legacy && /^v?1[.]2(?:$|[^0-9])/i.test(g.version.trim());
 for (const [key,entries] of [['tags',TAGS], ['relations',RELATIONS]]) {
   if (!Array.isArray(g[key])) return '缺少 '+key+' 列表。';
   const allowed = entries.map(x => x.code);
   const required = key === 'tags' && !current ? allowed.filter(isPropositionLabel) : allowed;
   const codes = g[key].map(x => x?.code);
   if (new Set(codes).size !== codes.length) return key+' 中的代码重复。';
   if (required.some(x => !codes.includes(x))) return key+' 必须包含 '+required.join('、')+'。';
   if (codes.some(x => !allowed.includes(x))) return key+' 包含不支持的代码。';
   if (g[key].some(x => typeof x.name !== 'string' || !x.name.trim() || typeof x.description !== 'string' || !x.description.trim())) return key+' 每个条目须有名称和定义。';
 }
 if (g.subtypes != null && !Array.isArray(g.subtypes)) return 'subtypes 须为数组。';
 const subs = g.subtypes || [];
 if (subs.some(x => !SUBTYPES.some(s => s.code === x?.code) || typeof x.name !== 'string' || !x.name.trim())) return '子类型代码或名称无效。';
 if (new Set(subs.map(x => x.code)).size !== subs.length) return '子类型代码重复。';
 if (current && SUBTYPES.some(s => !subs.some(x => x.code === s.code))) return '修订版指南须包含 SM-C 与五种 GM 子类型。';
 return null;
}
export function feedback(state){
 const {props:standardProps,rels:standardRels,text} = caseForAttempt(state);
 // Reserve exact pairs first. A single long selection must not satisfy several
 // expected propositions or be counted twice as both a mismatch and an extra.
 const remaining=new Set(state.props);
 const matches=new Map();
 const candidates=[];
 for(const p of standardProps){
   for(const x of state.props){
     const overlap=Math.min(p.end,x.end)-Math.max(p.start,x.start);
     if(overlap>0)candidates.push({p,x,score:overlap/(Math.max(p.end,x.end)-Math.min(p.start,x.start))});
   }
 }
 for(const {p,x} of candidates.sort((a,b)=>b.score-a.score)){
   if(matches.has(p)||!remaining.delete(x))continue;
   matches.set(p,x);
 }
 // Project the local overlap matches onto the same two-sided rows as a
 // submitted assignment. Display numbers never participate in matching.
 const reference=numbering(standardProps,standardRels),answer=numbering(state.props,state.rels);
 const element=(p,numbers)=>p?{id:p.id,number:numbers[p.id],start:p.start,end:p.end,
   label:p.label,text:text.slice(p.start,p.end)}:null;
 const guide=state.guide||DEFAULT_GUIDE;
 const elements=standardProps.map(p=>{
   const x=matches.get(p);
   const status=!x?'missing':x.start!==p.start||x.end!==p.end?'boundary':x.label===p.label?'correct':'label';
   const tag=guide.tags.find(t=>t.code===labelBase(p.label,guide));
   return {status,expected:element(p,reference),actual:element(x,answer),hint:tag&&tagDescription(tag)};
 });
 for(const x of remaining)elements.push({status:'extra',expected:null,actual:element(x,answer),
   hint:'该片段未对应课程参考要素，请核对切割边界或合并范围。'});
 const relations=compareRelations({props:standardProps,rels:standardRels},state,state.guide);
 // Preserve the existing local feedback summary and its detailed status names.
 const expected=elements.filter(row=>row.expected).map(({expected:p,actual:x,status,hint})=>({
   id:p.number,text:p.text,expected:p.label,actual:x?.label||'未标注',hint,
   status:status==='missing'?'缺少要素':status==='boundary'?(x.label!==p.label?'边界和标签均不同':'边界不同'):
     status==='label'?'标签不同':'正确'
 }));
 const expectedR=relations.filter(row=>row.expected).map(({expected,actual,status})=>({
   id:expected.id,expected:expected.expression,actual:actual?.expression,correct:status==='correct'}));
 const extraProps=elements.filter(row=>!row.expected).map(({actual:x,hint})=>({
   id:x.number,text:x.text,actual:x.label||'未标注',expected:'—',status:'额外要素',hint}));
 const extraRels=relations.filter(row=>!row.expected).map(({actual:r})=>({
   id:r.id,actual:r.expression,number:r.number}));
 return {elements,relations,expected,expectedR,extras:extraProps.length,extraR:extraRels.length,extraProps,extraRels,
   propCorrect:elements.filter(x=>x.status==='correct').length,relCorrect:relations.filter(x=>x.status==='correct').length};
}
