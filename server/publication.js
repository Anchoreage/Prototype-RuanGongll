import {fail} from './cases.js';

// A release owns its visibility. Provenance only controls attribution and exclusions.
export function releaseAccess(value='assigned'){
  if(value!=='assigned' && value!=='open')fail(400,'请选择有效的领取范围');
  return value;
}

export function releaseInfo({id,title,version,publishedAt,teacherName,access,candidateId}){
  return {id,title,version,publishedAt,teacherName,access,origin:candidateId?'candidate':'case'};
}

// A later direct assignment replaces the student's self-claim in the breakdown.
export function selfClaims(db,teacherId){
  const rows=db.prepare(`SELECT a.standard_id AS id,COUNT(*) AS total
    FROM teaching_attempts a JOIN teaching_standards s ON s.id=a.standard_id
    LEFT JOIN teaching_assignments x ON x.standard_id=a.standard_id AND x.user_id=a.user_id
    WHERE x.user_id IS NULL AND json_extract(s.data,'$.teacherId')=? GROUP BY a.standard_id`).all(teacherId);
  return new Map(rows.map(row=>[row.id,row.total]));
}
