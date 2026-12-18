import { unzipSync } from 'fflate';
import { makeId } from './makeId.js';
import { validateCaseReference, validCaseMetadata } from './caseReference.js';

const decoder = new TextDecoder('utf-8', { fatal: true });
const maxEntry = 8 * 1024 * 1024;

function entry(bytes, name) {
  let archive;
  try {
    archive=unzipSync(bytes,{filter:item=>item.name===name && item.originalSize<=maxEntry});
  } catch {
    throw Error('压缩文件损坏或格式不受支持，请检查文件后重试。');
  }
  if (!archive[name]) throw Error('文件内缺少可读取的 ' + name + '，或该条目超过 8 MB。');
  return archive[name];
}

// Walk the XML once. An embedded text box can contain its own paragraphs,
// and Word often serializes an equivalent fallback next to the main drawing.
function docxText(bytes){
  let xml;
  try {
    xml=new DOMParser().parseFromString(decoder.decode(bytes),'application/xml');
  } catch {
    throw Error('Word 正文编码或格式错误。');
  }
  if(xml.querySelector('parsererror'))throw Error('Word 正文格式错误。');
  const word=xml.documentElement.namespaceURI;
  const lines=[];
  let line='';
  function visit(node){
    if(node.localName==='AlternateContent'){
      const children=Array.from(node.children);
      const branch=children.find(n=>n.localName==='Choice' && n.getElementsByTagNameNS(word,'t').length)
        || children.find(n=>n.localName==='Fallback');
      if(branch)visit(branch);
      return;
    }
    const tag=node.namespaceURI===word?node.localName:'';
    if(tag==='t'){line+=node.textContent;return;}
    if(tag==='br'||tag==='cr'){line+='\n';return;}
    if(tag==='tab'){line+='\t';return;}
    if(tag==='p' && line){lines.push(line);line='';}
    const start=lines.length;
    for(const child of node.children)visit(child);
    if(tag==='p' && (line||lines.length===start)){lines.push(line);line='';}
  }
  visit(xml.documentElement);
  return lines.join('\n');
}

export async function readDocumentText(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (ext === 'txt') {
    try {return decoder.decode(bytes);}
    catch {
      try {return new TextDecoder('gb18030',{fatal:true}).decode(bytes);}
      catch {throw Error('无法识别文本编码，请将 TXT 另存为 UTF-8 后重试。');}
    }
  }
  if (ext === 'docx') return docxText(entry(bytes,'word/document.xml'));
  if (ext === 'pdf') {
    const pdfjs = await import('pdfjs-dist/build/pdf.mjs');
    const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    const task = pdfjs.getDocument({ data: bytes });
    try {
      const pdf = await task.promise;
      const pages = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        pages.push(content.items.filter(item => 'str' in item).map(item => item.str + (item.hasEOL ? '\n' : '')).join(''));
      }
      return pages.join('\n');
    } finally { await task.destroy(); }
  }
  throw Error('请选择 UTF-8 或 GB18030 编码的 TXT、DOCX 或文字版 PDF。');
}

export const metadataFields = {
  '普通裁判文书':['案号','裁判法院','法院层级','审级','裁判日期','案件性质','案由','裁判结果类型'],
  '指导性案例':['发布时间','案件类型','相关法条','裁判要点'],
  '参考案例':['入库编号','案件类型','相关法条','裁判要旨']
};

const knownFields = new Set(Object.values(metadataFields).flat());
export const fieldsFor = type => Object.hasOwn(metadataFields,type) ? metadataFields[type] : [];

// Match headings, not references to those words inside a sentence. A structured
// case can quote a lower court's “本院认为” before the actual reasons section.
function sectionsOf(raw) {
  const headings = /^(?:[ \t　]*(?:[一二三四五六七八九十0-9]+[、.．])[ \t　]*)?[ \t　]*[【〔\[]?(裁判理由|裁判说理|案由|裁判结果类型|裁判结果|裁判要旨|裁判要点|关联索引|相关法条|基本案情|关键词|入库编号|发布时间)[ \t　]*(?:[】〕\]][ \t　]*[：:]?|[：:]|(?=$))/gm;
  const matches = [...raw.matchAll(headings)];
  return matches.map((match,i) => ({
    name:match[1],index:match.index,start:match.index + match[0].length,end:matches[i+1]?.index ?? raw.length
  }));
}

function ordinaryEnd(tail) {
  const decision = /(?:判决|裁定|决定)如下[ \t　]*(?:[：:]|$)/m.exec(tail);
  if (!decision) return tail.length;
  // Per §2.2.1 exclude the sentence containing 判决如下, including any
  // statutory citations wrapped onto the next line. 综上 alone is not a stop.
  const before = tail.slice(0,decision.index);
  const sentenceStart = Math.max(before.lastIndexOf('。'),before.lastIndexOf('！'),before.lastIndexOf('？'))+1;
  const sentence = before.slice(sentenceStart);
  const legalBasis = /(?:^|\n)[ \t　]*(?:综上(?:所述|所言|来看)?[，,:： ]*)?(?:依照|依据|根据)/.exec(sentence);
  if (legalBasis) return sentenceStart + legalBasis.index;
  return sentenceStart || before.lastIndexOf('\n')+1 || decision.index;
}

