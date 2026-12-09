import { unzipSync } from 'fflate';

const decoder = new TextDecoder('utf-8', { fatal: true });
const maxEntry = 8 * 1024 * 1024;

function entry(bytes, name) {
  const archive = unzipSync(bytes, { filter: item => item.name === name && item.originalSize <= maxEntry });
  if (!archive[name]) throw Error('文件内缺少可读取的 ' + name + '，或该条目超过 8 MB。');
  return archive[name];
}

export async function readDocumentText(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (ext === 'txt') return decoder.decode(bytes);
  if (ext === 'docx') {
    const xml = new DOMParser().parseFromString(decoder.decode(entry(bytes, 'word/document.xml')), 'application/xml');
    if (xml.querySelector('parsererror')) throw Error('Word 正文格式错误。');
    return Array.from(xml.getElementsByTagNameNS('*', 'p'), paragraph =>
      Array.from(paragraph.getElementsByTagNameNS('*', 't'), run => run.textContent).join('')
    ).join('\n');
  }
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
  throw Error('请选择 UTF-8 TXT、DOCX 或文字版 PDF。');
}

export function extractReasoning(text) {
  const clean = text.replace(/\r\n?/g, '\n').trim();
  const marker = /(?:本院认为[，,:：]|(?:^|\n)\s*(?:裁判理由|裁判说理)[ \t]*[：:]?\s*)/.exec(clean);
  if (!marker) return clean;
  const tail = clean.slice(marker.index + marker[0].length);
  const stop = /(?:\n\s*(?:综上所述|综上|裁判结果|裁判要旨|关联索引|相关法条|判决如下)|(?:依照|根据)[^。\n]{0,300}判决如下[：:])/.exec(tail);
  return (stop ? tail.slice(0, stop.index) : tail).trim() || clean;
}

export async function readCaseDocument(file) {
  if (!file || file.size > 16 * 1024 * 1024) throw Error('请选择 16 MB 以内的案件文件。');
  const ext = file.name.split('.').pop().toLowerCase();
  if (ext === 'json' || ext === 'zip') {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const record = JSON.parse(decoder.decode(ext === 'zip' ? entry(bytes, 'result.json') : bytes));
    if (record.schema !== 'legal-argument.final/v1' || typeof record.text !== 'string' || !record.text.trim() || !Array.isArray(record.final?.props) || !Array.isArray(record.final?.rels)) {
      throw Error('请选择由案件工作区导出的定稿 JSON 或 ZIP。');
    }
    return {title: record.title, text: record.text, source: file.name, type: record.type, metadata: record.metadata, reference: record};
  }
  const text = extractReasoning(await readDocumentText(file));
  if (!text) throw Error('文件中没有可选取的文字。请粘贴已识别的正文。');
  return {title: file.name.replace(/\.[^.]+$/, ''), text, source: file.name};
}
