import React from 'react';
import Icon from './Icon';
import {identitiesFor,identityNames,menu,researchIdentity} from './identities';
import useChoiceMenu from './useChoiceMenu';
import './workspaceNavigation.css';

const identityIcons={student:'book',teacher:'teach',researcher:'pen',lead:'analysis',admin:'users'};

export function IdentitySwitch({user,identity,onChange}){
  const {open,wrap,trigger,menu,onKeyDown,toggle,close}=useChoiceMenu();
  const label=React.useId();
  const pending=id=>{
    if(id===identity)return 0;
    if(id==='student')return user.pending?.student;
    // In demo mode lead and researcher share personal case assignments.
    if(researchIdentity(id) && !researchIdentity(identity) && (!user.demo || id==='researcher'))return user.pending?.research;
    return 0;
  };
  return <div className="space-picker" ref={wrap} onKeyDown={onKeyDown}>
    <button ref={trigger} className="space-toggle" type="button" aria-label="切换身份" aria-describedby={label}
      aria-haspopup="menu" aria-expanded={open} data-identity={identity} onClick={toggle}>
      <Icon name={identityIcons[identity]} size={18}/>
      <span id={label}>{identityNames[identity]}</span>
      <Icon name="chevron" size={16}/>
    </button>
    {open && <div ref={menu} className="space-menu" role="menu" aria-label="选择身份">
      {identitiesFor(user).map(id=>{
        const count=pending(id);
        return <button key={id} type="button" role="menuitemradio" tabIndex={-1}
          data-identity={id} aria-checked={identity===id} onClick={()=>{close();onChange(id);}}>
          <Icon name={identityIcons[id]} size={18}/>
          <span>{identityNames[id]}</span>
          {identity===id ? <Icon name="check" size={17}/> : count>0 && <small>{count} 待办</small>}
        </button>;
      })}
    </div>}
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
