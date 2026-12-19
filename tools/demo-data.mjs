import {installDemoData} from '../server/api.js';
import {populate} from '../server/demoData.js';

try {
  console.log(installDemoData(populate)
    ? '已载入 4 件演示案件和 3 份定向作业。使用演示管理员登录后，在工作概览查看待办、裁定、作业反馈与定稿。'
    : '课程演示数据已载入，保留现有进度。');
} catch(error) {
  console.error(error.message);
  process.exitCode=1;
}
