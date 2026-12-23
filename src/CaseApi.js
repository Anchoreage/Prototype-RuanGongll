export {STAGES} from './caseQueue.js';

export async function caseRequest(path, token, method='GET', data, signal) {
  const headers = {Accept:'application/json'};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  const body = data === undefined ? undefined : JSON.stringify(data);
  let response, value;
  try {
    response = await fetch('/api' + path, {method, headers, body, signal, cache:'no-store'});
    value = await response.json();
  } catch (cause) {
    if (cause?.name === 'AbortError' || signal?.aborted) throw cause;
    if (!response) throw new Error('无法连接案件服务，请检查网络和本地服务后重试。', {cause});
    // Even an empty error response must reach the login and draft conflict handlers.
    if (response.ok && !(cause instanceof SyntaxError)) {
      throw new Error('接收案件数据时连接中断，请检查网络后重试。', {cause});
    }
  }
  if (!response.ok) {
    const message = [value?.message, value?.error?.message, value?.error]
      .find(text => typeof text === 'string' && text.trim());
    const error = new Error(message || `案件服务请求失败（HTTP ${response.status}），请重试。`);
    error.status = response.status;
    throw error;
  }
  if (!value || typeof value !== 'object') throw new Error('案件服务未返回有效数据。请从项目的本地服务地址打开工作台。');
  // A running Node service can serve a new dist/ while still using the old
  // account API. Check both sources of the initial identity, never a saved edit.
  if((path==='/login' || (path==='/me' && method==='GET')) && typeof value.user?.isTeacher!=='boolean'){
    throw new Error('页面与案件服务版本不一致，无法读取教学身份。请重启案件服务后重试。');
  }
  return value;
}

