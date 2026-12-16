import {installDemoAccount} from '../server/api.js';

try {
  const created=installDemoAccount();
  console.log(created?'已在当前案件库创建演示管理员 admin。':'演示管理员 admin 已存在，未更改账号。');
} catch (error) {
  console.error(error.message);
  process.exitCode=1;
}
