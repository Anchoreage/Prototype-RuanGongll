import React,{useLayoutEffect,useRef} from 'react';

function Recovery({error,onClose,onBack}){
  const dialog=useRef(null);
  const network=error?.name==='ChunkLoadError' ||
    /fetch|network|loading chunk|dynamically imported module/i.test(String(error?.message || ''));
  useLayoutEffect(()=>{
    const popup=dialog.current;
    if(!popup)return;
    popup.showModal();
    return ()=>popup.close();
  },[]);
  const content=<>
    <h2>{onClose?'无法打开课堂讲解':'页面暂时无法显示'}</h2>
    {network ? <p>请检查网络或本地服务。重新加载会打开当前链接，未保存的修改可能丢失。</p> : <>
      <p>页面渲染出现异常，当前页面暂时无法显示。重新加载后，未保存的修改可能丢失。</p>
      <details style={{fontSize:13,overflowWrap:'anywhere'}}>
        <summary>错误详情</summary>
        {error?.message || String(error)}
      </details>
    </>}
    <div className="recovery-actions">
      {onClose && <button type="button" className="button" onClick={onClose}>返回原页面</button>}
      {onBack && <button type="button" className="button" onClick={onBack}>返回案件列表</button>}
      <button type="button" className="button primary" onClick={()=>location.reload()}>重新加载</button>
    </div>
  </>;
  if(onClose)return <dialog ref={dialog} className="dialog recovery" aria-label="课堂讲解加载失败"
    onCancel={e=>{e.preventDefault();onClose();}}>{content}</dialog>;
  return <section className="panel recovery" role="alert">{content}</section>;
}

// React.lazy caches a rejected import. Reloading also requests the current
// entry document if the server no longer has the previous build's chunks.
export default class ErrorBoundary extends React.Component {
  state={failed:false,error:null};

  static getDerivedStateFromError(error){
    return {failed:true,error};
  }

  componentDidUpdate(previous){
    if(this.state.failed && previous.resetKey!==this.props.resetKey){
      this.setState({failed:false,error:null});
    }
  }

  render(){
    return this.state.failed
      ? <Recovery error={this.state.error} onClose={this.props.onClose} onBack={this.props.onBack}/>
      : this.props.children;
  }
}
