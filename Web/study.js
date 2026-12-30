'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const article = $('content'), scroll = $('scroller');
  const defaults = {amber:'琥珀黄', jade:'薄荷绿', blue:'晴空蓝', rose:'蔷薇粉'};
  const colors={...defaults};
  const labels = {notes:'划线与批注', stats:'阅读统计', review:'复习'};
  const paths = {
    notes:'M4 16l-1 5 5-1L20 8q2-2 0-4t-4 0L4 16Zm10-10 4 4M13 20h8',
    stats:'M3 3v18h18M8 16v-5m5 5V5m5 11V8',
    review:'M4 8V6q0-2 2-2h13q2 0 2 2v10q0 2-2 2h-2M3 9h12q1 0 1 1v10q0 1-1 1H3q-1 0-1-1V10q0-1 1-1ZM6 13h6m-6 4h4',
    x:'M6 6l12 12M18 6 6 18', check:'m5 12 4 4L19 6', back:'M20 12H4l7-7M4 12l7 7',
    comment:'M5 4h14q2 0 2 2v10q0 2-2 2H9l-5 3v-3q-1 0-1-2V6q0-2 2-2ZM7 9h10M7 13h6',
    arrow:'M7 17 17 7M7 7h10v10', right:'m9 6 6 6-6 6',
    search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
    export:'M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
    remove:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
    locate:'M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
    add:'M12 4v16M4 12h16',
    shuffle:'M3 6h3q3 0 5 5l2 4q1.5 3 5 3h3m-3-3 3 3-3 3M3 18h3q2.5 0 4-3.5M14 8q1-2 4-2h3m-3-3 3 3-3 3',
    time:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
    book:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1ZM12 6v14',
    folder:'M4 5h5l2 2h9q1 0 1 2v9q0 2-2 2H5q-2 0-2-2V7q0-2 1-2Z',
    calendar:'M6 5h12q3 0 3 3v10q0 3-3 3H6q-3 0-3-3V8q0-3 3-3ZM8 3v4m8-4v4M3 10h18m-13 5h.1m4 0h.1m4 0h.1',
    repeat:'M4 12a8.5 8.5 0 1 1 2.5 6M3 6v6h6M12 8v4l3 2'
  };
  function icon(name) {
    const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg'), p=document.createElementNS(ns,'path');
    svg.setAttribute('class','glyph');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
    p.setAttribute('d',paths[name]);svg.append(p);return svg;
  }
  function el(tag, cls='', ...items) {
    const n=document.createElement(tag);n.className=cls;
    for(const item of items) if(item!=null) n.append(item);
    return n;
  }
  function btn(label, glyph, click, cls='st-btn', hide=false) {
    const b=el('button',cls,glyph?icon(glyph):null,hide?null:label);
    b.type='button';b.setAttribute('aria-label',label);b.title=label;b.onclick=click;return b;
  }
  const tool=(label,glyph,click,cls='')=>btn(label,glyph,click,'st-tool '+cls,true);
  const message=text=>window.reader?.toast(text);
  const fileName=p=>p.split('/').pop().replace(/\.md$/i,'');
  const title=p=>files.get(p)?.title || fileName(p);
  const pad=n=>String(n).padStart(2,'0');
  const day=t=>{const d=new Date(t);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());};
  const stamp=t=>{const d=new Date(t);return day(t)+' '+pad(d.getHours())+':'+pad(d.getMinutes());};
  const dayShift=(t,n)=>{const d=new Date(t);d.setDate(d.getDate()+n);return +d;};
  const today=()=>day(Date.now());
  const minutes=60_000;
  const elapsed=ms=>{
    const s=Math.floor(ms/1000),m=Math.floor(s/60);
    return m>=60?Math.floor(m/60)+' 小时'+(m%60?' '+m%60+' 分':''):m?m+' 分钟':s+' 秒';
  };
  const bounded=(value,min,max)=>Math.max(min,Math.min(max,value));
  const percent=f=>Math.round(bounded(f,0,1)*100)+'%';
  const marked=()=>state.marks.filter(m=>m.path===activePath);
  const known=p=>files.has(p);
  const current=()=>window.reader?.current?.path||'';
  const idOf=()=>crypto.randomUUID();
  let vault=null, state=null, files=new Map(), activePath='', saveTimer=0, dirty=false;
  let section='notes', query='', filter='all', type='all', statTab='trail', activeCard='', flipped=false;
  let model=null, pending=null, reattach=null;
  const ranges=new Map(), changedText=new Set();

  // All state is per vault and goes to the desktop host, never to the document.
  function initialize(data) {
    const source=data&&typeof data==='object'?data:{};
    return {
      version:1,
      marks:Array.isArray(source.marks)?source.marks.filter(m=>m?.id&&typeof m.path==='string'&&m.quote&&Object.hasOwn(colors,m.color)):[],
      activity:source.activity||{}, days:source.days||{},
      trail:Array.isArray(source.trail)?source.trail:[], recommendation:source.recommendation||null
    };
  }
  // Save only local edits so another window's notes and reading time survive a late flush.
  let baseline=null;
  function differences(before,after) {
    const patch={}, same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
    for(const field of ['activity','days']){
      const rows=Object.create(null);
      for(const [key,row] of Object.entries(after[field])){
        const prior=before[field][key]||{};
        if(same(row,prior))continue;
        const delta=rows[key]={};
        for(const [k,n] of Object.entries(row))if(n!==prior[k])
          delta[k]=['last','progress'].includes(k)?n:n-(prior[k]||0);
      }
      if(Object.keys(rows).length)patch[field]=rows;
    }
    const old=new Map(before.marks.map(m=>[m.id,m])),marks=Object.create(null);
    for(const m of after.marks){
      if(!same(m,old.get(m.id)))marks[m.id]=m;
      old.delete(m.id);
    }
    for(const id of old.keys())marks[id]=null;
    if(Object.keys(marks).length)patch.marks=marks;
    const visits=new Map(before.trail.map(v=>[v.sessionId,v]));
    const edits=after.trail.filter(v=>v.sessionId&&!same(v,visits.get(v.sessionId)));
    if(edits.length)patch.trail=edits;
    if(!same(after.recommendation,before.recommendation))patch.recommendation=after.recommendation;
    return patch;
  }
  function applyPeer(target,patch){
    for(const field of ['activity','days']){
      for(const [key,delta] of Object.entries(patch[field]||{})){
        const row=target[field][key]??=(field==='days'?{articles:0,ms:0,reviewed:0}:{last:0,ms:0,visits:0,progress:0});
        for(const [k,n] of Object.entries(delta))row[k]=['last','progress'].includes(k)?Math.max(row[k]||0,n):Math.max(0,(row[k]||0)+n);
      }
    }
    for(const [id,m] of Object.entries(patch.marks||{})){
      target.marks=target.marks.filter(item=>item.id!==id);
      if(m)target.marks.unshift(structuredClone(m));
    }
    if(patch.trail){
      const ids=new Set(patch.trail.map(v=>v.sessionId));
      target.trail=[...structuredClone(patch.trail),...target.trail.filter(v=>!ids.has(v.sessionId))]
        .sort((a,b)=>b.start-a.start).slice(0,1200);
    }
    if(patch.recommendation)target.recommendation=structuredClone(patch.recommendation);
  }
  window.addEventListener('profileChanged',e=>{
    const patch=e.detail.change?.studyPatch;
    if(!patch||!state||!vault||e.detail.root.toLowerCase()!==vault.root.toLowerCase())return;
    applyPeer(state,patch);applyPeer(baseline,patch);
    if(patch.marks)paint();
    if(hub.isConnected&&!edit.open)renderHub(true);
  });
  function flush() {
    clearTimeout(saveTimer);saveTimer=0;
    if(!dirty||!state||!vault)return;
    dirty=false;
    const saving=state,previous=baseline,patch=differences(previous,state);
    if(!Object.keys(patch).length)return;
    const saved=baseline=structuredClone(state);
    window.api('save',{studyPatch:patch,studyRoot:vault.root}).then(ok=>{
      if(ok===false)throw new Error('未找到这个笔记库对应的本机记录。');
    }).catch(e=>{
      if(state!==saving)return;
      if(baseline===saved)baseline=previous;
      dirty=true;notify(e?.message||'未能保存，请在关闭前重试。');
    });
  }
  function save(immediate=true) {
    if(!state)return;
    dirty=true;
    if(immediate)flush();
    else if(!saveTimer)saveTimer=setTimeout(flush,20_000);
  }

  // A session starts on navigation, never on a resize, a repaint or a live reload.
  let session=null, lastPulse=0, lastInput=0, focused=document.hasFocus();
  function daily(key) {return state.days[key]??={ms:0,articles:0,reviewed:0};}
  function touch(now) {
    const item=state.activity[activePath]??={ms:0,last:0,progress:0,visits:0};
    if(!item.last||day(item.last)!==day(now))daily(day(now)).articles++;
    item.last=now;
    return item;
  }
  function progress() {
    const amount=window.reader?.progress?.();
    if(amount===0&&$('readingProgress')?.textContent==='100%'&&
       !Array.from(article.querySelectorAll('img')).some(img=>!img.complete))return 1;
    if(Number.isFinite(amount))return bounded(amount,0,1);
    const max=scroll.scrollHeight-scroll.clientHeight;
    return max>0?bounded(scroll.scrollTop/max,0,1):1;
  }
  function updateProgress() {
    if(!state||!session||activePath!==current()||article.hidden||vault!==window.reader?.vault)return;
    const item=state.activity[activePath], value=progress();
    if(value>item.progress){item.progress=value;save(false);}
  }
  function pulse(leaving=false) {
    const now=Date.now(), delta=now-lastPulse;lastPulse=now;
    if(!state||!session||!activePath||(!leaving&&current()!==activePath)||!focused||document.hidden||
      article.hidden||$('reader').hidden||document.body.classList.contains('shelf-on')||
      document.querySelector('dialog[open], #desk:not([hidden])')||delta<=0||delta>15_000||now-lastInput>2*minutes)return;
    const item=touch(now);
    item.ms+=delta;session.ms+=delta;session.end=now;
    daily(day(now)).ms+=delta;if(!leaving)updateProgress();save(false);
  }
  function activity() {
    const now=Date.now();
    if(now-lastInput>2*minutes)lastPulse=now;
    lastInput=now;
  }
  function visit(path) {
    if(!state||!path)return;
    if(activePath!==path||!session){
      if(session)pulse(true);
      activePath=path;lastPulse=lastInput=Date.now();
      const item=touch(lastPulse);item.visits++;
      session={sessionId:idOf(),path,start:lastPulse,end:lastPulse,ms:0};
      state.trail.unshift(session);if(state.trail.length>1200)state.trail.length=1200;
      save(false);
    }
    requestAnimationFrame(()=>{if(activePath===path)updateProgress();});
  }
  setInterval(pulse,4000);
  for(const name of ['keydown','pointerdown','wheel','touchstart'])window.addEventListener(name,activity,{passive:true,capture:true});
  window.addEventListener('blur',()=>{pulse();focused=false;flush();});
  window.addEventListener('focus',()=>{focused=true;lastPulse=lastInput=Date.now();});
  window.addEventListener('shelfVisibility',()=>{lastPulse=lastInput=Date.now();flush();});
  document.addEventListener('visibilitychange',()=>{lastPulse=Date.now();if(document.hidden)flush();});
  for(const name of ['flushPosition','pagehide'])window.addEventListener(name,()=>{pulse();updateProgress();flush();});

  // Build stable text offsets without inserting spans into Markdown, code or links.
  // EPUB offsets include every chapter, including the currently hidden ones.
  const excluded='.embed,.frontmatter,.katex,.math,.mermaid,svg,canvas,button,textarea,[hidden]:not(.pl-chapter),[aria-hidden=true],.pl-format:not(.pl-book):not([data-format=pdf]),.pl-toolbar,.pl-query,.pl-warning,.pl-state';
  function textModel() {
    if(model)return model;
    const walker=document.createTreeWalker(article,NodeFilter.SHOW_TEXT),parts=[],chunks=[];
    let n,length=0,previous=null;
    while((n=walker.nextNode())) {
      if(!n.length||n.parentElement.closest(excluded))continue;
      const block=n.parentElement.closest('p,li,td,th,h1,h2,h3,h4,h5,h6,pre,summary,figcaption');
      if(length&&previous!==block&&!/\s$/.test(chunks.at(-1))&&!/^\s/.test(n.data)){chunks.push('\n');length++;}
      previous=block;parts.push({node:n,start:length,end:length+n.length});chunks.push(n.data);length+=n.length;
    }
    model={parts,text:chunks.join('')};return model;
  }
  function bound(parts,test) {
    let lo=0,hi=parts.length;
    while(lo<hi){const mid=(lo+hi)>>1;if(test(parts[mid]))hi=mid;else lo=mid+1;}
    return lo;
  }
  function asRange(start,end) {
    const {parts}=textModel();
    const first=parts[bound(parts,p=>p.end>start)],last=parts[bound(parts,p=>p.end>=end)];
    if(!first||!last||start>=end)return null;
    const r=new Range();
    r.setStart(first.node,Math.max(0,start-first.start));
    r.setEnd(last.node,Math.max(0,end-last.start));
    return r;
  }
  function selectionAnchor(r) {
    const {parts,text}=textModel();
    const first=parts[bound(parts,p=>r.comparePoint(p.node,p.node.length)>=0)],
      last=parts[bound(parts,p=>r.comparePoint(p.node,0)>0)-1];
    if(!first||!last)return null;
    let a=first.start+(r.startContainer===first.node?r.startOffset:0);
    let b=last.start+(r.endContainer===last.node?r.endOffset:last.node.length);
    while(a<b&&/\s/.test(text[a]))a++;
    while(b>a&&/\s/.test(text[b-1]))b--;
    if(b<=a)return null;
    const sheet=first.node.parentElement.closest('.pdf-sheet');
    if(sheet&&sheet!==last.node.parentElement.closest('.pdf-sheet'))return null;
    const page=sheet?Number(sheet.dataset.number):undefined;
    return {path:activePath,page,start:a,quote:text.slice(a,b),prefix:text.slice(Math.max(0,a-56),a),suffix:text.slice(b,b+56)};
  }
  function contextScore(text, at, m) {
    let left=0,right=0;
    while(left<m.prefix.length && text[at-left-1]===m.prefix.at(-left-1))left++;
    while(right<m.suffix.length && text[at+m.quote.length+right]===m.suffix[right])right++;
    return left+right;
  }
  function locate(m) {
    const {text}=textModel();
    if(text.startsWith(m.quote,m.start)&&contextScore(text,m.start,m)===m.prefix.length+m.suffix.length)
      return [m.start,m.start+m.quote.length];
    let best=-1,score=-1,tied=false;
    for(let i=text.indexOf(m.quote);i>=0;i=text.indexOf(m.quote,i+1)){
      const s=contextScore(text,i,m);
      if(s>score){best=i;score=s;tied=false;}
      else if(s===score)tied=true;
    }
    if(best>=0&&!tied)return [best,best+m.quote.length];
    if(best>=0)return null;
    // For edits inside a passage require a unique pair of long, adjacent context strings.
    // Keep the original quote for export and review even if the user changed the source.
    const before=m.prefix.slice(-18),after=m.suffix.slice(0,18);
    if(before.length<8||after.length<8)return null;
    const at=text.indexOf(before),start=at+before.length,end=text.indexOf(after,start);
    if(at<0||text.indexOf(before,at+1)>=0||end<=start||end-start>m.quote.length*1.5+10)return null;
    const inside=text.slice(start,end);
    let a=0,b=0;
    while(a<inside.length&&inside[a]===m.quote[a])a++;
    while(b<Math.min(inside.length,m.quote.length)-a&&inside.at(-b-1)===m.quote.at(-b-1))b++;
    if(a+b<Math.max(2,Math.min(inside.length,m.quote.length)*.55))return null;
    return [start,end];
  }
  function clearRanges() {
    for(const k of [...Object.keys(colors),'comment','focus','underline','wave','bookmark'])CSS.highlights?.delete('study-'+k);
    ranges.clear();changedText.clear();
  }
  function paint() {
    window.dispatchEvent(new Event('studyChanged'));
    clearRanges();if(!activePath||!state||!article.firstChild)return;
    const groups={};
    for(const m of marked()){
      let pos=locate(m);
      if(m.page){
        const first=textModel().parts.find(p=>+p.node.parentElement.closest('.pdf-sheet')?.dataset.number===m.page);
        if(!first)continue;
        const page=first.node.parentElement.closest('.pdf-sheet');
        const offset=page.textContent.indexOf(m.quote);
        if(offset<0)continue;
        if(!pos||pos[0]<first.start||pos[0]>=first.start+page.textContent.length)pos=[first.start+offset,first.start+offset+m.quote.length];
      }
      if(!pos)continue;
      const range=asRange(...pos);if(!range)continue;
      ranges.set(m.id,range);
      if(textModel().text.slice(...pos)!==m.quote)changedText.add(m.id);
      if(!CSS.highlights)continue;
      const style=['underline','wave','bookmark'].includes(m.style)?m.style:m.color;
      (groups[style]??=new Highlight()).add(range);
      if(m.comment&&style===m.color)(groups.comment??=new Highlight()).add(range);
    }
    for(const [name,group] of Object.entries(groups)){
      group.priority=name==='comment'?-3:-4;CSS.highlights.set('study-'+name,group);
    }
  }
  let pdfPending=null;
  window.addEventListener('pdfReady',()=>{
    model=null;paint();
    if(pdfPending&&pdfPending.path===current()&&ranges.has(pdfPending.id)){
      const m=pdfPending;pdfPending=null;requestAnimationFrame(()=>reveal(m));
    }
  });
  function reveal(m) {
    if(m.page&&!ranges.has(m.id)){
      pdfPending=m;window.formatJump?.(article,'page='+m.page);return;
    }
    const range=ranges.get(m.id);
    if(!range){message('未能定位原文。可在批注中重新关联选区。');return;}
    if(m.page)range.startContainer.parentElement.scrollIntoView({block:'center'});
    window.formatReveal?.(range.startContainer.parentElement);
    for(let p=range.startContainer.parentElement;p&&p!==article;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
    if(window.reader.reveal)window.reader.reveal(range);
    else scroll.scrollTop+=range.getBoundingClientRect().top-scroll.getBoundingClientRect().top-scroll.clientHeight*.32;
    if(CSS.highlights){
      const h=new Highlight(range);CSS.highlights.set('study-focus',h);
      setTimeout(()=>{if(CSS.highlights.get('study-focus')===h)CSS.highlights.delete('study-focus');},1650);
    }
    if(changedText.has(m.id))message('原文有改动，摘录保留了划线时的文字。');
  }
  function jump(path,mark=null) {
    if(!known(path)){notify('未找到源笔记。你仍可查看和导出原摘录。');return;}
    if(hub.isConnected)window.workPages.close();
    if(mark&&activePath===path&&current()===path){requestAnimationFrame(()=>reveal(mark));return;}
    pending=mark?{mark,until:Date.now()+8000}:null;
    window.reader.go(path);
  }

  // Selection tools and editor. Nothing from the vault is inserted as HTML.
  const toolbar=el('div','st-toolbar'), hub=el('section','st-dialog'), edit=el('dialog','st-dialog st-editor');
  toolbar.id='studyToolbar';toolbar.hidden=true;toolbar.setAttribute('role','toolbar');toolbar.setAttribute('aria-label','摘录选中内容');
  hub.id='studyHub';hub.setAttribute('aria-label','阅读笔记与复习');
  edit.id='studyEdit';edit.setAttribute('aria-labelledby','studyEditTitle');
  document.body.append(toolbar,edit);
  let selection=null, dragging=false, selectionTimer=0;
  function hideToolbar(clear=false) {
    clearTimeout(selectionTimer);selection=null;toolbar.hidden=true;
    if(clear)window.getSelection()?.removeAllRanges();
  }
  function palette(color,pick) {
    const box=el('div','st-palette');
    for(const [key,name] of Object.entries(colors)){
      const b=tool(name+'划线','check',()=>pick(key),'st-paint');
      b.dataset.color=key;b.setAttribute('aria-pressed',String(key===color));box.append(b);
    }
    return box;
  }
  function draft(anchor,color='amber') {
    return {...anchor,id:idOf(),color,comment:'',created:Date.now(),updated:Date.now()};
  }
  function commit(mark) {
    mark.updated=Date.now();
    const i=state.marks.findIndex(x=>x.id===mark.id);
    if(i<0)state.marks.unshift(mark);else state.marks[i]=mark;
    save();paint();
    if(hub.isConnected)renderHub(true);
  }
  function openToolbar(anchor,existing,rect) {
    selection=anchor;toolbar.replaceChildren();
    if(reattach&&reattach.path===activePath){
      toolbar.append(btn('重新关联此处','locate',()=>{
        const updated={...reattach,...anchor};reattach=null;hideToolbar(true);commit(updated);message('划线位置已更新');
      }),tool('取消重新关联','x',()=>{reattach=null;hideToolbar(true);}));
    }else{
      const compose=card=>{hideToolbar(true);editMark(existing||draft(anchor),card);};
      const comment=btn(existing?.comment?'编辑批注':'批注','comment',()=>compose(false));
      const card=btn(existing?.card?'编辑卡片':'制卡','review',()=>compose(true));
      comment.id='studyComment';card.id='studyMakeCard';
      toolbar.append(palette(existing?.color,color=>{
        hideToolbar(true);commit(existing?{...existing,color,style:'fill'}:draft(anchor,color));
      }),el('i','st-divider'),comment,card);
      const bookmark=btn('段落书签','book',()=>{
        const saved=asRange(anchor.start,anchor.start+anchor.quote.length);
        const block=saved?.startContainer.parentElement.closest('p,li,blockquote,h1,h2,h3,h4,td,pre');
        let target=anchor;
        if(block&&!anchor.page){
          const r=new Range();r.selectNodeContents(block);
          const paragraph=selectionAnchor(r);
          if(paragraph&&paragraph.quote.length<=12000)target=paragraph;
        }
        hideToolbar(true);
        if(marked().some(m=>m.style==='bookmark'&&m.start===target.start&&m.quote===target.quote)){
          message('此段已有书签');return;
        }
        commit({...draft(target),style:'bookmark'});message('已保存到段落书签');
      });
      bookmark.id='paragraphPin';toolbar.append(bookmark);
      if(existing)toolbar.append(el('i','st-divider'),tool('管理划线','notes',()=>compose(false)));
    }
    toolbar.hidden=false;
    const w=toolbar.offsetWidth,h=toolbar.offsetHeight;
    toolbar.style.left=bounded(rect.left+rect.width/2-w/2,8,Math.max(8,innerWidth-w-8))+'px';
    toolbar.style.top=bounded(rect.top>h+14?rect.top-h-10:rect.bottom+10,8,Math.max(8,innerHeight-h-8))+'px';
  }
  function inspectSelection() {
    if(!activePath||!state||dragging||current()!==activePath||document.querySelector('dialog[open], #desk:not([hidden])'))return;
    const sel=window.getSelection();
    if(!sel?.rangeCount||sel.isCollapsed||!article.contains(sel.anchorNode)||!article.contains(sel.focusNode)){
      if(selection)hideToolbar();return;
    }
    const range=sel.getRangeAt(0);
    if(range.startContainer.parentElement?.closest(excluded)||range.endContainer.parentElement?.closest(excluded))return hideToolbar();
    const anchor=selectionAnchor(range);
    if(!anchor)return hideToolbar();
    if(anchor.quote.length>12_000){hideToolbar();message('单次划线限 12,000 字，请分段摘录。');return;}
    const rect=[...range.getClientRects()].find(r=>r.width>0&&r.height>0&&r.bottom>=0&&r.top<innerHeight&&r.left<innerWidth&&r.right>0);
    if(!rect)return hideToolbar();
    const same=marked().find(m=>{
      const saved=ranges.get(m.id);
      if(!saved)return false;
      const offset=selectionAnchor(saved);
      return offset?.start===anchor.start&&offset?.quote===anchor.quote;
    });
    openToolbar(anchor,same,rect);
  }
  function queueSelection(){
    clearTimeout(selectionTimer);
    if(!dragging&&!document.querySelector('dialog[open], #desk:not([hidden])'))selectionTimer=setTimeout(inspectSelection,90);
  }
  toolbar.addEventListener('pointerdown',e=>e.preventDefault());
  document.addEventListener('pointerdown',e=>{
    if(toolbar.contains(e.target))return;
    hideToolbar();dragging=article.contains(e.target)&&e.button===0;
  });
  window.addEventListener('pointerup',()=>{if(dragging){dragging=false;queueSelection();}});
  window.addEventListener('pointercancel',()=>{dragging=false;hideToolbar();});
  document.addEventListener('selectionchange',queueSelection);
  article.addEventListener('click',e=>{
    if(!state||!ranges.size||!window.getSelection()?.isCollapsed||e.target.closest('a,.ambiguous,.unresolved,summary,button'))return;
    for(const m of marked()){
      const range=ranges.get(m.id);if(!range)continue;
      const r=[...range.getClientRects()].find(b=>e.clientX>=b.left&&e.clientX<=b.right&&e.clientY>=b.top&&e.clientY<=b.bottom);
      if(r){clearTimeout(selectionTimer);openToolbar(selectionAnchor(range),m,r);selection=null;return;}
    }
  });
  for(const target of [scroll,article])target.addEventListener('scroll',()=>{
    if(!toolbar.hidden)hideToolbar();updateProgress();
  },{passive:true});
  window.addEventListener('resize',()=>hideToolbar());
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&(!toolbar.hidden||reattach)&&!document.querySelector('dialog[open], #desk:not([hidden])')){
      e.preventDefault();e.stopPropagation();reattach=null;hideToolbar(true);
    }
  },true);

  function cardFor(mark) {
    const left=mark.prefix.trim().slice(-43),right=mark.suffix.trim().slice(0,43);
    const front=mark.comment?.trim()||((left.length+right.length>=8)?
      (left?'…'+left:'')+' ______ '+(right?right+'…':''):'《'+title(mark.path)+'》中这段摘录讲了什么？');
    return {front:front.slice(0,1200),back:mark.quote,due:Date.now(),level:0,attempts:0,lapses:0};
  }
  function area(id,label,value,rows,limit,placeholder='') {
    const node=el('textarea','st-field');node.id=id;node.rows=rows;node.maxLength=limit;
    node.value=value;node.placeholder=placeholder;node.spellcheck=false;node.setAttribute('aria-label',label);
    return node;
  }
  function editMark(mark,withCard=false) {
    if(!state)return;
    hideToolbar();
    const found=state.marks.some(m=>m.id===mark.id);
    const heading=el('h2','',found?'编辑划线':'添加批注');heading.id='studyEditTitle';
    const close=()=>edit.close();
    const top=el('header','st-head',heading,tool('关闭','x',close));
    const body=el('div','st-editor-body');
    const card=mark.card||cardFor(mark);
    const text=area('studyText','批注',mark.comment||'',3,8000,'记录你的想法…');
    const front=area('studyFront','卡片正面',card.front,2,1200),back=area('studyBack','卡片背面',card.back,3,12000);
    const panel=el('div','st-card-fields',el('label','','正面 · 问题',front),el('label','','背面 · 答案',back));
    const fields=practice.editor(card,panel,front,back,mark);
    const style=select('划线样式',{fill:'高亮',underline:'下划线',wave:'波浪线',bookmark:'段落书签'},mark.style||'fill',()=>{});
    const toggle=el('input');toggle.type='checkbox';toggle.checked=!!(withCard||mark.card);toggle.id='studyCardToggle';
    let color=mark.color;
    const quote=el('blockquote','st-quote',mark.quote);quote.dataset.color=color;
    const picker=palette(color,key=>{
      color=key;quote.dataset.color=key;
      for(const b of picker.children)b.setAttribute('aria-pressed',String(b.dataset.color===key));
    });
    body.append(el('div','st-row',el('span','st-source',mark.path),style,picker),quote,
      el('label','st-comment-label','批注',text),el('label','st-checkbox',toggle,'加入复习卡片'),panel);
    const sync=()=>{
      panel.hidden=!toggle.checked;heading.textContent=toggle.checked?(mark.card?'编辑复习卡片':'制作复习卡片'):(found?'编辑划线':'添加批注');
    };
    sync();toggle.onchange=()=>{
      if(toggle.checked&&!mark.card&&front.value===card.front&&text.value.trim())front.value=text.value.trim().slice(0,1200);
      sync();
    };
    const saveButton=btn('保存','check',commitEdits,'st-btn st-primary');saveButton.id='studySave';
    const footer=el('footer','st-footer'),warning=el('p','st-warning');
    warning.setAttribute('role','alert');
    let approved=false,removeArmed=false;
    function commitEdits() {
      if(toggle.checked&&(!front.value.trim()||!back.value.trim())){
        warning.textContent='请补全卡片的正面和背面。';
        (!front.value.trim()?front:back).focus();return;
      }
      if(mark.card&&!toggle.checked&&!approved){
        approved=true;warning.textContent='移除此卡片会清除它的复习进度。再次点击保存即可确认。';return;
      }
      if(toggle.checked&&!fields.valid()){warning.textContent='请在原文中选择一张本地插图。';return}
      const updated={...mark,color,style:style.value,comment:text.value.trim()};
      if(toggle.checked){
        updated.card={...card,front:front.value.trim(),back:back.value.trim()};
        fields.apply(updated);
      }
      else delete updated.card;
      close();commit(updated);
    }
    if(found){
      const remove=tool('删除划线及其批注和卡片','remove',()=>{
        if(!removeArmed){removeArmed=true;warning.textContent='再次点击删除，即可移除这条划线、批注和关联卡片。';return;}
        close();state.marks=state.marks.filter(m=>m.id!==mark.id);save();paint();if(hub.isConnected)renderHub(true);
      },'st-danger');
      remove.id='studyDelete';footer.append(remove);
      if(current()&&known(current()))footer.append(btn('重新定位','locate',()=>{
        const path=known(mark.path)?mark.path:current();
        reattach={...mark,path};close();if(hub.isConnected)window.workPages.close();
        if(current()!==path)window.reader.go(path);
        message('请在正文中重新选取这条划线。按 Esc 取消。');
      }));
    }
    footer.append(el('span','st-grow'),btn('取消',null,close),saveButton);
    body.append(warning);edit.replaceChildren(top,body,footer);
    edit.showModal();(withCard?front:text).focus();
    edit.onkeydown=e=>{if(e.ctrlKey&&e.key==='Enter'&&!e.isComposing){e.preventDefault();commitEdits();}};
  }

  const main=el('div','st-main'),notice=el('div','st-notice');
  main.id='studyMain';notice.hidden=true;notice.setAttribute('role','status');
  hub.append(main,notice);
  for(const d of [hub,edit])d.addEventListener('close',()=>{
    lastPulse=lastInput=Date.now();
    if(!d.open&&d===edit)d.replaceChildren();
  });
  let noticeTimer=0;
  function notify(text) {
    if(!hub.isConnected){message(text);return;}
    clearTimeout(noticeTimer);notice.hidden=false;notice.textContent=text;
    noticeTimer=setTimeout(()=>notice.hidden=true,3500);
  }
  function open(key) {
    if(!state||!Object.hasOwn(labels,key))return;
    pulse();updateProgress();hideToolbar(true);section=key;
    activeCard='';flipped=false;notice.hidden=true;renderHub();
    window.workPages.show(key,hub);
  }
  function renderHub(keepPosition=false) {
    if(!state)return;
    const pos=keepPosition?main.scrollTop:0;
    main.replaceChildren();
    if(section==='notes')showNotes();
    if(section==='stats')showStats();
    if(section==='review')showReview();
    main.scrollTop=pos;
  }
  function empty(glyph,head,description) {
    return el('section','st-empty',icon(glyph),el('h3','',head),el('p','',description));
  }
  function select(label,options,selected,onChange) {
    const node=el('select','st-select');node.setAttribute('aria-label',label);
    for(const [value,text] of Object.entries(options))node.add(new Option(text,value));
    node.value=selected;node.onchange=()=>onChange(node.value);return node;
  }
  function paged(node,items,row,perPage=40) {
    let count=0;
    const more=btn('显示更多','add',append,'st-btn st-more');
    function append(){
      more.remove();
      const frag=document.createDocumentFragment();
      for(const item of items.slice(count,count+perPage))frag.append(row(item));
      count+=perPage;node.append(frag);
      if(count<items.length)node.append(more);
    }
    append();
  }
  function noteEntry(m) {
    const missing=!known(m.path);
    const status=missing?'源文件已移除':m.path!==activePath?'':!ranges.has(m.id)?'未能定位':changedText.has(m.id)?'原文已变':'';
    const source=el('div','st-source',el('span','',title(m.path)),el('small','',m.path));
    source.title=m.path;
    const info=el('div','st-entry-info',source,status?el('span','st-problem',status):null,el('time','',stamp(m.created)));
    const quote=el('blockquote','st-quote',el('span','',m.quote));quote.dataset.color=m.color;
    const goto=el('button','st-jump',quote);goto.title=missing?'原文已移除':'定位至原文';goto.disabled=missing;
    goto.onclick=()=>jump(m.path,m);
    const operations=el('div','st-operations',
      btn(m.card?'编辑卡片':'生成卡片','review',()=>{
        if(m.card)editMark(m,true);
        else{commit({...m,card:cardFor(m)});notify('已加入复习，可在「复习」中查看。');}
      },'st-btn st-card-add'),
      btn('编辑','notes',()=>editMark(m),'st-btn st-edit'));
    const comment=m.comment?el('p','st-comment',m.comment):null;
    const item=el('section','st-entry',info,goto,comment,operations);
    item.dataset.mark=m.id;return item;
  }
  function showNotes() {
    const find=el('input');find.type='text';find.placeholder='搜索摘录、批注、笔记名';find.value=query;
    find.setAttribute('aria-label','搜索划线与批注');find.id='studySearch';
    const scope=select('范围',{all:'全部摘录',here:'当前文章',comments:'有批注',cards:'已制卡',unmade:'未制卡',bookmarks:'段落书签'},type,v=>{type=v;refresh();});
    const color=select('划线颜色',{all:'所有颜色',...colors},filter,v=>{filter=v;refresh();});
    const exportButton=btn('导出 Markdown','export',()=>exportNotes(matches));
    exportButton.id='studyExport';
    const line=el('div','st-filters',el('label','st-search',icon('search'),find),scope,color,exportButton);
    const caption=el('div','st-caption'),list=el('div','st-list');
    let matches=[];
    function refresh() {
      const q=query.trim().toLocaleLowerCase();
      matches=state.marks.filter(m=>(filter==='all'||filter===m.color)
        &&(type==='all'||type==='here'&&m.path===activePath||type==='comments'&&m.comment||
          type==='cards'&&m.card||type==='unmade'&&!m.card||type==='bookmarks'&&m.style==='bookmark')
        &&(!q||[m.path,title(m.path),m.quote,m.comment,m.group,m.tags].some(s=>typeof s==='string'&&s.toLocaleLowerCase().includes(q))));
      caption.textContent=matches.length+' 条划线，来自 '+new Set(matches.map(m=>m.path)).size+' 篇笔记';
      exportButton.disabled=!matches.length;list.replaceChildren();
      if(!matches.length)list.append(state.marks.length?
        empty('search','没有符合条件的摘录','试试其他关键词、颜色或范围。'):
        empty('notes','先在正文中选取一段文字','选择颜色即可划线，也可以写批注或制作复习卡片。'));
      else paged(list,matches,noteEntry);
    }
    find.oninput=()=>{query=find.value;refresh();};
    const learn=btn('摘录集与复习计划','book',()=>window.learn.open());
    learn.id='learnOpen';const summary=el('div','learn-summary',caption,learn);
    main.append(line,summary,list);refresh();
  }
  function asMarkdown(items) {
    const literal=value=>String(value).replace(/[\\`*_~[\]<>|!#]/g,'\\$&');
    const quote=value=>literal(value).split(/\r?\n/).map(s=>'> '+s).join('\n');
    const byPath=new Map();
    for(const m of items){
      if(!byPath.has(m.path))byPath.set(m.path,[]);
      byPath.get(m.path).push(m);
    }
    const lines=['# '+literal(vault.name)+' · 阅读摘录','',today()+' · '+byPath.size+' 篇笔记 · '+items.length+' 条划线',''];
    for(const [path,marks] of byPath){
      const ref=path.replace(/\.md$/i,'');
      lines.push('## '+literal(title(path)),'',/[\[\]#|<>]/.test(ref)?literal(path):'[['+ref+']]','');
      for(const mark of marks.sort((a,b)=>a.start-b.start)){
        lines.push('### '+colors[mark.color]+(mark.page?' · 第 '+mark.page+' 页':'')+' · '+stamp(mark.created),'',quote(mark.quote),'');
        if(mark.comment)lines.push('**批注**','',quote(mark.comment),'');
        if(mark.card)lines.push('**复习问题**','',quote(mark.card.front),'','**答案**','',quote(mark.card.back),'');
      }
    }
    return lines.join('\n');
  }
  async function exportNotes(items) {
    if(!items.length)return;
    try {
      const saved=await window.api('export',{text:asMarkdown(items)});
      if(saved)notify('已导出 '+items.length+' 条摘录。');
    }catch(e){notify(e.message||'导出失败。');}
  }

  // Statistics use local calendar dates. Totals survive pruning of old sessions.
  function meter(value) {
    const bar=el('i');bar.style.width=percent(value);
    const track=el('span','st-meter',bar);track.title=percent(value);return track;
  }
  function metric(label,value,sub) {
    return el('div','st-metric',el('span','',label),el('strong','',value),el('small','',sub));
  }
  function heatmap() {
    const now=new Date(),weeks=27;
    const offset=(now.getDay()+6)%7+(weeks-1)*7;
    const cells=el('div','st-cells'),months=el('div','st-months');
    const detail=el('div','st-calendar-detail');detail.setAttribute('aria-live','polite');
    const axis=el('div','st-weekdays',...['一','','三','','五','','日'].map(s=>el('span','',s)));
    const grid=el('div','st-calendar',months,axis,cells);grid.id='studyHeatmap';
    grid.style.setProperty('--st-weeks',String(weeks));
    function choose(cell) {
      const old=cells.querySelector('[aria-pressed=true]');
      if(old){old.setAttribute('aria-pressed','false');old.tabIndex=-1;}
      cell.setAttribute('aria-pressed','true');cell.tabIndex=0;detail.textContent=cell.title;
    }
    for(let i=0;i<=offset;i++){
      const date=new Date(dayShift(+now,i-offset)),key=day(date),d=state.days[key];
      if(i%7===0)months.append(el('span','',date.getDate()<=7||i===0&&date.getDate()<24?date.getMonth()+1+'月':''));
      const ms=d?.ms||0,cell=el('button','st-cell');
      cell.dataset.level=ms>=30*minutes?'4':ms>=15*minutes?'3':ms>=5*minutes?'2':ms>0?'1':'0';
      cell.title=key+' · '+elapsed(ms)+' · '+(d?.articles||0)+' 篇 · 复习 '+(d?.reviewed||0)+' 次';
      cell.setAttribute('aria-label',cell.title);cell.tabIndex=-1;
      cell.onclick=()=>choose(cell);
      cell.onkeydown=e=>{
        const delta={ArrowLeft:-7,ArrowRight:7,ArrowUp:-1,ArrowDown:1}[e.key];if(!delta)return;
        e.preventDefault();const next=cells.children[bounded(i+delta,0,offset)];choose(next);next.focus();
      };
      cells.append(cell);
      if(i===offset)choose(cell);
    }
    const legend=el('span','st-legend','少');
    for(let i=0;i<5;i++){const s=el('span','st-cell');s.dataset.level=i;legend.append(s);}
    legend.append('多');
    return el('section','st-heatmap',el('div','st-row',el('h3','','近半年阅读时长'),legend),grid,detail);
  }
  function folderRows() {
    const folders=new Map();
    for(const [path] of files) {
      const folder=path.includes('/')?path.split('/')[0]:'';
      if(!folders.has(folder))folders.set(folder,{folder,count:0,read:0,ms:0});
      const f=folders.get(folder);f.count++;
      const progress=state.activity[path];
      if(progress){f.read++;f.ms+=progress.ms;}
    }
    return [...folders.values()].sort((a,b)=>b.ms-a.ms||b.read-a.read);
  }
  function readingRow(path,details,ratio) {
    const go=el('button','st-reading-row',icon('book'),
      el('span','st-source',el('span','',title(path)),el('small','',path)),
      el('span','st-history-data',details));
    go.title=path;go.disabled=!known(path);go.onclick=()=>jump(path);
    if(Number.isFinite(ratio))go.append(el('span','st-progress',meter(ratio),percent(ratio)));
    else go.append(icon('right'));
    return go;
  }
  function recall() {
    const now=Date.now(),intervals=[1,3,7,14,30,60];
    return Object.entries(state.activity)
      .filter(([path,item])=>known(path)&&item.last&&item.last<now)
      .map(([path,item])=>{
        const after=intervals[bounded((item.visits||1)-1,0,intervals.length-1)];
        const due=dayShift(item.last,after);
        return {path,due,after,last:item.last};
      }).filter(x=>x.due<=now).sort((a,b)=>a.due-b.due);
  }
  function showStats() {
    const todayData=state.days[today()]||{},days=Object.values(state.days);
    const total=days.reduce((sum,d)=>sum+(d.ms||0),0);
    const seen=Object.entries(state.activity).filter(([path])=>known(path)).sort((a,b)=>b[1].last-a[1].last);
    const finished=seen.filter(([,item])=>item.progress>=.98).length;
    const fraction=files.size?seen.length/files.size:0;
    const metrics=el('section','st-summary',
      metric('今日阅读',elapsed(todayData.ms||0),'打开 '+(todayData.articles||0)+' 篇'),
      metric('累计阅读',elapsed(total),'共 '+days.filter(d=>d.ms>0).length+' 天'),
      metric('已读篇数',seen.length+' 篇','占全库 '+percent(fraction)),
      metric('读至末尾',finished+' 篇','划线 '+state.marks.length+' 条'));
    main.append(metrics,heatmap());
    const tabBar=el('nav','st-stat-tabs'),rows=el('div','st-data-list'),hint=el('p','st-caption');
    const choose=key=>{
      statTab=key;
      for(const button of tabBar.children)button.setAttribute('aria-pressed',String(button.dataset.view===key));
      rows.replaceChildren();
      if(key==='trail'){
        hint.textContent='显示最近 1,200 次打开记录。仅统计前台阅读时间，静置 2 分钟后暂停。';
        paged(rows,state.trail,e=>readingRow(e.path,stamp(e.start)+' · '+elapsed(e.ms)));
      }else if(key==='folders'){
        hint.textContent='按首级文件夹统计时长和已打开的篇数。';
        paged(rows,folderRows(),f=>el('div','st-reading-row',icon('folder'),el('span','st-source',el('span','',f.folder||'根目录')),
          el('span','st-history-data',elapsed(f.ms)),el('span','st-progress',meter(f.read/f.count),f.read+' / '+f.count)));
      }else if(key==='progress'){
        hint.textContent='显示每篇笔记读到的最远位置。达到 98% 计为读至末尾。';
        paged(rows,seen,([path,item])=>readingRow(path,elapsed(item.ms)+' · '+item.visits+' 次',item.progress));
      }else{
        hint.textContent='按上次阅读时间和打开次数安排回访，依次间隔 1、3、7、14、30、60 天。';
        paged(rows,recall(),m=>readingRow(m.path,'上次阅读 '+day(m.last)+' · 间隔 '+m.after+' 天'));
      }
      if(!rows.children.length)rows.append(empty(key==='recall'?'repeat':'book',key==='recall'?'今天没有待回顾的文章':'还没有阅读记录',
        key==='recall'?'达到回访间隔后，文章会在这里出现。':'打开一篇笔记后即可查看。'));
    };
    for(const [key,label] of Object.entries({trail:'阅读轨迹',folders:'文件夹',progress:'阅读进度',recall:'遗忘回顾'})){
      const b=btn(label,null,()=>choose(key),'st-tab');b.dataset.view=key;tabBar.append(b);
    }
    choose(statTab);main.append(tabBar,hint,rows);
  }

  // Deterministic per-day reading picks and an explicit, local spaced-repetition queue.
  function recommendation() {
    const date=today(),previous=state.recommendation;
    if(previous?.date===date&&previous.paths?.length&&previous.paths.every(known))return previous.paths;
    function key(path){
      let hash=17;
      for(const ch of date+path)hash=Math.imul(hash^ch.codePointAt(0),16777619)>>>0;
      return hash;
    }
    // Retain only three best candidates rather than sorting the entire vault.
    const recommended=recall().find(r=>r.path!==activePath)?.path;
    const picks=[];
    for(const p of files.keys()){
      if(p===activePath||p===recommended)continue;
      const priority=(state.activity[p]?0x100000000:0)+key(p);
      if(picks.length===3&&priority>=picks[2].priority)continue;
      picks.push({p,priority});picks.sort((a,b)=>a.priority-b.priority);if(picks.length>3)picks.pop();
    }
    const paths=picks.map(item=>item.p);
    if(recommended)paths.unshift(recommended);
    if(paths.length>3)paths.length=3;
    if(!paths.length&&known(activePath))paths.push(activePath);
    state.recommendation={date,paths};save(false);return paths;
  }
  function randomArticle() {
    const pool=[...files.keys()].filter(path=>path!==activePath);
    if(pool.length)jump(pool[Math.floor(Math.random()*pool.length)]);
    else notify('当前笔记库没有其他文章。');
  }
  const grades={again:'忘记',hard:'困难',good:'记得',easy:'轻松'};
  const schedule=(card,rating,now)=>practice.schedule(card,rating,now,vault);
  let undo=null;
  function grade(mark,rating) {
    const now=Date.now(),card=mark.card,next=schedule(card,rating,now);
    undo={mark,card,day:day(now)};
    mark.card={...card,fsrs:next.fsrs,due:next.due,last:now,
      reversed:card.kind==='reverse'&&rating!=='again'?!card.reversed:card.reversed,attempts:(card.attempts||0)+1,
      reviews:[...(Array.isArray(card.reviews)?card.reviews:[]).slice(-99),{at:now,rating}],
      lapses:(card.lapses||0)+(rating==='again'?1:0)};
    daily(undo.day).reviewed++;activeCard='';flipped=false;save();renderHub();
    $('studyReveal')?.focus({preventScroll:true});
  }
  function undoGrade(){
    if(!undo||!state.marks.includes(undo.mark))return;
    undo.mark.card=undo.card;daily(undo.day).reviewed=Math.max(0,daily(undo.day).reviewed-1);
    activeCard=undo.mark.id;flipped=true;undo=null;save();renderHub();
  }
  function flashcard(mark) {
    const card=mark.card;
    const source=btn(title(mark.path),'arrow',()=>jump(mark.path,mark),'st-btn st-origin');
    source.title=mark.path;
    const face=practice.face(card,flipped);
    const cardBox=el('section','st-flash',
      el('div','st-row',source,tool('编辑卡片','notes',()=>editMark(mark,true))),
      face.text);
    if(!flipped){
      const revealButton=btn('显示答案',null,()=>{
        flipped=true;renderHub(true);main.querySelector('[data-rating=good]')?.focus({preventScroll:true});
      },'st-btn st-primary');
      revealButton.id='studyReveal';cardBox.append(el('div','st-reveal',revealButton));
    }else{
      const row=el('div','st-ratings');
      for(const [key,label] of Object.entries(grades)){
        const b=btn(label,null,()=>grade(mark,key),'st-rate');
        b.dataset.rating=key;b.append(el('small','',schedule(card,key,Date.now()).label));row.append(b);
      }
      cardBox.append(el('div','st-answer',face.answer),row);
    }
    return cardBox;
  }
  function showReview() {
    const selected=practice.filter(state.marks.filter(m=>m.card),()=>{activeCard='';flipped=false;renderHub()});
    const cards=selected.cards.sort((a,b)=>a.card.due-b.card.due);
    const now=Date.now(),due=cards.filter(m=>m.card.due<=now);
    const active=cards.find(m=>m.id===activeCard)||due[0];
    const top=el('div','st-row st-review-top',el('h2','','待复习 '+due.length+' 张'),
      selected.select,el('span','st-detail','今日 '+(state.days[today()]?.reviewed||0)+' / '+practice.goal(vault)+' 次'),
      btn('学习计划','calendar',()=>practice.open()));
    if(undo&&cards.includes(undo.mark))top.append(btn('撤销上次评分','back',undoGrade));
    main.append(top);
    if(active)main.append(flashcard(active));
    else{
      const blank=empty(cards.length?'check':'review',cards.length?'本轮复习已完成':'从划线开始复习',
        cards.length?'下一张将在 '+stamp(cards[0].card.due)+' 到期。':'在正文中选取文字并点击「制卡」，也可以用已有的划线生成卡片。');
      if(state.marks.some(m=>!m.card))blank.append(btn('从划线生成卡片','add',()=>{query='';type='unmade';filter='all';open('notes');}));
      main.append(blank);
    }
    const heading=el('div','st-row st-subhead',el('h3','','每日推荐'),btn('随机一篇','shuffle',randomArticle));
    const picks=el('div','st-data-list');
    for(const path of recommendation()){
      const item=state.activity[path];
      picks.append(readingRow(path,item?'上次阅读 '+day(item.last):'尚未阅读'));
    }
    main.append(heading,picks);
    if(cards.length){
      const heading=el('div','st-row st-subhead',el('h3','','全部卡片 · '+cards.length),
        el('span','st-detail','依下次复习时间排序'));
      const rows=el('div','st-data-list');
      paged(rows,cards,m=>{
        const preview=el('button','st-reading-row',icon('review'),
          el('span','st-source',el('span','',m.card.front),el('small','',title(m.path))),
          el('span','st-history-data',m.card.due<=now?'待复习':stamp(m.card.due)));
        preview.onclick=()=>{activeCard=m.id;flipped=false;renderHub();};
        preview.title='打开卡片';
        return el('div','st-row',preview,tool('编辑卡片','notes',()=>editMark(m,true)));
      });
      main.append(heading,rows);
    }
    const waiting=cards.find(m=>m.card.due>now);
    if(waiting){
      clearTimeout(reviewTimer);
      reviewTimer=setTimeout(()=>{
        if(hub.isConnected&&section==='review'&&!edit.open&&!flipped)renderHub(true);
      },Math.min(86_400_000,waiting.card.due-now+100));
    }
  }
  let reviewTimer=0;

  function reset(clear=false) {
    if(!clear){pulse();flush();}
    clearTimeout(saveTimer);clearTimeout(reviewTimer);saveTimer=reviewTimer=0;
    dirty=false;pdfPending=pending=undo=reattach=session=model=null;
    query=activePath=activeCard='';filter=type='all';statTab='trail';flipped=false;
    state=vault=baseline=null;files.clear();clearRanges();hideToolbar();
    if(hub.isConnected)window.workPages.close();if(edit.open)edit.close();
    main.replaceChildren();toolbar.replaceChildren();edit.replaceChildren();
  }
  function bind() {
    const next=window.reader?.vault;
    if(!next)return;
    if(next!==vault){
      reset();vault=next;Object.assign(colors,defaults,vault.shelf?.tones);state=initialize(vault.study);vault.study=state;baseline=structuredClone(state);
    }
    files=new Map((vault.files||[]).map(n=>[n.path,n]));
  }
  window.addEventListener('readerVault',bind);
  window.addEventListener('readerClose',e=>reset(!!e.detail?.clear));
  window.addEventListener('readerNote',()=>{
    if(window.reader?.vault!==vault)bind();
    hideToolbar();model=null;
    const path=current();
    if(!path||!state){activePath='';session=null;clearRanges();return;}
    if(reattach&&reattach.path!==path)reattach=null;
    visit(path);paint();
    if(pending&&pending.mark.path===path&&pending.until>Date.now()){
      const mark=pending.mark;pending=null;
      requestAnimationFrame(()=>{if(current()===path)reveal(mark);});
    }else pending=null;
  });
  window.addEventListener('vaultUpdated',e=>{
    if(!state||!Array.isArray(e.detail?.files)||e.detail.root&&e.detail.root!==vault.root)return;
    files=new Map(e.detail.files.map(n=>[n.path,n]));
    if(!known(activePath)){activePath='';session=null;model=null;clearRanges();hideToolbar();}
    if(hub.isConnected)renderHub(true);
  });
  async function mergeArchive(source,added,known){
    const boundedNumber=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<1e15?n:0;
    const incoming=initialize(source);
    for(const mark of incoming.marks){
      if(!added.includes(mark)||state.marks.some(m=>m.id===mark.id))continue;
      if(!/^[\w-]{1,100}$/.test(mark.id)||typeof mark.comment!=='string'||!Number.isInteger(mark.start))continue;
      if(mark.card&&(typeof mark.card.front!=='string'||typeof mark.card.back!=='string'||!Number.isFinite(mark.card.due)))continue;
      state.marks.push(mark);
    }
    for(const [path,item] of Object.entries(incoming.activity)){
      if(!known.has(path)||!item)continue;
      const row=state.activity[path]??={ms:0,last:0,progress:0,visits:0};
      for(const k of ['ms','last','progress','visits'])row[k]=Math.max(row[k]||0,boundedNumber(item[k]));
    }
    for(const [key,item] of Object.entries(incoming.days)){
      if(!/^\d{4}-\d\d-\d\d$/.test(key)||!item)continue;
      const row=daily(key);
      for(const k of ['ms','articles','reviewed'])row[k]=Math.max(row[k]||0,boundedNumber(item[k]));
    }
    const ids=new Set(state.trail.map(t=>t.sessionId||t.path+'-'+t.start));
    for(const item of incoming.trail){
      if(!item||!known.has(item.path)||!Number.isSafeInteger(item.start))continue;
      const id=item.sessionId||item.path+'-'+item.start;
      if(ids.has(id))continue;ids.add(id);
      state.trail.push({path:item.path,start:item.start,end:boundedNumber(item.end),ms:boundedNumber(item.ms),sessionId:String(id)});
    }
    state.trail.sort((a,b)=>b.start-a.start);state.trail=state.trail.slice(0,1200);
    save();paint();
  }
  function categorize(ids,group){
    for(const m of state.marks)if(ids.has(m.id)){m.group=group;m.updated=Date.now()}
    save();
  }
  function rename(map){
    const dest=p=>Object.hasOwn(map,p)?map[p]:p;
    for(const s of [state,baseline]){
      if(!s)continue;
      for(const item of [...s.marks,...s.trail])item.path=dest(item.path);
      if(s.recommendation?.paths)s.recommendation.paths=s.recommendation.paths.map(dest);
      for(const [a,b] of Object.entries(map))if(Object.hasOwn(s.activity,a)){
        s.activity[b]=s.activity[a];delete s.activity[a];
      }
    }
    activePath=dest(activePath);
  }
  window.study={open,flush,mergeArchive,categorize,rename,colors,defaults,jump};
  if(window.reader?.vault)bind();
})();
