'use strict';
(() => {
  const channel = window.chrome.webview;
  const waiting = new Map();
  let counter = 0;
  window.api = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++counter;
    waiting.set(id, {resolve, reject});
    try { channel.postMessage({id, method, params}); }
    catch(e){waiting.delete(id); reject(e);}
  });
  channel.addEventListener('message', ({data}) => {
    if (data.event) {
      window.dispatchEvent(new CustomEvent(data.event, {detail:data.detail}));
      return;
    }
    const job = waiting.get(data.id);
    if (!job) return;
    waiting.delete(data.id);
    if (data.error) job.reject(new Error(data.error));
    else job.resolve(data.value);
  });
  window.enhance = root => {
    root.querySelectorAll('img').forEach((n,i)=>{ n.decoding='async'; if(i>1)n.loading='lazy' });
    for (const node of root.querySelectorAll('.math:not([data-ready])')) {
      node.dataset.ready = '1';
      const input = node.textContent.trim();
      if (!input || input.length>12000) continue;
      try {
        window.katex.render(input, node, {displayMode:node.classList.contains('block'), throwOnError:true, trust:false, strict:'ignore', maxSize:16, maxExpand:800});
      } catch (_) {node.textContent=input;}
    }
    for (const el of root.querySelectorAll('pre code:not([data-highlighted])')) {
      const lang=(el.className.match(/language-([a-z0-9#+_-]+)/i)||[])[1];
      if(lang && window.hljs?.getLanguage(lang) && el.textContent.length <= 90000){
        try { window.hljs.highlightElement(el); } catch (_) {}
      }
    }
    if(root.id!=='content')window.renderFormats?.(root);
  };
  window.addEventListener('error', e=>{
    if(e.message && e.filename) channel.postMessage({id:0,method:'uiError',params:{message:e.message+' @'+e.lineno}});
  });
  window.addEventListener('keydown',e=>{
    if(e.ctrlKey && e.key.toLowerCase()==='o'){
      e.preventDefault();
      if(e.shiftKey)document.getElementById('quickFile').click();
      else window.dispatchEvent(new CustomEvent('openRoot',{detail:{root:''}}));
    }
  });
  window.addEventListener('auxclick', e => {
    if(e.button === 3 || e.button === 4){
      e.preventDefault();
      window.dispatchEvent(new Event(e.button === 3 ? 'navBack' : 'navForward'));
    }
  });
  window.addEventListener('dragover',e=>e.preventDefault());
  window.addEventListener('drop',e=>{
    e.preventDefault();
    if(e.dataTransfer?.files?.length&&e.isTrusted&&!document.querySelector('dialog[open]'))
      channel.postMessageWithAdditionalObjects({id:0,method:'drop',params:{}},[e.dataTransfer.files[0]]);
  });
})();
