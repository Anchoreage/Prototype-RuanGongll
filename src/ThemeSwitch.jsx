import React,{createContext,useContext,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {flushSync} from 'react-dom';

const STORAGE_KEY='argument-showcase-theme-v1';
const THEMES=[
  {key:'classic',name:'经典原版',hint:'松绿与灰白'},
  {key:'legaltech',name:'现代法科',hint:'藏青与冷灰，彩色标记'},
  {key:'avantgarde',name:'先锋法理',hint:'米白纸色，红蓝与黑框'}
];
const VALID=new Set(THEMES.map(t=>t.key));

function readTheme(){
  try{
    const saved=localStorage.getItem(STORAGE_KEY);
    return saved===null?'legaltech':VALID.has(saved)?saved:'classic';
  }catch{
    return 'classic';
  }
}

const ThemeContext=createContext({theme:'classic',setTheme(){}});

export function useTheme(){
  return useContext(ThemeContext);
}

export function ThemeProvider({children}){
  const [theme,setThemeState]=useState(readTheme);

  useLayoutEffect(()=>{
    document.documentElement.dataset.theme=theme;
  },[theme]);

  useEffect(()=>{
    function onStorage(event){
      if(event.key===STORAGE_KEY || event.key===null)setThemeState(readTheme());
    }
    window.addEventListener('storage',onStorage);
    return ()=>window.removeEventListener('storage',onStorage);
  },[]);

  function applyTheme(next){
    if(!VALID.has(next))return;
    setThemeState(next);
    try{localStorage.setItem(STORAGE_KEY,next);}catch{/* session only */}
  }

  function selectTheme(next){
    if(!VALID.has(next) || next===theme)return;
    if(!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches){
      applyTheme(next);
      return;
    }
    try{
      document.documentElement.classList.add('theme-wiping');
      const transition=document.startViewTransition(()=>{
        flushSync(()=>applyTheme(next));
      });
      // Rotating or resizing during capture cancels the animation, but the new theme still applies.
      transition.ready.catch(()=>{});
      transition.finished.catch(()=>{}).finally(()=>{
        document.documentElement.classList.remove('theme-wiping');
      });
    }catch{
      document.documentElement.classList.remove('theme-wiping');
      applyTheme(next);
    }
  }

  const value=useMemo(()=>({theme,setTheme:selectTheme}),[theme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function ThemeToggle(){
  const {theme,setTheme}=useTheme();
  const [open,setOpen]=useState(false);
  const wrap=useRef(null);
  const trigger=useRef(null);
  const menu=useRef(null);
  const current=THEMES.find(t=>t.key===theme) || THEMES[0];

  useEffect(()=>{
    if(!open)return;
    const activeItem=menu.current?.querySelector('[aria-checked=true]') || menu.current?.querySelector('[role=menuitemradio]');
    activeItem?.focus({preventScroll:true});
    // A button press can blur the previous item before click without focusing a new one.
    function closeIfOutside(e){
      if(wrap.current && !wrap.current.contains(e.target))setOpen(false);
    }
    document.addEventListener('pointerdown',closeIfOutside);
    document.addEventListener('focusin',closeIfOutside);
    return ()=>{
      document.removeEventListener('pointerdown',closeIfOutside);
      document.removeEventListener('focusin',closeIfOutside);
    };
  },[open]);

  function onKeyDown(e){
    if(!open)return;
    if(e.key==='Escape'){
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      trigger.current?.focus({preventScroll:true});
      return;
    }
    if(e.key==='ArrowDown' || e.key==='ArrowUp' || e.key==='Home' || e.key==='End'){
      const items=Array.from(menu.current?.querySelectorAll('[role=menuitemradio]') || []);
      if(!items.length)return;
      e.preventDefault();
      e.stopPropagation();
      const idx=items.indexOf(document.activeElement);
      const next=e.key==='Home'?0:e.key==='End'?items.length-1:
        (idx+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;
      items[next].focus();
    }
  }

  return <div className="theme-picker" ref={wrap} onKeyDown={onKeyDown}>
    <button
      ref={trigger}
      type="button"
      className={'theme-toggle is-'+theme}
      aria-haspopup="menu"
      aria-expanded={open}
      aria-label={'切换展示主题，当前为'+current.name}
      title={'展示主题 · '+current.name}
      onClick={()=>setOpen(v=>!v)}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1.5-3.4A2.2 2.2 0 0 1 16 14h2c2 0 3-1.5 3-3.5C21 6.3 16.7 3 12 3Z"/>
        <circle cx="7" cy="12" r=".8"/><circle cx="10" cy="8" r=".8"/><circle cx="15" cy="8" r=".8"/>
      </svg>
      <span className="theme-name">{current.name}</span><span className="theme-label">主题</span>
    </button>
    {open && <div ref={menu} className="theme-menu" role="menu" aria-label="选择展示主题">
      {THEMES.map(item=><button
        key={item.key}
        type="button"
        role="menuitemradio"
        aria-checked={theme===item.key}
        className={'theme-menu-item'+(theme===item.key?' active':'')}
        onClick={()=>{setTheme(item.key);setOpen(false);trigger.current?.focus({preventScroll:true});}}>
        <span className={'theme-swatch swatch-'+item.key} aria-hidden="true"/>
        <div>
          <strong>{item.name}</strong>
          <small>{item.hint}</small>
        </div>
      </button>)}
    </div>}
  </div>;
}
