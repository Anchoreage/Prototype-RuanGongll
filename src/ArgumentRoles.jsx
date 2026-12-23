import React,{useMemo} from 'react';
import {deriveArgumentRoles,roleEvidence} from './argumentRoles.js';
import {numbering} from './annotationRules.js';

export default function ArgumentRoles({version,guide}) {
  const rows=useMemo(()=>deriveArgumentRoles(version,guide),[version,guide]);
  if (!rows.length) return null;
  const numbers=numbering(version.props,version.rels);
  const counts=new Map();
  for (const row of rows) counts.set(row.role,(counts.get(row.role)||0)+1);
  return <details>
    <summary>命题角色<span>（自动推导） · {[...counts].map(([name,n])=>name+' '+n).join('，')}</span></summary>
    <p className="case-hint">有支持依据的命题若继续作为理由，记为子结论。其余受支持的命题记为结论。组合与匹配共同作为理由，同一组共享角色。仅受反对的命题单列。角色只描述论证结构。</p>
    {counts.has('环路待核') && <p className="case-warning">部分命题通过支持或反对关系连成环路，请核对方向和同一关系。</p>}
    <div className="teaching-table">
      <table aria-label="命题角色推导依据"><thead><tr>
        <th scope="col">命题</th><th scope="col">角色</th><th scope="col">依据</th>
      </tr></thead><tbody>
        {rows.map(row=><tr key={row.id}><th scope="row">{row.number}</th>
          <td>{row.role}</td><td>{roleEvidence(row,numbers)}</td></tr>)}
      </tbody></table>
    </div>
  </details>;
}
