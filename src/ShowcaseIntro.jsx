import React,{useRef} from 'react';
import {useTheme} from './ThemeSwitch';
import useDockActions from './useDockActions';
import ArgumentField from './ArgumentField';
import Icon from './Icon';
import './showcaseIntro.css';

export default function ShowcaseIntro({onLogin,onRegister,onExplore,busy,loginButton,gathering,departing}){
  const slot=useRef(null);
  const {theme}=useTheme();
  useDockActions(slot,theme==='legaltech');
  return <section className="lt-hero" aria-labelledby="showcase-title">
    <ArgumentField {...{gathering,departing}}/>
    <div className="lt-hero-copy">
      <span className="lt-eyebrow" aria-hidden="true"><Icon name="scale" size={32}/></span>
      <h1 id="showcase-title">法律论证标注系统</h1>
      <p className="lt-hero-sub"><span>面向裁判文书的命题切割、</span><span>语义标注与双人协作论证图平台</span></p>
      <div className="lt-action-slot" ref={slot}>
        <div className="lt-hero-actions">
          <button type="button" className="button entry-register" onClick={onRegister} disabled={busy}>
            <Icon name="signup" size={17}/>注册
          </button>
          <button type="button" className="button primary entry-login" aria-haspopup="dialog" ref={loginButton} onClick={onLogin} disabled={busy}>
            <Icon name="login" size={17}/>登录
          </button>
        </div>
      </div>
    </div>
    <button type="button" className="plain-action explore" aria-label="向下探索" title="向下探索" onClick={onExplore}>
      <span className="explore-label">向下探索</span>
      <Icon name="chevron" size={20}/>
    </button>
  </section>;
}
