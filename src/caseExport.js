import {guideText,labelPath} from './guideSchema.js';
import { strToU8, zipSync } from 'fflate';
import { expressionFormatter, numbering } from './annotationRules.js';
import { buildGraphFigures } from './caseGraph.js';
import { anonymousRecord, finalParticipants } from './caseReference.js';
import {caseResult,purposeNames,outcomeNames,resultLabel} from './casePurpose.js';
import { deriveArgumentRoles, roleEvidence } from './argumentRoles.js';
import { downloadBlob, jsonBlob } from './downloadJSON.js';

const xml = value => String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').replace(/[&<>"']/g,
  ch => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;'}[ch]));
const mainNS='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const office='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pkg='http://schemas.openxmlformats.org/package/2006/relationships';
const workbookType='application/vnd.openxmlformats-officedocument.spreadsheetml.';
const toJson = value => strToU8(JSON.stringify(value,null,2));

export function finalRecord(snapshot) {
  if (snapshot.stage !== 'final' || !snapshot.final) throw Error('仅已定稿的案件可以导出。');
  const sourceMembers=new Set(finalParticipants(snapshot));
  // Local references have already been resolved by the server. Aliases in
  // another case must never be added to this case's exclusion list.
  if (snapshot.reference && !snapshot.reference.anonymous) {
    for (const id of finalParticipants(snapshot.reference)) sourceMembers.add(id);
  }
  const record={schema:'legal-argument.final/v1',offsetEncoding:'UTF-16',interval:'[start,end)',
    ...(snapshot.itemized?{itemized:true}:{}),
    ...(snapshot.creatorId ? {creatorId:snapshot.creatorId} : {}),sourceMembers:[...sourceMembers],
    ...(Array.isArray(snapshot.participantDirectory)?{participants:snapshot.participantDirectory}:{}),
    ...(snapshot.reviewerIds?{reviewerIds:snapshot.reviewerIds}:{}),
    ...(snapshot.formerMemberIds?{formerMemberIds:snapshot.formerMemberIds}:{}),
    ...(snapshot.memberHistory?{memberHistory:snapshot.memberHistory}:{}),
    ...(snapshot.sourceVersion?{sourceVersion:snapshot.sourceVersion}:{}),
    ...(snapshot.sourceOrigin?{sourceOrigin:snapshot.sourceOrigin}:{}),
    caseId:snapshot.id,title:snapshot.title,text:snapshot.text,type:snapshot.type,metadata:snapshot.metadata,...caseResult(snapshot),
    argumentRoles:deriveArgumentRoles(snapshot.final,snapshot.guide),
    guide:snapshot.guide,unified:snapshot.unified,boundaryDecision:snapshot.boundaryDecision,
    ...(snapshot.elementDecision ? {elementDecision:snapshot.elementDecision} : {}),final:snapshot.final};
  return record.participants ? record : anonymousRecord(record);
}

function columnName(i) {
  let name='';
  for (let n=i+1;n>0;n=Math.floor((n-1)/26)) name=String.fromCharCode(65+(n-1)%26)+name;
  return name;
}

function worksheet(rows) {
  const data=rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>{
    const ref=columnName(j)+(i+1);
    if (typeof v==='number') return `<c r="${ref}"><v>${v}</v></c>`;
    return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  }).join('')+'</row>').join('');
  return strToU8(`<worksheet xmlns="${mainNS}"><sheetData>${data}</sheetData></worksheet>`);
}

