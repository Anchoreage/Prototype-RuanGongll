// This describes navigation only. Server grants and per-case assignments are
// rechecked independently, even for the demo account.
export const identityNames={student:'学生',teacher:'教师',researcher:'研究员',lead:'研究负责人',admin:'管理员'};
export const researchIdentity=id=>id==='researcher'||id==='lead';

export function identitiesFor(user){
  if(!user)return [];
  const result=[];
  if(!user.isTeacher || user.demo)result.push('student');
  if(user.isTeacher)result.push('teacher');
  if(!user.canCreate || user.demo)result.push('researcher');
  if(user.canCreate)result.push('lead');
  if(user.isAdmin)result.push('admin');
  return result;
}

export const homeFor=id=>id==='admin'?'users':'overview';
const common=['工作空间',['overview','home','工作概览'],['todo','todo','我的待办']];
const guide=['guide','book','标注指南'];
const lessons=['教学',['teaching/manage','book','教学案例'],['teaching','teach','作业管理'],['lecture','projector','课堂讲解']];
const training=[['work','pen','自主练习'],['feedback','chart','学习反馈']];
const research=['个人研究',['cases','folder','我的案件'],['cases/final','final','研究成果']];
const resources=['资源',guide];
const management=['研究管理',['manage','folder','案件管理'],['quality','analysis','一致性分析'],['guides','book','指南管理']];
export const menu={
  guest:[['本地沙盒练习',['work','pen','独立练习'],['review','scale','裁定练习'],training[1],guide]],
  student:[common,['学习',['teaching','teach','我的作业'],...training],resources],
  teacher:[['工作空间',common[1]],lessons,resources],
  researcher:[common,research,resources],
  lead:[common,research,management,resources],
  admin:[['系统管理',['users','users','用户与身份管理']]]
};
export const titles={overview:'工作概览',todo:'我的待办',teaching:'我的作业',lecture:'课堂讲解',publications:'定稿转教学',
  users:'用户与身份管理',cases:'我的案件',adjudication:'我的裁定',manage:'案件管理',quality:'一致性分析',
  work:'自主练习',feedback:'学习反馈',review:'裁定练习',guide:'标注指南',guides:'指南管理'};

export function activePage(route,from){
  const [page,id]=route.split('/');
  if(page==='publications'||route==='teaching/manage')return 'teaching/manage';
  if(page==='review'||page==='adjudication'||route==='cases/review')return 'cases';
  if(page==='cases' && id)return id==='final'?'cases/final':from==='manage'?'manage':'cases';
  return page;
}

export function titleFor(identity,route){
  const match=menu[identity]?.flatMap(([, ...items])=>items).find(([key])=>key===route);
  if(match)return match[2];
  if(route==='teaching/progress'||route.startsWith('teaching/assign-'))return '任务分派与进度';
  if(route.startsWith('teaching/'))return identity==='teacher'?'作业管理':'我的作业';
  if(route==='cases/review')return '我裁定的案件';
  return titles[route.split('/')[0]];
}

// Shared routes follow the active identity. A direct link can select another
// granted identity. A missing grant must never render the destination component.
export function resolveSpace(user,route,preferred){
  if(!user)return {identity:'guest',allowed:true};
  const granted=identitiesFor(user);
  const current=granted.includes(preferred)?preferred:granted[0];
  const education=granted[0];
  const study=granted.includes('student')?'student':education;
  const research=researchIdentity(current)?current:user.canCreate?'lead':'researcher';
  const [page,sub]=route.split('/');
  let target;
  switch(page){
    case 'overview':target=sub?'teacher':current;break;
    case 'todo':target=researchIdentity(current)?current:current==='student'?current:research;break;
    case 'teaching':
      if(sub==='manage'||sub==='progress'||sub?.startsWith('assign-'))target='teacher';
      else if(sub==='submitted'||sub==='draft')target=study;
      else target=current==='teacher'?'teacher':education;
      break;
    case 'publications':case 'lecture':target='teacher';break;
    case 'work':case 'feedback':target='student';break;
    case 'users':target='admin';break;
    case 'guides':case 'manage':target='lead';break;
    case 'quality':case 'cases':case 'review':case 'adjudication':target=research;break;
    case 'guide':target=current==='admin'?education:current;break;
  }
  return granted.includes(target)?{identity:target,allowed:true}:{identity:current,allowed:false};
}
