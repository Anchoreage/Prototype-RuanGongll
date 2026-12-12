export const STAGES = {cut:'独立切割', unify:'边界裁定', elements:'要素标注', elementReview:'要素复核', annotate:'关系标注', review:'标注裁定', final:'已定稿'};

export async function caseRequest(path, token, method='GET', data, signal) {
  const headers = {Accept:'application/json'};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch('/api' + path, {method, headers, body:data === undefined ? undefined : JSON.stringify(data),signal,cache:'no-store'});
  const value = await response.json().catch(() => {throw Error('案件服务未返回数据。请从项目的本地服务地址打开工作台。');});
  if (!response.ok) {
    const error = new Error(value.message || value.error?.message || value.error || '请求失败，请重试。');
    error.status = response.status;
    throw error;
  }
  return value;
}

