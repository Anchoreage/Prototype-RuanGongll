import {replacement} from './textEdits.js';

// Textarea offsets count CRLF as one character. Imported references may
// keep their original CRLF, so map the selection back to that exact text.
export function sourceRange(text,start,end){
  for(let i=text.indexOf('\r\n');i!==-1 && i<end;i=text.indexOf('\r\n',i+2)){
    if(i<start)start++;
    end++;
  }
  return {start,end};
}

// Inverse mapping for locating a saved span in a textarea.
export function fieldOffset(text,offset){
  let position=offset;
  for(let i=text.indexOf('\r\n');i!==-1 && i<offset;i=text.indexOf('\r\n',i+2))position--;
  return position;
}

// Show the envelope of all changes. A pair of differing supplementary
// characters can have a common high or low surrogate.
export function sourceDifference(before,after){
  let {start,end}=replacement(before,after);
  if(/[\uDC00-\uDFFF]/.test(before[start]))start--;
  if(/[\uDC00-\uDFFF]/.test(before[end]))end++;
  return {start,removed:before.slice(start,end),added:after.slice(start,end+after.length-before.length)};
}
