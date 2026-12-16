import {randomBytes} from 'node:crypto';
import {installDemoData} from '../server/api.js';
import {SAMPLE_CANDIDATES} from '../server/sampleCatalog.js';
import {GUIDE_EXAMPLE} from '../src/data.js';
import {classroomExample} from '../src/lectureModel.js';

const sample=id=>SAMPLE_CANDIDATES.find(row=>row.id===id);
const title=name=>'演示 · '+name;
const idOf=actor=>actor.user.id;

// Each saved draft and submission uses the most recent server revision.
function prepareCases(api,admin,a,b,teacher) {
  function create(material,name,authors,reviewer) {
    const {type='普通裁判文书',metadata,source,text}=material;
    let item=api('cases',admin,{
      title:title(name),type,text,annotatorIds:authors.map(idOf),reviewerId:idOf(reviewer),
      metadata:{...metadata,source:typeof source==='string'?source:[source.title,source.locator].join(' ')}
    }).case;
    return (who,step,payload)=>{
      item=api('cases/'+item.id+'/'+step,who,{...payload,revision:item.revision}).case;
    };
  }
  function annotate(material,name,authors,reviewer,omitted=false) {
    const act=create(material,name,authors,reviewer);
    const {props}=material;
    act(authors[0],'cuts',{spans:props,submit:true});
    act(authors[1],'cuts',{spans:omitted?props.slice(0,-1):props,submit:true});
    act(reviewer,'unify',{spans:props,reason:omitted?'补齐乙遗漏的 p13，保留法院对 600 元请求的结论。':'两份切割边界一致，原文覆盖完整。'});
    for (const who of authors) act(who,'elements',{props,submit:true});
    act(reviewer,'approve-elements',{reason:'按指南 v1.2 核对统一边界内的要素和标签。'});
    return {act,save:(who,rels,submit=true)=>act(who,'annotations',{props,rels,submit})};
  }

  // As in the course acceptance example, the two cuts agree on 12 of 13
  // spans (Dice 24/25), and the second annotator omitted S(p11,p13).
  const labor=annotate(GUIDE_EXAMPLE,'余某、徐某劳务合同纠纷',[a,b],admin,true);
  labor.save(a,GUIDE_EXAMPLE.rels);
  labor.save(b,GUIDE_EXAMPLE.rels.slice(0,-1));
  labor.act(admin,'finalize',{sourceUserId:idOf(a),reason:'采纳甲的完整版本。原告举证不足，支持法院驳回另付 600 元的请求，保留 S(p11, p13)。'});

  const rental=sample('sample-03');
  const review=annotate(rental,'租赁期满后继续使用租赁物',[a,b],admin);
  review.save(a,rental.rels);
  review.save(b,[{id:'R1',type:'S',sources:['P2'],target:'P4'}]);

  const agency=sample('sample-02');
  const edit=annotate(agency,'陶德华居间合同纠纷',[admin,b],teacher);
  edit.save(b,agency.rels);
  edit.save(admin,agency.rels.slice(0,-1),false);

  const dismissal=sample('sample-05');
  const cut=create(dismissal,'王鹏劳动合同纠纷',[admin,b],teacher);
  cut(b,'cuts',{spans:dismissal.props,submit:true});
  cut(admin,'cuts',{spans:dismissal.props.slice(0,-1),submit:false});
}

// Import separate, explicitly marked records. Never approve an instructor's
// pending catalog drafts or publish the mock answers to the entire class.
function prepareLessons(api,admin,a,b,teacher) {
  function distribute(who,material,name,students) {
    const record={...material,title:title(name),instructions:'课堂演示作业。请划分要素、选择标签并建立论证关系。',approach:'用于展示系统流程，未经任课教师审定。'};
    const {candidates,created}=api('teaching/import',who,{records:[record]});
    if (!created) throw Error('演示样例存在同名同源记录，已取消本次载入。');
    const [{id,revision}]=candidates;
    const {standard}=api('teaching/candidates/'+id+'/publish',who,{revision,confirmed:true});
    api('teaching/assign',who,{standardIds:[standard.id],userIds:students.map(idOf)});
    const path='standards/'+standard.id;
    return (student,props,rels,submit)=>{
      const {attempt}=api(path+'/claim',student,{});
      api(path+'/attempt',student,{revision:attempt.revision,phase:'annotate',props,rels,submit});
    };
  }

  const printing={...classroomExample,type:'虚构教学示例',source:'课堂讲解 · 摄影展图册印制纠纷'};
  const feedback=distribute(teacher,printing,'图册交付与印制费',[admin]);
  const answer=printing.props.map(p=>p.id==='p6'?{...p,label:'SM'}:p);
  feedback(admin,answer,printing.rels.slice(0,-1),true);

  const sailing=sample('sample-10');
  const draft=distribute(teacher,sailing,'帆船竞赛中的碰撞责任',[admin]);
  draft(admin,sailing.props,sailing.rels.slice(0,-1),false);

  const purchase=sample('sample-09');
  const progress=distribute(admin,purchase,'购房协议与房屋交付',[a,b]);
  progress(a,purchase.props,purchase.rels,true);
  progress(b,purchase.props,purchase.rels.slice(0,-1),false);
}

function populate(api) {
  const admin=api('login',null,{username:'admin',password:'123456'});
  const suffix=randomBytes(4).toString('hex');
  const register=(key,name)=>api('register',null,{
    username:'demo-'+key+'-'+suffix,displayName:title(name),password:randomBytes(24).toString('base64url')
  });
  const a=register('a','标注员甲'),b=register('b','标注员乙'),teacher=register('teacher','授课教师');
  api('users/'+idOf(teacher),admin,{canCreate:true},'PATCH');
  prepareCases(api,admin,a,b,teacher);
  prepareLessons(api,admin,a,b,teacher);
  for (const actor of [admin,a,b,teacher]) api('logout',actor,{});
}

try {
  console.log(installDemoData(populate)
    ? '已载入 4 件演示案件和 3 份定向作业。使用演示管理员登录后，在工作概览查看待办、裁定、作业反馈与定稿。'
    : '课程演示数据已载入，保留现有进度。');
} catch(error) {
  console.error(error.message);
  process.exitCode=1;
}
