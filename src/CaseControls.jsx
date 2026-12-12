import React,{createContext,useContext} from 'react';
import {createPortal} from 'react-dom';

const Controls=createContext({});
export const CaseControls=Controls.Provider;
export function HeaderActions({children}) {
  const {target}=useContext(Controls);
  return target ? createPortal(children,target) : children;
}
const noop=()=>{};
export function useMarkDirty() {
  return useContext(Controls).markDirty || noop;
}
