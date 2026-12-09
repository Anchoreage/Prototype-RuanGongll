import {realpathSync} from 'node:fs';
import {basename,dirname,isAbsolute,join,relative,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));

// Resolve existing ancestor symlinks even when SQLite's directory is still new.
function canonicalPath(directory) {
  const absolute=resolve(directory);
  try {return realpathSync.native(absolute);}
  catch (error) {
    if (error.code!=='ENOENT' || dirname(absolute)===absolute) throw error;
    return join(canonicalPath(dirname(absolute)),basename(absolute));
  }
}

export function assertPrivateDataDirectory(directory) {
  const actual=canonicalPath(directory);
  for (const name of ['dist','public']) {
    const child=relative(canonicalPath(join(root,name)),actual);
    if (child==='' || (!isAbsolute(child) && child!=='..' && !child.startsWith('..'+sep))) {
      throw Error('案件数据库需要保存在静态网站目录之外，请调整 CASE_DATA_DIR。');
    }
  }
}
