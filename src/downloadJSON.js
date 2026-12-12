// Keep serialization independent of the page and the browser download action.
export function jsonBlob(value) {
  return new Blob([JSON.stringify(value,null,2)],{type:'application/json;charset=utf-8'});
}

export function downloadJSON(value,name) {
  const url=URL.createObjectURL(jsonBlob(value));
  try {
    const link=document.createElement('a');
    link.href=url;
    link.download=name;
    link.click();
  } finally {
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
}
