import {fail,string} from './cases.js';
import {copyChanges} from '../src/textEdits.js';
export {compareWorkingCopy} from '../src/answerComparison.js';

export function workingCopy(original,attempt,input) {
  const before=attempt.text ?? original;
  const text=input.text===undefined ? before : input.text;
  string(text,'作业临时文本',1_000_000);
  if (text.includes('\r') && text!==original) fail(400,'请将临时文本的换行统一为 LF');
  const copy=copyChanges(original,attempt,input);
  if(!copy)fail(400,'临时文本修改与已保存的草稿不一致，请重新核对。');
  return copy;
}
