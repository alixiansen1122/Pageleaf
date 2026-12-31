'use strict';
window.leafCommands=[["papers","文献与引用","book","BibTeX Zotero DOI 引文 PDF",false],
  ["compatibility","Obsidian 兼容性","tune","书签 主题 公式 插件",false],
  ['flow','沉浸阅读','book','段落聚焦 居中 纸纹 进度环',true]];
window.flow=(()=>{
  const {panel,el,button}=library,$=id=>document.getElementById(id),body=$('content'),port=$('scroller');
  const active=()=>reader.current&&!reader.shelfVisible()&&!body.querySelector('.pl-format')&&$('paper').dataset.mode==='scroll'&&!reader.prefs.print.vertical;
  let previous,frame,reset;
  function focus(n){
    if(previous!==n)previous?.classList.remove('line-active');
    previous=n;n?.classList.add('line-active');body.classList.toggle('flow-dim',!!n&&!!reader.prefs.flow.dim);
  }
  function follow(delta){
    if(!active()||!reader.prefs.flow.center||workPages.active())return false;
    const lines=[...body.querySelectorAll(':scope > :is(h1,h2,h3,h4,p,ol,ul,blockquote,pre,table)')].filter(n=>n.getClientRects().length);
    const n=lines[Math.max(0,Math.min(lines.length-1,lines.indexOf(previous)+delta))];if(!n)return false;
    focus(n);reader.interrupt();n.scrollIntoView({block:'center',behavior:reader.prefs.reduceMotion?'instant':'smooth'});return true;
  }
  function update(){
    frame=0;if(!window.reader?.current)return;
    $('readingProgress').style.setProperty('--read-angle',(reader.progress()*360)+'deg');
    if(!active()||!(reader.prefs.flow.dim||reader.prefs.flow.center)){focus(null);return}
    const r=port.getBoundingClientRect(),x=r.x+r.width/2;
    for(const dy of [0,24,-24,55,-55]){
      let n=document.elementFromPoint(x,r.y+r.height*.48+dy);
      if(!n||!body.contains(n)||n===body)continue;
      while(n&&n.parentElement!==body)n=n.parentElement;
      if(n?.matches('h1,h2,h3,h4,p,ol,ul,blockquote,pre,table')){focus(n);return}
    }
  }
  const queue=()=>{if(!frame)frame=requestAnimationFrame(update)};
  function apply(){
    const p=reader.prefs.flow||{};
    $('paper').classList.toggle('center-lines',!!p.center&&reader.prefs.layout==='scroll'&&!reader.prefs.print.vertical);
    $('paper').style.setProperty('--fiber',Math.min(100,Math.max(0,p.texture??25))/100);
    $('readingProgress').classList.toggle('ring',!!p.ring);
    document.body.classList.toggle('auto-chrome',!!p.hide);
    wake();queue();
  }
  function wake(){
    clearTimeout(reset);document.body.classList.remove('hide-chrome');
    if(window.reader?.prefs.flow?.hide)reset=setTimeout(()=>{
      if(reader.current&&!reader.shelfVisible()&&!workPages.active()&&!document.querySelector('dialog[open]')&&$('stylePanel').hidden)
        document.body.classList.add('hide-chrome');
    },3200);
  }
  function open(){
    reader.hideStyle();const {dlg,main,aside,foot}=panel('flowPanel','沉浸阅读');
    const f={...reader.prefs.flow};
    for(const [key,label] of Object.entries({dim:'淡化其他段落',center:'居中跟读',ring:'圆环阅读进度',hide:'静止时淡出窗口工具'})){
      const row=el('label',null,'switch-row'),i=el('input');i.type='checkbox';i.checked=!!f[key];i.id='flow-'+key;
      i.onchange=()=>f[key]=i.checked;row.append(el('span',label),i);main.append(row);
    }
    const slider=el('input');slider.type='range';slider.value=f.texture??25;slider.setAttribute('aria-label','纹理浓度');
    slider.oninput=()=>f.texture=+slider.value;
    main.append(el('p','纸张纹理浓度'),slider,el('p','在中文排版中启用纸张纹理后生效。'));
    aside.append(el('h3','逐段阅读'),el('p','在横排滚动模式下，按 Alt + ↓ 或 Alt + ↑ 将相邻段落移到中央。'),button('浏览界面风格',()=>{dlg.close();$('showStudio').click()}));
    foot.append(button('应用',()=>{reader.updateStyle({flow:f});dlg.close();queue()},'primary'));dlg.showModal();
  }
  $('flowButton').onclick=open;
  document.addEventListener('keydown',e=>{
    wake();if(!e.altKey||e.ctrlKey||!['ArrowUp','ArrowDown'].includes(e.key)||document.querySelector('dialog[open]'))return;
    if(follow(e.key==='ArrowDown'?1:-1)){e.preventDefault();e.stopImmediatePropagation()}
  },true);
  document.addEventListener('pointermove',wake,{passive:true});
  port.addEventListener('scroll',queue,{passive:true});
  body.addEventListener('scroll',queue,{passive:true});
  for(const event of ['readerNote','readerClose','deskClosed','shelfVisibility'])window.addEventListener(event,()=>{wake();queue()});
  return {open,apply};
})();
