import {useLayoutEffect} from 'react';

export function ThemeProvider({children}){
  useLayoutEffect(()=>{
    document.documentElement.dataset.theme='legaltech';
  },[]);
  return children;
}

export function useTheme(){
  return {theme:'legaltech',setTheme(){}};
}

export function ThemeToggle(){
  return null;
}
