export const progressNames={assigned:'待领取',draft:'作答中',submitted:'已提交',blocked:'仅查看'};

export function taskStatus(standard) {
  return standard.attemptStatus || (standard.canClaim ? 'assigned' : 'blocked');
}

// Use the same audience rules for lists and bookmarked assignment details.
// A teacher can only revisit work assigned or started before their role changed.
export function taskAudience(standard,identity,user) {
  if(identity==='student' && (!user.isTeacher || user.demo))return standard.managedByMe ? null : 'personal';
  if(identity!=='teacher' || !user.isTeacher)return null;
  if(standard.managedByMe)return 'managed';
  return !user.demo && (standard.attemptStatus || standard.assigned) ? 'history' : null;
}

// Public exercises only become personal work after the student claims them.
export function teachingTodos(standards) {
  return standards.filter(s=>s.attemptStatus==='draft'||(s.assigned && taskStatus(s)==='assigned'))
    .sort((a,b)=>Number(b.attemptStatus==='draft')-Number(a.attemptStatus==='draft'));
}

export function studentGroup(task) {
  if(task.attemptStatus)return task.attemptStatus;
  if(!task.canClaim)return 'blocked';
  return task.assigned?'assigned':'open';
}

export function filterStudentTasks(tasks,filter){
  if(!filter)return tasks;
  if(filter==='pending')return teachingTodos(tasks);
  return tasks.filter(s=>studentGroup(s)===filter);
}

export function progressRows(data) {
  const standards=new Map(data.standards.map(s=>[s.id,s]));
  const students=new Map(data.students.map(s=>[s.id,s]));
  for (const s of data.inactiveStudents||[]) students.set(s.id,{disabled:true,...s});
  return data.assignments.map(a=>({
    ...a,student:students.get(a.userId),standard:standards.get(a.standardId),
    latest:a.submittedAt || a.updatedAt || a.assignedAt
  }));
}

// A unit is one version assigned to one student. The accounts offered in the
// assignment picker may include people who have never received a task.
export function progressTotals(rows) {
  const counts={assigned:0,draft:0,submitted:0};
  const students=new Set(),standards=new Set();
  for (const row of rows) {
    counts[row.status]++;
    students.add(row.userId);
    standards.add(row.standardId);
  }
  return {...counts,total:rows.length,students:students.size,standards:standards.size,
    completion:rows.length ? counts.submitted/rows.length : null};
}

export function progressGroups(rows,field) {
  const map=new Map();
  for(const row of rows) {
    const id=row[field];
    if(!map.has(id))map.set(id,[]);
    map.get(id).push(row);
  }
  return [...map].map(([id,items])=>({id,items,totals:progressTotals(items)}));
}

export function containsTerm(term,...values) {
  const needle=term.trim().toLowerCase();
  return !needle || values.some(value=>value?.toLowerCase().includes(needle));
}

export function pageOf(rows,current,size=10) {
  const pages=Math.max(1,Math.ceil(rows.length/size));
  const page=Math.max(1,Math.min(pages,current));
  return {page,pages,total:rows.length,items:rows.slice((page-1)*size,page*size)};
}

// Feedback uses display numbers on each side. Never locate a teacher's
// endpoint in the student's text by treating those numbers as shared IDs.
export function feedbackLocations(node,relation,elements,side) {
  if (!node) return [];
  if (!relation) return [node];
  const numbers=new Set(node.expression?.match(/\bp\d+\b/g));
  const byNumber=new Map(elements.filter(r=>r[side]).map(r=>[r[side].number,r[side]]));
  return [...numbers].map(n=>byNumber.get(n)).filter(Boolean);
}

// A temporary copy may put identical characters at different offsets.
// Compare only on the original timeline and show the submitted text verbatim.
export function boundaryDifferences({expected,actual},sameSource=true){
  const pieces=[];
  if(!expected || !actual)return pieces;
  const mapped=actual.originalRange===undefined && sameSource ? actual : actual.originalRange;
  if(!mapped || mapped.end-mapped.start!==actual.text?.length ||
    expected.end-expected.start!==expected.text?.length)return pieces;
  const start=Math.max(expected.start,mapped.start);
  const end=Math.min(expected.end,mapped.end);
  if(!(start<end))return pieces;
  for(const [side,range,text] of [['expected',expected,expected.text],['actual',mapped,actual.text]]){
    if(start>range.start)pieces.push({side,edge:'开头',text:text.slice(0,start-range.start)});
    if(end<range.end)pieces.push({side,edge:'末尾',text:text.slice(end-range.start)});
  }
  return pieces;
}
