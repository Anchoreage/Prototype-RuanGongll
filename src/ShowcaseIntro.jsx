import React from 'react';
import ArgumentField from './ArgumentField';
import Icon from './Icon';
import './showcaseIntro.css';

export default function ShowcaseIntro({onLogin,onRegister,onExplore,busy,loginButton,loginHint,gathering,departing}){
  return <section className="lt-hero" aria-labelledby="showcase-title">
    <ArgumentField {...{gathering,departing}}/>
    <div className="lt-hero-copy">
      <span className="lt-eyebrow" aria-hidden="true"><Icon name="scale" size={32}/></span>
      <h1 id="showcase-title">法律论证标注系统</h1>
      <p className={'lt-hero-sub'+(loginHint?' login-target':'')} id="entry-subtitle" aria-live="polite">
        {loginHint || <><span>面向裁判文书的命题切割、</span><span>语义标注与双人协作论证图平台</span></>}
      </p>
      <div className="lt-hero-actions">
        <button type="button" className="button entry-register" onClick={onRegister} disabled={busy}>
          <Icon name="signup" size={17}/>注册
        </button>
        <button type="button" className="button primary entry-login" aria-haspopup="dialog" aria-describedby={loginHint?'entry-subtitle':undefined}
          ref={loginButton} onClick={()=>onLogin('hero')} disabled={busy}>
          <Icon name="login" size={17}/>登录
        </button>
      </div>
    </div>
    <button type="button" className="plain-action explore" aria-label="体验标注" title="体验标注" onClick={onExplore}>
      <span className="explore-label">体验标注</span>
      <Icon name="chevron" size={20}/>
    </button>
  </section>;
}
