import React,{createContext,useContext,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import Icon from './Icon';

const storageKey='argument-appearance-v1';
const editions=[
  {key:'vision',name:'远视主义',description:'群青与白 · 建筑透视'},
  {key:'future',name:'未来主义',description:'荧光青 · 数字线框'},
  {key:'structure',name:'结构主义',description:'朱红与墨黑 · 几何网格'},
  {key:'classic',name:'经典原版',description:'松绿与灰白 · 传统书页'}
];
const validTheme=key=>editions.some(item=>item.key===key)?key:'vision';
function readTheme(){
  try{return validTheme(localStorage.getItem(storageKey));}
  catch{return 'vision';}
}

const Appearance=createContext(null);
export const useAppearance=()=>useContext(Appearance);

function ThemeDialog({theme,choose,close}){
  const ref=useRef(null);
  useLayoutEffect(()=>{
    const dialog=ref.current;
    dialog.showModal();
    dialog.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
    return ()=>dialog.close();
  },[]);
  return <dialog className="style-gallery" ref={ref} aria-labelledby="style-heading" onCancel={close}
    onClick={e=>{if(e.target===ref.current)close();}}>
    <div className="style-content">
      <header>
        <h2 id="style-heading">界面风格</h2>
        <button type="button" aria-label="关闭" className="plain-action" onClick={close}><Icon name="close" size={24}/></button>
      </header>
      <div className="style-options">
        {editions.map(({key,name,description})=>
          <button type="button" aria-label={name} aria-pressed={key===theme} data-sample={key} key={key}
            onClick={()=>choose(key)}>
            <span className="style-print" aria-hidden="true">
              {key==='classic'?<Icon name="scale" size={48}/>:<BrandSymbol/>}
            </span>
            <span className="style-info">
              <strong>{name}</strong><span>{description}</span>
              {key===theme && <Icon name="check" size={22}/>}
            </span>
          </button>)}
      </div>
    </div>
  </dialog>;
}

export function AppearanceProvider({children}){
  const [theme,setTheme]=useState(readTheme);
  const [open,setOpen]=useState(false);
  const appearance=useMemo(()=>({theme,open:()=>setOpen(true)}),[theme]);
  useLayoutEffect(()=>{document.documentElement.dataset.theme=theme;},[theme]);
  useEffect(()=>{
    function sync(event){
      if(event.key===storageKey||event.key===null)setTheme(readTheme());
    }
    window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync);
  },[]);
  function choose(next){
    setTheme(next);setOpen(false);
    try{localStorage.setItem(storageKey,next);}catch{/* Retain the selection for this tab. */}
  }
  // The same editor tree stays mounted, including pending input and draft IDs.
  return <Appearance value={appearance}>
    {children}
    {open && <ThemeDialog theme={theme} choose={choose} close={()=>setOpen(false)}/>}
  </Appearance>;
}

function BrandSymbol(){
  return <svg viewBox="0 0 61 42" fill="currentColor" aria-hidden="true" className="edition-symbol">
    <path d="M0 41 8 24l14-5-6 22Zm20 0 7-26 15-6-6 32Zm21 0 6-35L61 0l-5 41Z"/>
  </svg>;
}
export function EditionBrand(){
  return <div className="edition-brand"><BrandSymbol/><strong>论证研习</strong></div>;
}

export function StyleTrigger({compact=false}){
  const {theme,open}=useAppearance();
  const name=editions.find(item=>item.key===theme).name;
  return <button className="style-trigger" type="button" onClick={open} aria-label="界面风格" aria-haspopup="dialog" title={'界面风格 · '+name}>
    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
      <path d="M13.7 21.8a10 10 0 1 1 7.7-6.3c-.8 1.7-2.6 1.8-4.5 1.2-2.7-1-3.6.8-2.5 2.7.6 1.1.3 2.1-.7 2.4Z"/>
      <g fill="currentColor" stroke="none"><circle cx="6.5" cy="12.5" r="1.6"/><circle cx="9" cy="7.6" r="1.6"/><circle cx="14.4" cy="7" r="1.6"/><circle cx="17.7" cy="11.3" r="1.6"/></g>
    </svg>
    <span>{compact?name:'界面风格'}</span><Icon name="chevron" size={15}/>
  </button>;
}
