import React from 'react';
import Icon from './Icon';
import {identitiesFor,identityNames,menu,researchIdentity} from './identities';
import './workspaceNavigation.css';

export function IdentitySwitch({user,identity,onChange}){
  const pending=id=>{
    if(id===identity)return 0;
    if(id==='student')return user.pending?.student;
    // In demo mode lead and researcher share personal case assignments.
    if(researchIdentity(id) && !researchIdentity(identity) && (!user.demo || id==='researcher'))return user.pending?.research;
    return 0;
  };
  return <div className="space-picker">
    <Icon name="users" size={17}/>
    <select aria-label="切换身份" value={identity} onChange={e=>onChange(e.target.value)}>
      {identitiesFor(user).map(id=><option value={id} key={id}>{identityNames[id]}{pending(id)?' · '+pending(id)+' 待办':''}</option>)}
    </select>
  </div>;
}

export default function Navigation({active,identity,go,onLogin}){
  return <div className="rail-inner">
    <div className="rail-brand"><Icon name="scale" size={36}/><strong>论证研习</strong></div>
    <nav aria-label="主导航">
      {menu[identity].map(([group,...items])=><section key={group}>
        <h2>{group}</h2>
        {items.map(([key,icon,name])=><button key={key} type="button" title={name} aria-label={name}
          aria-current={active===key?'page':undefined} onClick={()=>go(key)}>
          <Icon name={icon} size={22}/><span>{name}</span>
        </button>)}
      </section>)}
    </nav>
    {identity==='guest' && <button type="button" className="rail-login" title="登录协作工作台" aria-label="登录协作工作台" onClick={onLogin}>
      <Icon name="user" size={19}/><span>登录协作工作台</span>
    </button>}
  </div>;
}
