import {createHash,randomBytes,randomUUID,scryptSync,timingSafeEqual} from 'node:crypto';
import {fail,optionalString,string} from './cases.js';

const day=24*60*60*1000;
const hashToken=token=>createHash('sha256').update(token).digest('hex');
const findUser=(db,id)=>db.prepare('SELECT * FROM users WHERE id=?').get(id);

// Run inside the same startup transaction as the other schema migrations.
export function initializeAccounts(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, display TEXT NOT NULL,
      salt TEXT NOT NULL, pwd TEXT NOT NULL, can_create INTEGER NOT NULL, admin INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS sessions_by_user ON sessions(user_id);`);
  const columns=new Set(db.prepare('PRAGMA table_info(users)').all().map(c=>c.name));
  const additions={
    organization:"TEXT NOT NULL DEFAULT ''",bio:"TEXT NOT NULL DEFAULT ''",
    disabled:'INTEGER NOT NULL DEFAULT 0',reset_until:'INTEGER',demo:'INTEGER NOT NULL DEFAULT 0',
    teacher:'INTEGER NOT NULL DEFAULT 0'
  };
  for (const [name,definition] of Object.entries(additions)) {
    if (!columns.has(name)) db.exec('ALTER TABLE users ADD COLUMN '+name+' '+definition);
  }
  // Old can_create bundled both grants. Copy it once, never on subsequent opens.
  if (!columns.has('teacher')) db.exec('UPDATE users SET teacher=can_create');
}

function directoryEntry(row) {
  return {id:row.id,username:row.username,displayName:row.display,
    canCreate:Boolean(row.can_create),isAdmin:Boolean(row.admin),disabled:Boolean(row.disabled)};
}
function adminEntry(row) {
  return {...directoryEntry(row),isTeacher:Boolean(row.teacher),demo:Boolean(row.demo),mustChangePassword:row.reset_until!=null};
}
function ownProfile(row) {
  return {...adminEntry(row),organization:row.organization,bio:row.bio};
}
export function accountStatus(db) {
  const initialized=Boolean(db.prepare('SELECT 1 FROM users LIMIT 1').get());
  const demo=db.prepare("SELECT 1 FROM users WHERE username='admin' AND demo=1 AND disabled=0").get();
  return demo?{initialized,demo:true}:{initialized};
}

function validatePassword(value) {
  if (typeof value!=='string' || value.length<8 || value.length>256) fail(400,'密码须为 8–256 个字符');
}
function encodePassword(password) {
  const salt=randomBytes(16).toString('hex');
  return {salt,pwd:scryptSync(password,salt,64).toString('hex')};
}
function matches(row,password) {
  if (typeof password!=='string' || password.length>256) return false;
  const candidate=scryptSync(password,row?.salt||'authentication-check',64);
  return Boolean(row && timingSafeEqual(candidate,Buffer.from(row.pwd,'hex')));
}
function insertUser(db,username,display,password,admin,demo=false) {
  const {salt,pwd}=encodePassword(password);
  const id=randomUUID();
  // The first real account administers the directory but starts as a student
  // and researcher like later registrations. Only the demo starts in all roles.
  db.prepare('INSERT INTO users(id,username,display,salt,pwd,can_create,teacher,admin,demo) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(id,username,display,salt,pwd,Number(demo),Number(demo),Number(admin),Number(demo));
  return findUser(db,id);
}

// Only the explicit local setup command calls this. Never replace an existing password.
export function provisionDemo(db) {
  const existing=db.prepare("SELECT demo FROM users WHERE username='admin'").get();
  if (existing) {
    if (!existing.demo) fail(409,'已有 admin 账号，已保留原密码和权限。');
    return false;
  }
  insertUser(db,'admin','演示管理员','123456',true,true);
  return true;
}
function issueSession(db,row) {
  const token=randomBytes(32).toString('base64url');
  const now=Date.now();
  db.prepare('DELETE FROM sessions WHERE expires<=?').run(now);
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hashToken(token),row.id,row.reset_until??now+7*day);
  return {token,user:ownProfile(row)};
}
// A failed login rolls back its SQLite transaction. Keep short, bounded counters
// outside it and scope them to the open workspace. Only failed checks count.
const failuresByWorkspace=new WeakMap();
function checkPassword(db,username,address,row,password) {
  if (!failuresByWorkspace.has(db)) failuresByWorkspace.set(db,new Map());
  const failures=failuresByWorkspace.get(db);
  const now=Date.now();
  const account='user:'+username;
  const client='address:'+address;
  const entries=[[account,8],[client,80]];
  for (const [key,limit] of entries) {
    const previous=failures.get(key);
    if (!previous) continue;
    if (previous.until<=now) failures.delete(key);
    else if (previous.count>=limit) fail(429,'登录失败次数过多，请稍后再试（最多 1 分钟）。');
  }
  if (matches(row,password)) {
    failures.delete(account);
    return;
  }
  for (const [key] of entries) {
    const previous=failures.get(key);
    if (previous) previous.count++;
    else {
      if (failures.size>=2048) failures.delete(failures.keys().next().value);
      failures.set(key,{count:1,until:now+60_000});
    }
  }
  fail(401,'账号或密码错误');
}
function normalizeUsername(value) {
  return string(value,'用户名',80).normalize('NFC').toLowerCase();
}
export function registerAccount(db,input) {
  const username=normalizeUsername(input.username);
  // Existing usernames retain their original login semantics.
  if (/[\s\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/u.test(input.username)) fail(400,'用户名不能包含空白、控制或不可见字符');
  if (username.length>80) fail(400,'用户名过长');
  validatePassword(input.password);
  const display=optionalString(input.displayName,'姓名',100)||username;
  if (db.prepare('SELECT 1 FROM users WHERE username=?').get(username)) fail(409,'用户名已被使用');
  const first=!accountStatus(db).initialized;
  return {user:adminEntry(insertUser(db,username,display,input.password,first))};
}
export function signIn(db,input,address='local') {
  const username=normalizeUsername(input.username);
  const {password}=input;
  const row=db.prepare('SELECT * FROM users WHERE username=?').get(username);
  checkPassword(db,username,address,row,password);
  if (row.disabled) fail(403,'账号已停用，请联系管理员。');
  if (row.reset_until!=null && row.reset_until<=Date.now()) fail(401,'临时密码已过期，请联系管理员重新设置。');
  return issueSession(db,row);
}
export function authenticate(db,header) {
  if (!header?.startsWith('Bearer ')) fail(401,'请先登录');
  const row=db.prepare(`SELECT u.* FROM users u JOIN sessions s ON s.user_id=u.id
    WHERE s.token=? AND s.expires>? AND u.disabled=0`).get(hashToken(header.slice(7)),Date.now());
  if (!row) fail(401,'登录凭证无效或已过期');
  return ownProfile(row);
}
export function signOut(db,header) {
  db.prepare('DELETE FROM sessions WHERE token=?').run(hashToken(header.slice(7)));
  return {ok:true};
}

function checkFields(input,fields) {
  const names=Object.keys(input);
  if (!names.length || names.some(key=>!fields.includes(key))) fail(400,'请检查提交的账号字段');
}
function optionalText(value,label,max) {
  if (typeof value!=='string' || value.length>max) fail(400,label+'须为不超过 '+max+' 个字符的文字');
  return value.trim();
}
export function updateProfile(db,user,input) {
  checkFields(input,['displayName','organization','bio']);
  const {displayName,organization,bio}={...user,...input};
  db.prepare('UPDATE users SET display=?,organization=?,bio=? WHERE id=?').run(
    string(displayName,'显示名称',100),optionalText(organization,'班级或单位',80),optionalText(bio,'个人简介',200),user.id);
  return {user:ownProfile(findUser(db,user.id))};
}

function revokeSessions(db,id) {
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
}
function replacePassword(db,id,password,resetUntil=null) {
  const {salt,pwd}=encodePassword(password);
  db.prepare('UPDATE users SET salt=?,pwd=?,reset_until=?,demo=0 WHERE id=?').run(salt,pwd,resetUntil,id);
  revokeSessions(db,id);
  return findUser(db,id);
}
export function changePassword(db,user,input) {
  const {currentPassword,newPassword}=input;
  if (!matches(findUser(db,user.id),currentPassword)) fail(400,user.mustChangePassword?'临时密码错误':'当前密码错误');
  validatePassword(newPassword);
  if (newPassword===currentPassword) fail(400,'新密码不能与当前密码相同');
  return issueSession(db,replacePassword(db,user.id,newPassword));
}
export function listUsers(db,user) {
  if (!user.isAdmin && !user.canCreate) fail(403,'仅管理员或研究负责人可查看人员目录');
  const where=user.isAdmin?'':'WHERE disabled=0';
  const rows=db.prepare(`SELECT id,username,display,can_create,teacher,admin,demo,disabled,reset_until
    FROM users ${where} ORDER BY display,username`).all();
  return {users:rows.map(user.isAdmin?adminEntry:directoryEntry)};
}

// Used by the workspace switcher and rechecked inside the grant transaction.
// Count outstanding assignments and public drafts once, excluding locked work.
export function pendingAssignments(db,id,asTeacher=false) {
  return db.prepare(`WITH pending(standard_id,user_id) AS (
      SELECT standard_id,user_id FROM teaching_assignments
      UNION SELECT standard_id,user_id FROM teaching_attempts
    )
    SELECT COUNT(*) AS total FROM pending p JOIN teaching_standards s ON s.id=p.standard_id
    LEFT JOIN teaching_attempts a ON a.standard_id=p.standard_id AND a.user_id=p.user_id
    WHERE ${asTeacher?"json_extract(s.data,'$.teacherId')":'p.user_id'}=?
      AND (a.data IS NULL OR json_extract(a.data,'$.status')!='submitted')
      AND NOT EXISTS (SELECT 1 FROM json_each(s.data,'$.sourceMembers') WHERE value=p.user_id)`).get(id).total;
}

export function manageUser(db,user,id,input,reset) {
  if (!user.isAdmin) fail(403,'需要管理员权限');
  const row=findUser(db,id);
  if (!row) fail(404,'用户不存在');
  if (row.demo) fail(409,'演示账号的身份和状态不可更改');
  if (row.admin && (reset || Object.hasOwn(input,'disabled'))) fail(409,'不能停用管理员或重置其密码');
  if (reset) {
    if (row.disabled) fail(409,'请先恢复账号');
    const temporaryPassword=randomBytes(12).toString('base64url');
    const updated=replacePassword(db,id,temporaryPassword,Date.now()+day);
    return {user:adminEntry(updated),temporaryPassword};
  }
  checkFields(input,['disabled','canCreate','isTeacher','isAdmin']);
  if (Object.keys(input).length!==1) fail(400,'请每次只修改一项权限或状态');
  if (row.disabled && !Object.hasOwn(input,'disabled')) fail(409,'请先恢复账号');
  if (typeof input.disabled==='boolean') {
    db.prepare('UPDATE users SET disabled=? WHERE id=?').run(Number(input.disabled),id);
    if (input.disabled) revokeSessions(db,id);
  } else if (typeof input.canCreate==='boolean') {
    if (row.can_create && !input.canCreate && db.prepare(`SELECT 1 FROM cases WHERE
        json_extract(data,'$.creatorId')=? AND json_extract(data,'$.stage')!='final'
        AND json_extract(data,'$.supersededBy') IS NULL LIMIT 1`).get(id))
      fail(409,'该负责人仍有未定稿案件，请完成案件后再撤销负责人身份。');
    db.prepare('UPDATE users SET can_create=? WHERE id=?').run(Number(input.canCreate),id);
  } else if (typeof input.isTeacher==='boolean') {
    if (Boolean(row.teacher)!==input.isTeacher && pendingAssignments(db,id,Boolean(row.teacher)))
      fail(409,input.isTeacher?'该学生有待领取或未提交的作业，请完成后再改为教师。':'该教师发布的作业尚有学生未完成，暂不能改为学生。');
    db.prepare('UPDATE users SET teacher=? WHERE id=?').run(Number(input.isTeacher),id);
  } else if (typeof input.isAdmin==='boolean') {
    if (id===user.id && !input.isAdmin) fail(409,'不能撤销自己的管理员身份');
    db.prepare('UPDATE users SET admin=? WHERE id=?').run(Number(input.isAdmin),id);
  } else fail(400,'请指定有效的权限或状态');
  return {user:adminEntry(findUser(db,id))};
}