function locateReasoning(raw,sections) {
  const heading = sections.find(s=>s.name==='裁判理由'||s.name==='裁判说理');
  if (heading) {
    const text=raw.slice(heading.start,heading.end).trim();
    if (text) return {text, marker:heading.name};
  }
  const marker = /^[ \t　]*本院认为[ \t　]*(?:[，,:：]|$)/m.exec(raw) || /本院认为[ \t　]*(?:[，,:：]|$)/m.exec(raw);
  if (marker) {
    const start = marker.index + marker[0].length;
    const tail = raw.slice(start, sections.find(s=>s.index>start)?.index);
    const text = tail.slice(0,ordinaryEnd(tail)).trim();
    if (text) return {text,marker:'本院认为'};
  }
  return {text:raw.trim(),marker:''};
}

export function extractReasoning(text) {
  const raw = text.replace(/\r\n?/g,'\n');
  return locateReasoning(raw,sectionsOf(raw)).text;
}

function metadataFrom(raw,sections,type) {
  const field = name => {
    const section=sections.find(s=>s.name===name);
    return section ? raw.slice(section.start,section.end).trim() : '';
  };
  const metadata={};
  const record = (key,value) => { if (value && value.length<=8000) metadata[key]=value; };
  const header=raw.slice(0,1000);
  if(type==='普通裁判文书') {
    record('案号',header.match(/[（(]\d{4}[）)][^\s，。；]{1,40}号/)?.[0]);
    const court=header.match(/^[ \t　]*([^\s，。：]{2,50}人民法院)[ \t　]*$/m)?.[1];
    record('裁判法院',court);
    if(court) record('法院层级',(court.match(/最高|高级|中级|基层/)?.[0]||'基层')+'法院');
    record('审级',header.match(/一审|二审|再审/)?.[0]);
    record('案件性质',header.match(/(民事|刑事|行政|执行)(?:判决|裁定|决定)书/)?.[1]);
    const cause=raw.match(/(?:^|[\s，。；])案由[：: \t　]+([^\n；。]{1,100})/m)?.[1]
      || raw.match(/(?:本案系|本案为|案由为)([^，。；\n]{1,40}纠纷)/)?.[1];
    record('案由',cause?.trim()||field('案由').split('\n')[0]);
    const result=field('裁判结果')||raw.split(/(?:判决|裁定|决定)如下[ \t　]*[：:]/).at(1)||'';
    const outcome=raw.match(/(?:^|[\s，。；])裁判结果类型[：: \t　]+([^\n；。]{1,80})/m)?.[1]
      || field('裁判结果类型').split('\n')[0]
      || result.match(/维持原判|发回重审|驳回起诉|准许撤诉|驳回上诉|部分支持|全部支持|驳回(?:原告[^，。；\n]*?的)?(?:全部)?诉讼请求/)?.[0]
      || (result.includes('其他诉讼请求') && result.includes('驳回')?'部分支持':'');
    record('裁判结果类型',outcome.trim());
    record('裁判日期',raw.match(/^[ \t　]*([0-9〇零一二三四五六七八九]{4}年[0-9一二三四五六七八九十]{1,3}月[0-9一二三四五六七八九十]{1,3}日)[ \t　]*$/m)?.[1]);
  } else {
    record('案件类型',header.match(/关键词[\s：:】]*(民事|刑事|行政|执行)/)?.[1]);
    if (type==='指导性案例') {
      record('发布时间',field('发布时间') || header.match(/(\d{4}年\d{1,2}月\d{1,2}日)\s*发布/)?.[1]);
      record('裁判要点',field('裁判要点'));
    } else {
      record('入库编号',field('入库编号') || header.match(/\d{4}-\d{1,2}-\d{1,2}-\d{1,4}-\d{1,4}/)?.[0]);
      record('裁判要旨',field('裁判要旨'));
    }
    record('相关法条',field('相关法条') || field('关联索引').split('\n').filter(s=>s.trim().startsWith('《')).join('\n'));
  }
  return metadata;
}

export function prepareDocument(input, title, source, defaultType='普通裁判文书') {
  const original = input.replace(/\r\n?/g,'\n');
  if (!original.trim()) throw Error('文件中没有可选取的文字。请粘贴已识别的正文。');
  const sections=sectionsOf(original);
  const type = sections.some(s=>['裁判要旨','入库编号'].includes(s.name)) ? '参考案例'
    : sections.some(s=>s.name==='裁判要点') ? '指导性案例' : defaultType;
  const {text,marker}=locateReasoning(original,sections);
  return {title,source,type,text,original,marker,initialText:text,metadata:metadataFrom(original,sections,type)};
}

