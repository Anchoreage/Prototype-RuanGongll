// Keep serialization independent of the page and the browser download action.
export function jsonBlob(value) {
  return new Blob([JSON.stringify(value,null,2)],{type:'application/json;charset=utf-8'});
}

export function downloadJSON(value,name) {
  downloadBlob(jsonBlob(value),name);
}

export function downloadBlob(blob,name) {
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  try {
    link.href=url;
    link.download=name;
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
}
