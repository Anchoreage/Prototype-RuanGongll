import React from 'react';
import ArgumentField from './ArgumentField';
import Icon from './Icon';
import './showcaseIntro.css';

export default function ShowcaseIntro({onLogin,onPractice,onExplore}){
  return <section className="lt-hero" aria-labelledby="showcase-title">
    <ArgumentField/>
    <div className="lt-hero-copy">
      <span className="lt-eyebrow" aria-hidden="true"><Icon name="scale" size={32}/></span>
      <h1 id="showcase-title">法律论证标注系统</h1>
      <div className="lt-hero-actions">
        <button type="button" className="button guest-practice" title="进入免登录独立练习" onClick={onPractice}>
          <Icon name="user" size={17}/>游客
        </button>
        <button type="button" className="button primary entry-login" aria-haspopup="dialog" onClick={onLogin}>
          <Icon name="login" size={17}/>登录
        </button>
      </div>
    </div>
    <button type="button" className="plain-action explore" aria-label="向下探索" title="向下探索" onClick={onExplore}>
      <Icon name="chevron" size={24}/>
    </button>
  </section>;
}