export async function readCaseDocument(file, defaultType) {
  if (!file || file.size > 16 * 1024 * 1024) throw Error('请选择 16 MB 以内的案件文件。');
  const ext = file.name.split('.').pop().toLowerCase();
  if (ext === 'json' || ext === 'zip') {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const data=ext==='zip'?entry(bytes,'result.json'):bytes;
    let record;
    try {record=JSON.parse(decoder.decode(data));}
    catch {throw Error('定稿 JSON 无法解析，请检查文件格式与 UTF-8 编码。');}
    const problem=validateCaseReference(record);
    if (problem) throw Error(problem);
    // Never attach old offsets to text normalized differently by a textarea.
    const text=record.text.replace(/\r\n?/g,'\n');
    return {title:record.title,text,source:record.metadata.source || file.name,type:record.type,
      initialSource:record.metadata.source || file.name,metadata:record.metadata,reference:record,original:text,initialText:text,marker:'历史定稿'};
  }
  return prepareDocument(await readDocumentText(file),file.name.replace(/\.[^.]+$/, ''),file.name,defaultType);
}

// Only send the reviewed text. Full local documents may include unrelated
// personal information which is not part of the annotation task.
function cleanMetadata(doc) {
  const allowed=fieldsFor(doc.type);
  return Object.fromEntries(Object.entries(doc.metadata || {}).filter(([key]) =>
    !allowed.length || !knownFields.has(key) || allowed.includes(key)));
}

export function missingMetadata(doc) {
  return fieldsFor(doc.type).filter(k=>!doc.metadata?.[k]?.trim());
}

export function documentProblem(doc,{teaching=false}={}) {
  if (!doc.title?.trim() || doc.title.trim().length>500) return '案件名称应为 1 至 500 个字符。';
  if (!doc.type?.trim() || doc.type.length>80) return '请选择案例类型。';
  if (!doc.text?.trim() || doc.text.length>1_000_000) return '请核对裁判理由，长度应为 1 至 100 万个字符。';
  if (teaching && !doc.source?.trim()) return '请填写教学材料的文书来源。';
  if (!validCaseMetadata({...cleanMetadata(doc),source:doc.source||''})) return '每个案件信息字段及来源须为 8000 个字符以内的文本。';
  // Recognize both Arabic and Chinese court dates. Incomplete dates remain
  // optional. Check the calendar when all three numeric parts were entered.
  const dateName=doc.type==='指导性案例'?'发布时间':'裁判日期';
  const date=doc.metadata?.[dateName]?.trim();
  if (date && fieldsFor(doc.type).includes(dateName)) {
    const parts=/^(\d{4})[年./-](\d{1,2})[月./-](\d{1,2})日?$/.exec(date);
    if (parts) {
      const [,y,m,d]=parts.map(Number);
      if (!m || m>12 || !d || d>new Date(Date.UTC(y,m,0)).getUTCDate()) return dateName+'不是有效日期。';
    } else if (!/^[〇○零一二三四五六七八九0-9]{4}年[零一二三四五六七八九十0-9]{1,3}月[零一二三四五六七八九十0-9]{1,3}日$/.test(date)) {
      return '请按 2023-12-28 或二〇二三年十二月二十八日的格式填写'+dateName+'。';
    }
  }
  return '';
}

export function reviewedDocument(doc,{teaching=false}={}) {
  const problem=documentProblem(doc,{teaching});
  if (problem) throw Error(problem);
  const {type,text,reference}=doc;
  const title=doc.title.trim(),source=(doc.source||'').trim();
  const metadata=cleanMetadata(doc);
  if (teaching) {
    if (Object.hasOwn(metadata,'source')) metadata.source=source;
    const input={title,type,text,metadata,source};
    if (!reference) return input;
    if (reference.text===text && reference.title===title && reference.type===type &&
        source===doc.initialSource && JSON.stringify(reference.metadata)===JSON.stringify(metadata)) return reference;
    return {...input,sourceReference:reference};
  }
  const input={title,type,text,metadata:{...metadata,source}};
  return reference?.text===text ? {...input,reference} : input;
}

export async function readDocumentBatch(files,defaultType) {
  const result=[];
  for (const file of files) {
    try {
      const doc=await readCaseDocument(file,defaultType);
      result.push({...doc,key:makeId()});
    } catch (e) {throw Error(file.name+' · '+e.message);}
  }
  return result;
}

export function reviewedBatch(docs,options) {
  return docs.map((doc,i)=>{
    try {return reviewedDocument(doc,options);}
    catch (e) {throw Error('第 '+(i+1)+' 份文书 · '+e.message);}
  });
}
