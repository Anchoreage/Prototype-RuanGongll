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
const common=['工作空间',['overview','home','工作概览']];
const resources=['资源',['guide','book','标注指南']];
const research=['研究',['todo','folder','案件工作台'],['cases/final','final','研究成果']];
const management=['研究管理',['quality','analysis','一致性分析'],['guides','book','指南管理']];
export const menu={
  student:[common,['学习',['teaching','teach','我的作业'],['work','pen','自主练习']],resources],
  teacher:[common,['教学',['teaching','teach','教学管理'],['lecture','projector','课堂讲解']],resources],
  researcher:[common,research,resources],
  lead:[common,research,management,resources],
  admin:[['系统管理',['users','users','用户与身份管理']]]
};
export const titles={tutorial:'互动教程',overview:'工作概览',todo:'我的待办',teaching:'我的作业',lecture:'课堂讲解',publications:'定稿转教学',
  users:'用户与身份管理',cases:'我的案件',adjudication:'我的裁定',manage:'案件管理',quality:'一致性分析',
  work:'自主练习',feedback:'学习反馈',review:'裁定练习',guide:'标注指南',guides:'指南管理'};

export function activePage(route,from){
  const [page]=route.split('/');
  if(page==='publications')return 'teaching';
  if(page==='tutorial')return 'guide';
  if(page==='feedback')return 'work';
  if(route==='cases/final'||(page==='cases' && from==='cases/final'))return 'cases/final';
  if(['review','adjudication','manage','cases'].includes(page))return 'todo';
  return page;
}

export function titleFor(identity,route){
  const active=activePage(route);
  const match=menu[identity]?.flatMap(([, ...items])=>items).find(([key])=>key===active);
  return match?.[2] || titles[route.split('/')[0]];
}

// Both the permission check and the page use these destinations. A standard
// identifies one frozen release, even if several releases share a title.
export const teachingFilters=['','pending','assigned','draft','submitted','open'];
export function teachingLocation(route){
  const [page,section='']=route.split('/');
  if(page!=='teaching')return null;
  if(teachingFilters.includes(section))return {kind:'list',filter:section};
  if(['manage','new','progress'].includes(section))return {kind:'teacher',view:section};
  const target=section.match(/^(assign|progress)-(.+)$/);
  if(target)return {kind:'teacher',view:target[1],standardId:target[2]};
  return {kind:'task',standardId:section};
}

// Only describe the type of destination before sign-in. Never look up a
// private title or echo the case / assignment identifier from a shared URL.
export function loginTarget(route){
  const [page,section]=route.split('/');
  if(page==='overview')return null;
  const research='研究员或研究负责人';
  switch(page){
    case 'cases': {
      const name=!section?'案件工作台':section==='final'?'研究成果':section==='review'?'我裁定的案件':'案件详情';
      return {name,role:research};
    }
    case 'manage':return {name:'我创建的案件',role:identityNames.lead};
    case 'teaching': {
      const {kind,view,filter}=teachingLocation(route);
      if(kind==='teacher'){
        const names={manage:'教学管理',new:'新建教学任务',assign:'分派教学任务',progress:'分派与进度'};
        return {name:names[view],role:identityNames.teacher};
      }
      const filters={pending:'待办作业',assigned:'待领取的作业',draft:'作答中的作业',submitted:'已提交的作业',open:'公开练习'};
      return {name:kind==='task'?'教学任务详情':filters[filter]||'教学作业',role:'学生或教师'};
    }
    case 'quality':case 'review':case 'adjudication':return {name:titles[page],role:research};
    case 'work':case 'feedback':return {name:titles[page],role:identityNames.student};
    case 'publications':case 'lecture':return {name:titles[page],role:identityNames.teacher};
    case 'guides':return {name:titles[page],role:identityNames.lead};
    case 'users':return {name:titles[page],role:identityNames.admin};
    default:return {name:titles[page]};
  }
}

// Shared routes follow the active identity. A direct link can select another
// granted identity. A missing grant must never render the destination component.
export function resolveSpace(user,route,preferred){
  if(!user)return {identity:null,allowed:false};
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
    case 'teaching':{
      const location=teachingLocation(route);
      if(location.kind==='teacher')target='teacher';
      else if(location.filter)target=study;
      else target=current==='teacher'?'teacher':education;
      break;
    }
    case 'publications':case 'lecture':target='teacher';break;
    case 'work':case 'feedback':target='student';break;
    case 'users':target='admin';break;
    case 'guides':case 'manage':target='lead';break;
    case 'quality':case 'cases':case 'review':case 'adjudication':target=research;break;
    case 'tutorial':case 'guide':target=current==='admin'?education:current;break;
  }
  return granted.includes(target)?{identity:target,allowed:true}:{identity:current,allowed:false};
}
