import {readdirSync} from 'node:fs';

const names=readdirSync(new URL('.',import.meta.url)).filter(name=>
  name.endsWith('.mjs') && !['run.mjs','session.mjs'].includes(name)).sort();
const failures=[];
for (const name of names) {
  console.log('\n'+name);
  try {await import('./'+name);}
  catch (e) {failures.push(name);console.error(e);}
}
console.log('\n'+(names.length-failures.length)+'/'+names.length+' 组浏览器场景通过');
if (failures.length) {
  console.error('未通过的脚本',failures.join('、'));
  process.exitCode=1;
}