export function makeWorkbook(record) {
  const {props,rels}=record.final, nums=numbering(props,rels);
  const format=expressionFormatter(props,rels,{stored:true,guide:record.guide});
  const elements=[...props].sort((a,b)=>a.start-b.start);
  const roles=new Map(deriveArgumentRoles(record.final,record.guide).map(r=>[r.id,r]));
  // A sparse incidence matrix also represents relations whose endpoints are relations.
  const sheets={
    '案件与裁定':[['字段','内容'],['案件',record.title],['案件编号',record.caseId],['指南',record.guide.version],
      ['任务用途',purposeNames[record.purpose]],['成果类型',outcomeNames[record.outcome]],['独立提交人数',record.submissionCount],
      ['裁定方式',record.itemized?'逐项裁定':record.final.choice==='accept'?'采用提交版本':'自由重标'],
      ['裁定人',record.final.reviewerName],['裁定时间',record.final.at],['裁定理由',record.final.reason],
      ...(record.elementDecision?[['要素复核人',record.elementDecision.reviewerName],['要素复核时间',record.elementDecision.at],
        ['要素复核轮次',record.elementDecision.round],['要素复核意见',record.elementDecision.reason]]:[]),
      ['专家复核意见',record.final.expertOpinion],...Object.entries(record.metadata||{})],
    '要素':[['编号','稳定 ID','起点 UTF-16','终点（不含）','一级标签','二级标签','三级标签','原文','自动推导角色','推导依据'],
      ...elements.map(p=>{
        const row=roles.get(p.id);
        return [nums[p.id],p.id,p.start,p.end,...labelPath(record.guide,p.label),record.text.slice(p.start,p.end),
          row?.role || '',row ? roleEvidence(row,nums) : ''];
      })],
    '关系':[['编号','稳定 ID','类型','成员或起点','终点','公式'],...rels.map(r=>[nums[r.id],r.id,r.type,r.sources.map(id=>nums[id]).join('、'),nums[r.target]||'',format(r.id)])],
    '关系矩阵':[['关系','端点','位置'],...rels.flatMap(r=>[...r.sources.map(id=>[nums[r.id],nums[id],r.target?'起点':'成员']),...(r.target?[[nums[r.id],nums[r.target],'终点']]:[])])]
  };
  const entries=Object.entries(sheets);
  const file={
    '[Content_Types].xml':strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="'+workbookType+'sheet.main+xml"/>'+entries.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="${workbookType}worksheet+xml"/>`).join('')+'</Types>'),
    '_rels/.rels':strToU8(`<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml':strToU8(`<workbook xmlns="${mainNS}" xmlns:r="${office}"><sheets>`+entries.map(([name],i)=>`<sheet name="${xml(name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')+'</sheets></workbook>'),
    'xl/_rels/workbook.xml.rels':strToU8(`<Relationships xmlns="${pkg}">`+entries.map((_,i)=>`<Relationship Id="rId${i+1}" Type="${office}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')+'</Relationships>')
  };
  entries.forEach(([,rows],i)=>{file[`xl/worksheets/sheet${i+1}.xml`]=worksheet(rows);});
  return zipSync(file);
}

async function addFigures(files,figures,progress) {
  for (const [index,figure] of figures.entries()) {
    const base='图示/论证-'+(index+1);
    files[base+'.svg']=strToU8(figure.svg);
    const url=URL.createObjectURL(new Blob([figure.svg],{type:'image/svg+xml'}));
    try {
      const img=new Image();
      img.src=url;
      await img.decode();
      const canvas=document.createElement('canvas');
      const scale=Math.min(2,4096/Math.max(figure.width,figure.height));
      canvas.width=Math.max(1, Math.round(figure.width*scale));
      canvas.height=Math.max(1, Math.round(figure.height*scale));
      canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
      for (const [ext,mime] of [['png','image/png'],['jpg','image/jpeg']]) {
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,mime,0.93));
        if (!blob) throw Error('生成图示失败，请重试。');
        files[base+'.'+ext]=new Uint8Array(await blob.arrayBuffer());
      }
    } finally { URL.revokeObjectURL(url); }
    progress(index+3,'已完成论证图 '+(index+1)+' / '+figures.length);
  }
}

export function exportFilename(name,title,format) {
  const clean=value=>String(value??'').trim().replace(/[\\/:*?"<>|\x00-\x1F]/g,'_')
    .replace(/\.(zip|json|xlsx|txt)$/i,'').replace(/^[.\s]+|[.\s]+$/g,'');
  const base=clean(name)||clean(title)||'案件定稿';
  return Array.from(base).slice(0,100).join('')+'.'+format.toLowerCase();
}

export function downloadCaseFile(snapshot,name,format) {
  const record=finalRecord(snapshot);
  const filename=exportFilename(name,snapshot.title,format);
  let file;
  switch (format) {
    case 'JSON': file=jsonBlob(record);break;
    case 'XLSX': file=new Blob([makeWorkbook(record)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});break;
    case 'TXT': file=new Blob([resultLabel(record)+'\n',guideText(record.guide)],{type:'text/plain;charset=utf-8'});break;
    default: throw Error('不支持该文件格式。');
  }
  downloadBlob(file,filename);
  return filename;
}

export async function downloadCaseBundle(snapshot,name,onProgress=()=>{}) {
  const record=finalRecord(snapshot);
  const figures=buildGraphFigures(record.final.props,record.final.rels,record.guide);
  const progress=(done,label)=>onProgress({done,total:figures.length+3,label});
  progress(0,'生成案件表格和 JSON');
  const files={'result.json':toJson(record),'案件标注.xlsx':makeWorkbook(record),'指南/规则快照.json':toJson(record.guide)};
  progress(1,'写入标注指南');
  files['指南/本案标注指南.txt']=strToU8(resultLabel(record)+'\n'+guideText(record.guide));
  if (record.guide.version==='v1.2') {
    const response=await fetch('/guides/法律论证结构标注与图示指南-v1.2.docx');
    if (!response.ok) throw Error('无法读取随包指南，请检查本地服务后重试。');
    files['指南/法律论证结构标注与图示指南-v1.2.docx']=new Uint8Array(await response.arrayBuffer());
  }
  progress(2,'准备论证图');
  await addFigures(files,figures,progress);
  progress(2+figures.length,'压缩成果包');
  const file=new Blob([zipSync(files)],{type:'application/zip'});
  progress(3+figures.length,'成果包已生成');
  const filename=exportFilename(name,snapshot.title,'ZIP');
  downloadBlob(file,filename);
  return filename;
}
