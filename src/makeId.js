let sequence=0;

// Client-side node IDs and batch keys only. Authentication stays on the server.
export function makeId() {
  const crypto=globalThis.crypto;
  if(typeof crypto?.randomUUID==='function')return crypto.randomUUID();
  // HTTP classroom networks still have getRandomValues in modern browsers.
  if(typeof crypto?.getRandomValues==='function'){
    const bytes=crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  }
  // Legacy webviews without Web Crypto can generate several IDs in one tick.
  return 'local-'+Date.now().toString(36)+'-'+(++sequence).toString(36)+'-'+Math.random().toString(36).slice(2);
}
