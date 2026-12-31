'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const all = (sel, root=document) => [...root.querySelectorAll(sel)];
  const on = (id, fn) => $(id).addEventListener('click',fn);
  const el = (tag, cls, text) => {
    const node=document.createElement(tag);
    if(cls) node.className=cls;
    if(text!=null) node.textContent=text;
    return node;
  };
  const shapes = {
    command:'M3 5h18v14H3ZM7 9l3 3-3 3m6 0h4',
    tune:'M4 6h5m4 0h7M4 12h10m4 0h2M4 18h3m4 0h9M9 4h4v4H9Zm5 6h4v4h-4Zm-7 6h4v4H7Z',
    copy:'M8 8h12v13H8zM4 16V3h12',
    window:'M4 16H3V4h13v2M8 9h13v11H8ZM12 14h5m-2.5-2.5v5',
    pin:'m15 3 6 6-3 1-4 5-1 4-8-8 4-1 5-4ZM9 15l-6 6',
    network:'M5 11a3 3 0 1 0 0 6 3 3 0 1 0 0-6ZM14 3a3 3 0 1 0 0 6 3 3 0 1 0 0-6ZM18 15a3 3 0 1 0 0 6 3 3 0 1 0 0-6ZM7 12l5-4m3 1 2 6m-9 0 7 3',
    local:'M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6ZM12 3v6m0 6v6M3 7l6 4m6 2 6 4M3 17l6-4m6-2 6-4',
    pen:'M4 17 17 4q1-1 2 0l2 2q1 1 0 2L8 21H4ZM14 7l4 4M13 21h8',
    review:'M4 9l11-5 6 13-11 5ZM4 5l9-4M8 11l6-3M10 15l4-2',
    stats:'M4 20V9h3v11zM11 20V4h3v16zM18 20v-8h3v8Z',
    layers:'M3 8 12 3 21 8 12 13ZM3 12l9 5 9-5M3 16l9 5 9-5',
    style:'M5 8V4h14v4M12 4v16m-4 0h8',exit:'M10 4H4v16h6m-2-8h13m-5-5 5 5-5 5',
    more:'M5 11a1 1 0 1 0 0 2 1 1 0 1 0 0-2M12 11a1 1 0 1 0 0 2 1 1 0 1 0 0-2M19 11a1 1 0 1 0 0 2 1 1 0 1 0 0-2',
    image:'M3 4h18v16H3ZM3 17l6-6 5 5 3-3 4 4M15 7a1.5 1.5 0 1 0 0 3 1.5 1.5 0 1 0 0-3',
    sort:'M7 4v16m-4-4 4 4 4-4M12 5h9m-9 5h6m-6 5h3',
    masonry:'M4 4h6v9H4ZM4 17h6v3H4ZM14 4h6v3h-6ZM14 11h6v9h-6Z',
    grid:'M4 4h6v6H4ZM4 14h6v6H4ZM14 4h6v6h-6ZM14 14h6v6h-6Z',
    prev:'M6 5v14M18 5l-9 7 9 7Z',next:'M18 5v14M6 5l9 7-9 7Z',left:'m15 5-7 7 7 7',
    pause:'M8 5v14m8-14v14',play:'M7 4v16l12-8Z',
    settings:'M10 2h4l.7 2.8 2.1 1.1 2.7-.7 2 3.5-2 2v2.6l2 2-2 3.5-2.7-.7-2.1 1.1L14 22h-4l-.7-2.8-2.1-1.1-2.7.7-2-3.5 2-2v-2.6l-2-2 2-3.5 2.7.7 2.1-1.1ZM15.4 12a3.4 3.4 0 1 1-6.8 0 3.4 3.4 0 1 1 6.8 0',
    folderOpen:'M3 18V6q0-2 2-2h4l2 2h8q2 0 2 2M3 19l3-9h16l-3 9q0 1-2 1H5q-2 0-2-2',
    folder:'M2 6q0-2 2-2h5l2 2h9q2 0 2 2v10q0 2-2 2H4q-2 0-2-2Z',
    book:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1Z M12 6v14',
    lock:'M7 10V7a5 5 0 1 1 10 0v3M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2ZM12 14v3',
    keyboard:'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM6 9h.2M10 9h.2M14 9h.2M18 9h.2M6 12h.2M10 12h.2M14 12h.2M18 12h.2M8 15h8',
    panel:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM9 3v18',
    back:'M19 12H5m7-7-7 7 7 7',forward:'M5 12h14m-7-7 7 7-7 7',
    bookmark:'M5 5q0-2 2-2h10q2 0 2 2v16l-7-4-7 4Z',
    search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
    find:'M12 3H5Q3 3 3 5v14q0 2 2 2h10q2 0 2-2v-2M16 3l4 4M7 8h4M7 12h2M19 11a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Zm-1 2.5L22 18',
    expand:'M3 9V4h5M16 4h5v5M21 15v5h-5M8 20H3v-5',
    collapse:'M9 3v6H3M15 3v6h6M3 15h6v6M15 21v-6h6',
    library:'M4 4v16M9 4v16M13 5l5-1 3.5 15-5 1Z',
    fold:'M6 4l6 5 6-5M6 20l6-5 6 5',
    up:'m6 15 6-6 6 6',down:'m6 9 6 6 6-6',right:'m9 5 7 7-7 7',
    x:'M6 6l12 12M18 6 6 18',plus:'M5 12h14M12 5v14',minus:'M5 12h14',
    list:'M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11',
    link:'M9 15l6-6m-4-2 2.6-2.6a4.3 4.3 0 0 1 6 6L17 13m-4 4-2.6 2.6a4.3 4.3 0 0 1-6-6L7 11',
    file:'M14 3H6Q4 3 4 5v14q0 2 2 2h12q2 0 2-2V9ZM14 3v6h6M8 13h8M8 17h5',
    history:'M3 12a9 9 0 1 1 2 6M2 6v6h6M12 7v5l3 2'
  };
  function icon(name) {
    const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg');
    svg.setAttribute('class','glyph');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
    const path=document.createElementNS(ns,'path');
    path.setAttribute('d',shapes[name]);svg.append(path);return svg;
  }
  all('[data-icon]').forEach(n=>n.prepend(icon(n.dataset.icon)));
  const scroller=$('scroller'), article=$('content'), tree=$('tree');
  const themes={light:'纸白',warm:'暖纸',sage:'森林',rose:'藕粉',ink:'水墨',academic:'学术',midnight:'夜蓝',dark:'纯黑'};
  for(const box of all('.choices.themes'))for(const [key,title] of Object.entries(themes)){
    const button=el('button','',title);button.dataset.value=key;button.setAttribute('aria-label',title);box.append(button);
  }
  const styleDefaults={theme:'light',font:'sans',customFont:'',size:18,line:1.85,width:720,margin:40,paragraph:1,layout:'scroll',turn:'slide',speed:4};
  const defaults={...styleDefaults,resume:true,preview:true,left:true,right:true,restoreTabs:true,reduceMotion:false,quietTools:false,leftWidth:0,rightWidth:0};
  const bounded=(x,a,b)=>Math.min(b,Math.max(a,x));
  let prefs={...defaults}, vault=null, current=null, recent=[], files=new Map();
  let opened=new Set(), back=[], forward=[], tab='files', loading=false, noteId=0;
  let overlay='', focusMode=false, saveTimer, toastTimer, readingFrame, restore=null;
  let positionDirty=false, searchTimer, previewTimer, previewId=0, searchId=0;
  let headings=[], activeHeading=-1, results=[], resultIndex=-1;
  let treeRoot, treeRows=[], treeWindow='', treeSpace, treeFrame;
  const isModal=()=>document.querySelector('dialog[open]');
  function toast(message) {
    clearTimeout(toastTimer);$('toast').textContent=String(message);$('toast').hidden=false;
    toastTimer=setTimeout(()=>$('toast').hidden=true,3400);
  }
  const report=e=>toast(e?.message || '操作未完成，请重试。');
  function save(fields){return window.api('save',fields).catch(report)}
  const emit=(event,detail={})=>window.dispatchEvent(new CustomEvent(event,{detail}));
  function reveal(target){
    if(!target)return;
    if(shelf.isActive()&&current)showReader();
    restore=null;
    if(target instanceof Range){
      const parent=target.startContainer.parentElement;
      for(let p=parent;p&&p!==article;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
      const rect=target.getBoundingClientRect();
      if(!pager.reveal(rect))scroller.scrollTop+=rect.top-scroller.getBoundingClientRect().top-scroller.clientHeight*.32;
    }else jump(target);
  }
  const ui=window.reader={
    get vault(){return vault},get current(){return current},get prefs(){return prefs},get recent(){return recent},
    go,toast,openVault,save,present,icon,layout,updateStyle,fonts,openLink,reveal,hideStyle,bookmark:toggleBookmark,
    file:path=>files.get(path),
    folderNotes:path=>{
      let node=treeRoot;
      if(path)for(const name of path.split('/'))node=node?.folders.find(f=>f.label===name);
      return node?.notes||[];
    },
    progress:()=>visibleProgress(),shelfVisible:()=>!$('home').hidden,scrolled:scrollUpdate,
    navigate:(path,opts)=>navigate(path,opts).catch(report),
    interrupt:()=>{restore=null;hidePreview()},
    afterMeasure:()=>{applyRestore();scheduleReading()}
  };
  const shelf=window.createShelf(ui),pager=window.createReading(ui),stack=window.createStack(ui);
  const studio=window.createStudio(ui);

  const desktop=window.desktop=window.createDesktop(ui,{
    loading:()=>loading,file:path=>files.get(path),
    toggleShelf:()=>shelf.isActive()&&current?showReader():showShelf(),
    capture:()=>({position:snapshot(),back,forward,stack:stack.capture(),chapter:shelf.chapter()}),
    async switchTab(t,activate){
      dismiss();pager.stop();persistPosition();
      if(t.path)return navigate(t.path,{position:t.position,anchor:t.anchor,switchTab:t,activate});
      noteId++;back=[];forward=[];stack.disable();activate();
      empty('从书架选择一篇内容','按 Ctrl+K 搜索全库。');
      showShelf();
    }
  });
  const controls=window.createInterface(ui,{
    invoke,hideTools,stop:pager.stop,hidePreview,canRead:()=>!!current&&!shelf.isActive()&&!loading,
    goHome:()=>shelf.isActive()&&current?showReader():showShelf(),
    search:showSearch,fullscreen:()=>setFocus(!focusMode)
  });
  window.addEventListener('profileChanged',e=>{
    if(!vault||vault.root.toLowerCase()!==e.detail.root.toLowerCase())return;
    const change=e.detail.change;
    if(change.bookmarks){vault.bookmarks=change.bookmarks;navState();if(tab==='bookmarks')renderTree()}
    if(change.history){vault.history=change.history;if(tab==='history')renderTree()}
    if(change.coverPath!=null){
      if(change.coverValue)Object.defineProperty(vault.covers,change.coverPath,{value:change.coverValue,writable:true,configurable:true,enumerable:true});
      else delete vault.covers[change.coverPath];
    }
    if(shelf.isActive()&&(change.bookmarks||change.history||change.coverPath!=null))shelf.refresh(true);
  });
  function showShelf(){
    if(!vault||loading)return;
    $('toast').hidden=true;
    dismiss();if(focusMode)setFocus(false);
    pager.stop();persistPosition();shelf.show();
    $('home').hidden=false;$('reader').inert=true;
    document.body.classList.add('shelf-on');emit('shelfVisibility',{open:true});
  }
  function showReader(){
    if(window.workPages.active())window.workPages.close();
    $('home').hidden=true;$('reader').hidden=false;$('reader').inert=false;
    document.body.classList.remove('shelf-on');
    emit('shelfVisibility',{open:false});
  }
  function hideTools(){
    $('toolsMenu').hidden=true;
    $('readerTools').setAttribute('aria-expanded','false');$('libraryMenu').setAttribute('aria-expanded','false');
  }
  function tools(id){
    if(!$('toolsMenu').hidden){hideTools();return}
    hidePreview();hideStyle();
    const btn=$(id),menu=$('toolsMenu'),r=btn.getBoundingClientRect();
    btn.setAttribute('aria-expanded','true');menu.hidden=false;
    const shelfMenu=id==='libraryMenu';
    controls.overflow(shelfMenu);
    for(const cmd of all('[data-command]',menu)){
      if(cmd.id==='customActions')continue;
      cmd.hidden=shelfMenu&&['stack','style','local','explore'].includes(cmd.dataset.command);
    }
    menu.style.right=Math.max(10,innerWidth-r.right)+'px';
    menu.style.top=Math.max(8,Math.min(r.bottom+4,innerHeight-menu.offsetHeight-10))+'px';
  }
  function invoke(cmd){
    hideTools();
    if(cmd==='learning')window.learn.open();
    else if(cmd==='explore')window.explore.open();
    else if(cmd==='collection')window.collection.show();
    else if(cmd==='palette')controls.palette();
    else if(cmd==='toolbar')controls.customize();
    else if(cmd==='bind')window.library.bind(shelf.directory());
    else if(cmd==='atlas')window.atlas().catch(report);
    else if(cmd==='records')window.records();
    else if(cmd==='studio')studio.studio();
    else if(cmd==='commands')studio.commands();
    else if(cmd==='global'||cmd==='local')window.graph.open(cmd);
    else if(['notes','stats','review'].includes(cmd))window.study.open(cmd);
    else if(cmd==='leave')closeVault();
    else if(cmd==='settings')present('settingsBox');
    else if(cmd==='style')$('appearance').click();
    else if(cmd==='stack')stack.toggle();
  }
  for(const btn of all('[data-command]'))btn.onclick=()=>invoke(btn.dataset.command);
  for(const id of ['libraryMenu','readerTools'])on(id,()=>tools(id));
  on('graphGlobal',()=>invoke('global'));on('graphLocal',()=>invoke('local'));
  document.addEventListener('pointerdown',e=>{
    if(!e.target.closest('#toolsMenu,#readerTools,#libraryMenu'))hideTools();
  });

  function present(id) {
    pager.stop();hideTools();
    hidePreview();hideStyle();
    if(!$(id).open) $(id).showModal();
  }
  all('[data-close]').forEach(btn=>btn.onclick=()=>btn.closest('dialog').close());
  all('dialog.card').forEach(dialog=>dialog.addEventListener('click',e=>{
    if(e.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) dialog.close();
  }));
  function dismiss() {
    window.workPages.close();hideTools();
    all('dialog[open]').reverse().forEach(d=>d.close());
    hideStyle();hidePreview();closeFind();overlay='';layout();
  }

  // Typography and pagination are persisted as user preferences outside the vault.
  let fontListRequested=false,settingsTimer;
  const rangeFields=all('[data-option]');
  function usePrefs(raw={}) {
    prefs={...defaults};
    for(const key of ['threads','cacheMiB'])if(Number.isInteger(raw[key]))prefs[key]=raw[key];
    prefs.toolbar=controls.validate(raw.toolbar);
    prefs.print=window.printStyle.clean(raw.print);
    for(const k of ['flow','keymap','shell','surfaces'])prefs[k]=raw[k]||{};
    prefs.editions=raw.editions||{};
    prefs.swatches=Array.isArray(raw.swatches)?raw.swatches:[];
    prefs.style=raw.style||'classic';prefs.pack=raw.pack||null;
    for(const side of ['leftWidth','rightWidth'])if(Number.isFinite(raw[side])&&raw[side])prefs[side]=bounded(raw[side],186,440);
    for(const k of ['resume','preview','left','right','quietTools','reduceMotion','restoreTabs'])if(typeof raw[k]==='boolean')prefs[k]=raw[k];
    for(const k of ['theme','font','layout','turn']) {
      if(all('[data-pref="'+k+'"] button').some(b=>b.dataset.value===raw[k]))prefs[k]=raw[k];
    }
    for(const field of rangeFields){
      const k=field.dataset.option;
      if(Number.isFinite(raw[k]))prefs[k]=bounded(raw[k],+field.min,+field.max);
    }
    if(Number.isFinite(raw.size))prefs.size=bounded(Math.round(raw.size),12,42);
    if(typeof raw.customFont==='string')prefs.customFont=raw.customFont.slice(0,96);
    applyStyle();layout();
  }
  async function fonts(){
    if(fontListRequested)return;
    fontListRequested=true;
    try{
      const names=await window.api('fonts');
      for(const name of names)$('availableFonts').append(new Option(name,name));
    }catch{/* Manual family input remains available. */}
  }
  function applyStyle() {
    const root=document.documentElement;
    root.dataset.theme=prefs.theme;root.dataset.font=prefs.font;
    root.dataset.dim=String(['dark','midnight'].includes(prefs.theme));
    for(const [key,unit] of Object.entries({size:'px',width:'px',line:'',margin:'px',paragraph:'em'}))
      root.style.setProperty('--'+(key==='line'?'lh':key),prefs[key]+unit);
    root.style.setProperty('--local-font',JSON.stringify(prefs.customFont||'Microsoft YaHei'));
    $('fontRow').hidden=prefs.font!=='custom';
    if(!$('fontRow').hidden)fonts();
    if(document.activeElement!==$('customFont'))$('customFont').value=prefs.customFont;
    $('fontSize').textContent=prefs.size+' px';
    $('larger').disabled=prefs.size>=42;$('smaller').disabled=prefs.size<=12;
    for(const group of all('[data-pref]'))for(const btn of all('button',group))
      btn.setAttribute('aria-pressed',String(prefs[group.dataset.pref])===btn.dataset.value);
    for(const field of rangeFields){
      const k=field.dataset.option;field.value=prefs[k];
      field.nextElementSibling.textContent=prefs[k]+({margin:' px',width:' px',speed:' 档',paragraph:' em'}[k]||'');
    }
    $('resume').checked=prefs.resume;$('previewToggle').checked=prefs.preview;
    window.printStyle.apply(prefs.print);
    if(current)pager.sync();
    pager.updateAuto();studio.apply();paperColor.apply(prefs);desktop.sync();controls.update();flow.apply();
  }
  function updateStyle(values,slow=false) {
    const fraction=progress();
    Object.assign(prefs,values);
    if(Object.hasOwn(values,'layout')||Object.hasOwn(values,'width')){overlay='';layout()}
    applyStyle();
    clearTimeout(settingsTimer);
    if(slow)settingsTimer=setTimeout(()=>save({settings:prefs}),170);
    else save({settings:prefs});
    if(current){restore=null;pager.position(fraction*maxScroll());updateReading();}
  }
  for(const field of rangeFields)field.oninput=()=>updateStyle({[field.dataset.option]:Number(field.value)},true);
  $('customFont').onchange=e=>updateStyle({customFont:e.target.value.trim()});
  for(const group of all('[data-pref]'))group.addEventListener('click',e=>{
    const btn=e.target.closest('button[data-value]');if(!btn)return;
    const key=group.dataset.pref;
    if(key==='theme')prefs.surfaces={};
    updateStyle({[key]:typeof defaults[key]==='number'?+btn.dataset.value:btn.dataset.value});
  });
  const changeSize=delta=>updateStyle({size:bounded(prefs.size+delta,12,42)});
  on('smaller',()=>changeSize(-1));on('larger',()=>changeSize(1));
  on('resetStyle',()=>updateStyle({...styleDefaults,surfaces:{},print:window.printStyle.clean()}));
  $('resume').onchange=e=>updateStyle({resume:e.target.checked});
  $('previewToggle').onchange=e=>updateStyle({preview:e.target.checked});
  function hideStyle(){$('stylePanel').hidden=true;$('appearance').setAttribute('aria-expanded','false')}
  on('appearance',()=>{
    if(!$('stylePanel').hidden)return hideStyle();
    pager.stop();closeFind();hidePreview();$('stylePanel').hidden=false;$('appearance').setAttribute('aria-expanded','true');
  });
  document.addEventListener('pointerdown',e=>{
    if(!e.target.closest('#stylePanel,#appearance'))hideStyle();
  });
  for(const id of ['settings','openSettings'])on(id,()=>present('settingsBox'));
  for(const id of ['settingsKeys','homeKeys','showKeys'])on(id,()=>present('keysBox'));
  on('clearRecords',()=>present('clearBox'));
  on('confirmClear',()=>closeVault(true));

  function layout(){
    const stacked=$('reader').classList.contains('stacked'),trail=$('workspace').classList.contains('wide-trail');
    const minPaper=stacked?936:prefs.layout==='double'?900:Math.min(760,Math.max(556,prefs.width*.8+48));
    const leftWidth=Math.min(.3*innerWidth,prefs.leftWidth||bounded(.19*innerWidth,228,280));
    const rightWidth=Math.min(.27*innerWidth,prefs.rightWidth||bounded(.17*innerWidth,204,258));
    const custom=$('workspace').classList.contains('desk-active');
    const flyLeft=custom||trail||innerWidth<Math.max(820,minPaper+leftWidth);
    const flyRight=custom||trail||innerWidth<Math.max(1000,minPaper+rightWidth+(!flyLeft&&prefs.left?leftWidth:0));
    $('reader').classList.toggle('fly-left',flyLeft);$('reader').classList.toggle('fly-right',flyRight);
    if(overlay==='left'&&!flyLeft || overlay==='right'&&!flyRight)overlay='';
    const left=flyLeft?overlay==='left':prefs.left,right=flyRight?overlay==='right':prefs.right;
    $('reader').classList.toggle('hide-left',!left);$('reader').classList.toggle('hide-right',!right);
    $('toggleLeft').setAttribute('aria-pressed',left);$('toggleRight').setAttribute('aria-pressed',right);
    $('backdrop').hidden=!overlay;
    scheduleTree();scheduleReading();
  }
  function toggleSide(side) {
    if($('reader').classList.contains('fly-'+side))overlay=overlay===side?'':side;
    else {prefs[side]=!prefs[side];save({settings:prefs});}
    layout();
  }
  on('toggleLeft',()=>toggleSide('left'));on('toggleRight',()=>toggleSide('right'));
  on('backdrop',()=>{overlay='';layout()});
  window.addEventListener('resize',layout);
  async function setFocus(enabled) {
    focusMode=enabled;overlay='';hideStyle();hidePreview();
    document.body.classList.toggle('focus-mode',enabled);layout();
    try {await window.api('fullscreen',{enabled});} catch(e){report(e)}
  }
  on('focus',()=>setFocus(true));on('leaveFocus',()=>setFocus(false));

  let pendingScan=null;
  function showHome() {
    noteId++;current=vault=null;files.clear();opened.clear();back=[];forward=[];headings=[];
    treeRoot=treeSpace=null;treeRows=[];results=[];restore=null;positionDirty=false;
    for(const id of ['tree','content','outline','backlinks','breadcrumb','results','recentList','candidates'])$(id).replaceChildren();
    $('searchInput').value='';$('vaultName').textContent='';$('switchVault').title='切换笔记库';
    $('reader').hidden=true;$('home').hidden=false;desktop.reset(null);
    document.body.classList.add('shelf-on');shelf.reconcile();
    emit('shelfVisibility',{open:true});
  }
  function setLoading(busy) {
    loading=busy;
    $('home').inert=busy;
    $('reader').inert=busy||shelf.isActive();
  }
  async function closeVault(clear=false) {
    if(loading)return;
    setLoading(true);pager.stop();stack.disable();
    try{
      noteId++;
      if(clear){clearTimeout(saveTimer);clearTimeout(settingsTimer);positionDirty=false;}else persistPosition();
      dismiss();if(focusMode)await setFocus(false);
      emit('readerClose',{clear});
      await window.api(clear?'clear':'home');
      if(clear){recent=[];usePrefs();toast('已清除本机记录');}
      showHome();
    }catch(e){report(e);if(vault){emit('readerVault');if(current)emit('readerNote',current)}}
    finally{setLoading(false)}
  }
  async function openVault(root='',asShelf=false,launch=null) {
    if(loading)return;
    desktop.capture();desktop.persist();
    setLoading(true);pager.stop();pendingScan=null;
    dismiss();persistPosition();noteId++;
    const old=vault;
    $('busy').hidden=false;$('busy').querySelector('span').textContent='正在打开笔记库…';
    try {
      if(focusMode)await setFocus(false);
      if(old)emit('readerClose',{clear:false});
      const data=await window.api('open',{root});if(!data)return;
      recent=[{name:data.name,root:data.root},...recent.filter(r=>r.root!==data.root)].slice(0,10);
      stack.disable();
      vault=data;current=null;restore=null;positionDirty=false;opened.clear();back=[];forward=[];tab='files';
      $('reader').hidden=false;$('vaultName').textContent=data.name;$('switchVault').title=data.root+' · 切换笔记库';
      setFiles(data.files);layout();shelf.reconcile();emit('readerVault',data);
      const restored=desktop.reset(data,!asShelf&&!launch&&prefs.resume);
      const wanted=launch?.path||restored.path||data.lastPath;
      const path=files.has(wanted)?wanted:data.files[0]?.path;
      const beginShelf=asShelf||launch?.shelf||(!wanted&&root!==':demo:')||!path;
      if(!beginShelf&&restored.format!=null)vault.positions[':format:'+path]=restored.format;
      if(beginShelf){
        empty('从书架选择一篇内容',data.indexing?'正在建立本地索引。':'也可以用 Ctrl+K 搜索全库。');
        $('home').hidden=false;document.body.classList.add('shelf-on');emit('shelfVisibility',{open:true});return;
      }
      const position=Number.isFinite(launch?.ratio)?{ratio:launch.ratio}:restored.position;
      try {await navigate(path,{initial:true,position,anchor:launch?.anchor||''})}
      catch(e){showReader();empty('无法打开此文件',e.message)}
    }catch(e){report(e)}finally{
      $('busy').hidden=true;setLoading(false);
      if(old&&old===vault){emit('readerVault',vault);if(current)emit('readerNote',current)}
      if(current&&!shelf.isActive())scroller.focus({preventScroll:true});
      if(pendingScan){const scan=pendingScan;pendingScan=null;applyScan(scan)}
    }
  }
  function empty(title,message) {
    current=null;restore=null;headings=[];positionDirty=false;
    $('empty').hidden=false;article.hidden=true;
    $('empty').querySelector('h2').textContent=title;$('empty').querySelector('p').textContent=message;
    for(const id of ['content','outline','backlinks','breadcrumb'])$(id).replaceChildren();
    $('linkCount').textContent='0';$('readingTime').textContent='';
    navState();renderTree();updateReading();shelf.syncChapter();emit('readerNote',null);
  }
  on('openVault',()=>openVault());on('openDemo',()=>openVault(':demo:'));
  for(const id of ['goHome','switchVault','emptyHome'])on(id,showShelf);
  on('shelfSearch',showSearch);
  window.addEventListener('openRoot',e=>openVault(e.detail?.root || ''));
  window.addEventListener('pageError',e=>toast(e.detail.message));
  window.addEventListener('indexProgress',e=>{
    const status='正在索引 · '+e.detail.count+' 篇';
    $('busy').querySelector('span').textContent=status;
    if(vault?.indexing){$('count').textContent=status;$('shelfIndex').textContent=status}
  });

  // A virtualized tree keeps even large, flat vaults responsive.
  const collator=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'});
  function folder(path,label){return {path,label,folders:new Map(),notes:[]}}
  function setFiles(entries) {
    vault.files=entries;files=new Map(entries.map(n=>[n.path,n]));treeRoot=folder('','');
    for(const item of entries){
      const parts=item.path.split('/');parts.pop();
      let node=treeRoot;
      for(const name of parts) {
        if(!node.folders.has(name))node.folders.set(name,folder((node.path?node.path+'/':'')+name,name));
        node=node.folders.get(name);
      }
      node.notes.push(item);
    }
    const sort=node=>{
      node.folders=[...node.folders.values()].sort((a,b)=>collator.compare(a.label,b.label));
      node.notes.sort((a,b)=>collator.compare(a.title,b.title));node.folders.forEach(sort);
    };
    sort(treeRoot);$('count').textContent=vault.indexing?'正在索引…':entries.length.toLocaleString()+' 个文件';
  }
  function revealPath(path) {
    const folders=path.split('/');folders.pop();let dir='';
    for(const folder of folders){dir=dir?dir+'/'+folder:folder;opened.add(dir)}
  }
  function renderTree(reveal=false) {
    if(!vault)return;
    all('#sections button').forEach(btn=>btn.setAttribute('aria-pressed',btn.dataset.tab===tab));
    $('foldAll').hidden=tab!=='files';
    const oldTop=tree.scrollTop;treeRows=[];treeWindow='';
    if(tab==='files') {
      const walk=(node,level)=>{
        for(const child of node.folders){
          treeRows.push({dir:true,level,path:child.path,label:child.label});
          if(opened.has(child.path))walk(child,level+1);
        }
        for(const n of node.notes)treeRows.push({level,path:n.path,label:n.title});
      };
      walk(treeRoot,0);
    } else {
      for(const path of vault[tab])if(files.has(path))treeRows.push({level:0,path,label:files.get(path).title});
    }
    if(!treeRows.length) {
      treeSpace=null;
      tree.replaceChildren(el('div','list-note',tab==='bookmarks'?'按 Ctrl+D 收藏当前笔记。':tab==='history'?'还没有阅读记录。':'暂无笔记。'));
      return;
    }
    treeSpace=el('div','tree-space');treeSpace.style.height=treeRows.length*33+'px';
    tree.replaceChildren(treeSpace);tree.scrollTop=oldTop;
    if(reveal&&current) {
      const i=treeRows.findIndex(item=>item.path===current.path&&!item.dir);
      if(i>=0&&(i*33<oldTop||(i+1)*33>oldTop+tree.clientHeight))tree.scrollTop=Math.max(0,i*33-tree.clientHeight*.38);
    }
    drawTree();
  }
  function scheduleTree(){
    if(!treeFrame)treeFrame=requestAnimationFrame(()=>{treeFrame=0;drawTree()});
  }
  function drawTree() {
    if(!treeSpace||!vault)return;
    const start=Math.max(0,Math.floor(tree.scrollTop/33)-8),end=Math.min(treeRows.length,Math.ceil((tree.scrollTop+tree.clientHeight)/33)+8);
    const key=start+':'+end;if(key===treeWindow)return;treeWindow=key;
    const frag=document.createDocumentFragment();
    for(let i=start;i<end;i++){
      const item=treeRows[i], btn=el('button','nav-item '+(item.dir?'folder-item':'doc-item'));
      btn.dataset.idx=i;btn.title=item.path;if(item.dir)btn.dataset.folder=item.path;btn.style.top=i*33+'px';btn.style.setProperty('--level',item.level);
      if(item.dir){
        const expanded=opened.has(item.path);
        btn.append(icon(expanded?'down':'right'),icon(expanded?'folderOpen':'folder'));
        btn.setAttribute('aria-expanded',expanded);window.compatibility.folder(btn,item.path);
      }else{
        btn.dataset.path=item.path;btn.setAttribute('aria-current',current?.path===item.path);
        const type=item.path.split('.').pop().toLowerCase();
        if(tab==='files'&&type!=='md')btn.append(el('small','ext-tag',type.toUpperCase().slice(0,5)));
        else btn.append(icon(tab==='bookmarks'?'bookmark':tab==='history'?'history':'file'));
      }
      btn.append(el('span','ellipsis',item.label));frag.append(btn);
    }
    treeSpace.replaceChildren(frag);
  }
  tree.addEventListener('scroll',scheduleTree,{passive:true});
  tree.addEventListener('click',e=>{
    const btn=e.target.closest('button[data-idx]');if(!btn)return;
    const item=treeRows[+btn.dataset.idx];
    if(item.dir) {
      if(opened.has(item.path))opened.delete(item.path);else opened.add(item.path);
      renderTree();
      if(e.detail===0)tree.querySelector('[data-idx="'+btn.dataset.idx+'"]')?.focus();
    }else go(item.path);
  });
  on('sections',e=>{
    const btn=e.target.closest('[data-tab]');if(!btn)return;
    tab=btn.dataset.tab;tree.scrollTop=0;
    if(current&&tab==='files')revealPath(current.path);
    renderTree(true);
  });
  on('foldAll',()=>{opened.clear();renderTree()});

  // Scroll positions are proportions in persisted preferences and pixels in the
  // navigation stack. ResizeObserver keeps anchors stable while images load.
  const maxScroll=()=>pager.maximum();
  const progress=()=>pager.progress();
  const visibleProgress=()=>current&&maxScroll()===0&&!article.querySelector('.pl-format')&&
    Array.from(article.querySelectorAll('img')).every(img=>img.complete)?1:progress();
  const snapshot=()=>current&&{path:current.path,top:pager.paged()||pager.vertical()?null:scroller.scrollTop,ratio:progress(),width:article.clientWidth,size:prefs.size};
  function persistPosition(){
    clearTimeout(saveTimer);
    if(!current||!vault||!positionDirty)return;
    const path=current.path;
    vault.positions[path]=visibleProgress();positionDirty=false;
    save({positions:{[path]:vault.positions[path]}});desktop.persist();
  }
  function updateReading() {
    if(!vault)return;
    pager.controls();
    const pct=current?Math.round((maxScroll()>0?progress():1)*100):0;
    $('readingProgress').textContent=pct+'%';$('meter').firstElementChild.style.width=pct+'%';
    let idx=-1,limit=scroller.getBoundingClientRect().top+70;
    for(const [i,h] of headings.entries()){
      if(!h.getClientRects().length)continue;
      if(pager.vertical()?h.getBoundingClientRect().right<article.getBoundingClientRect().left:
          pager.paged()?!pager.isBefore(h):h.getBoundingClientRect().top>limit)break;
      idx=i;
    }
    if(idx<0&&headings.length)idx=0;
    if(idx!==activeHeading) {
      $('outline').children[activeHeading]?.removeAttribute('aria-current');
      activeHeading=idx;
      const btn=$('outline').children[idx];
      if(btn) {
        btn.setAttribute('aria-current','true');
        const parent=$('outline'),r=btn.getBoundingClientRect(),p=parent.getBoundingClientRect();
        if(r.top<p.top||r.bottom>p.bottom)parent.scrollTop+=r.top-p.top-p.height/3;
      }
    }
  }
  function scheduleReading() {
    if(!readingFrame)readingFrame=requestAnimationFrame(()=>{readingFrame=0;updateReading()});
  }
  function scrollUpdate(){
    hidePreview();scheduleReading();
    if(current&&!loading){
      positionDirty=true;clearTimeout(saveTimer);saveTimer=setTimeout(persistPosition,240);
    }
  }
  scroller.addEventListener('scroll',scrollUpdate,{passive:true});
  for(const event of ['wheel','pointerdown','touchstart'])scroller.addEventListener(event,()=>restore=null,{passive:true});
  window.addEventListener('pagehide',persistPosition);
  window.addEventListener('blur',persistPosition);
  window.addEventListener('flushPosition',()=>{
    if(current&&!loading)positionDirty=true;
    persistPosition();
  });
  function align(target,offset=30) {
    window.formatReveal?.(target);
    for(let p=target.parentElement;p&&p!==article;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
    if(!pager.reveal(target.getBoundingClientRect()))scroller.scrollTop+=target.getBoundingClientRect().top-scroller.getBoundingClientRect().top-offset;
  }
  function jump(target) {
    if(!target)return;
    restore=null;overlay='';layout();align(target);
    if(target.classList) {
      target.classList.add('jump-target');
      setTimeout(()=>target.classList.remove('jump-target'),1600);
    }
  }
  function normalize(s){return String(s).trim().toLocaleLowerCase().replace(/\s+/g,' ')}
  function targetFor(root,anchor) {
    if(!anchor)return null;
    const q=anchor.replace(/^#/,'');
    const ref=all('[id]',root).find(n=>n.id===q);
    if(ref)return ref;
    if(q.startsWith('^')){
      const block=all('[data-block]',root).find(n=>n.dataset.block===q.slice(1));
      return block?.closest('p,li,blockquote')||block;
    }
    const ids=q.split('#').map(normalize);
    const candidates=all('h1,h2,h3,h4,h5,h6',root);let match=null;
    for(const part of ids){
      const index=candidates.findIndex(h=>normalize(h.textContent)===part);
      if(index===-1)return null;
      match=candidates[index];candidates.splice(0,index+1);
    }
    return match;
  }
  function applyRestore(){
    if(!current||!restore||Date.now()>restore.until)return;
    if(restore.target)align(restore.target);
    else if(restore.pixel!=null&&!pager.paged()&&!pager.vertical())pager.position(restore.pixel);
    else pager.position(restore.ratio*maxScroll());
  }
  new ResizeObserver(()=>{applyRestore();scheduleReading()}).observe(article);
  function navState(){
    $('back').disabled=!back.length;$('forward').disabled=!forward.length;
    for(const id of ['bookMark','openFind','focus'])$(id).disabled=!current;
    const marked=!!current&&vault.bookmarks.includes(current.path);
    $('bookMark').setAttribute('aria-pressed',marked);
    $('bookMark').title=marked?'取消收藏 (Ctrl+D)':'收藏 (Ctrl+D)';
  }
  function toggleBookmark(path=current?.path){
    if(!vault||!files.has(path))return;
    const marked=vault.bookmarks.includes(path);
    vault.bookmarks=marked?vault.bookmarks.filter(p=>p!==path):[path,...vault.bookmarks];
    save({bookmarkPath:path,marked:!marked});navState();
    if(tab==='bookmarks')renderTree();
    emit('bookmarksChanged');
    toast(marked?'已取消收藏':'已加入收藏');
  }
  on('bookMark',()=>toggleBookmark());
  function linkedButton(note,action){
    const btn=el('button','nav-item');btn.title=note.path;btn.dataset.path=note.path;
    btn.append(icon('file'),el('span','ellipsis',note.title));
    btn.onclick=action;return btn;
  }
  function buildRight(note){
    headings=all('h1,h2,h3,h4,h5,h6',article).filter(h=>!h.closest('.embed'));
    activeHeading=-1;
    const outline=$('outline');outline.replaceChildren();
    const base=headings.reduce((acc,h)=>Math.min(acc,Number(h.tagName[1])),6);
    for(const h of headings){
      const btn=el('button','',h.textContent);
      btn.style.setProperty('--level',Number(h.tagName[1])-base);
      btn.onclick=()=>{
        if(!current)return;
        back.push(snapshot());forward=[];navState();jump(h);
      };
      outline.append(btn);
    }
    if(!headings.length)outline.append(el('div','list-note','本篇没有标题。'));
    const links=$('backlinks');links.replaceChildren();$('linkCount').textContent=note.backlinks.length;
    for(const n of note.backlinks)links.append(linkedButton(n,()=>go(n.path)));
    if(!note.backlinks.length)links.append(el('div','list-note','还没有笔记链接到这里。'));
  }
  function renderNote(note) {
    $('empty').hidden=true;article.hidden=false;
    // Only the host's allowlisted Markdown output is rendered as HTML.
    article.innerHTML=note.html;
    article.classList.toggle('long-text',article.childElementCount>350);
    const first=[...article.children].find(n=>!n.matches('.frontmatter'));
    if(first?.tagName!=='H1'||normalize(first.textContent)!==normalize(note.title))
      article.prepend(el('h1','note-title',note.title));
    else if(first.previousElementSibling?.matches('.frontmatter'))article.prepend(first);
    for(const box of all('input',article))box.disabled=true;
    const text=article.textContent;
    const cjk=(text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu)||[]).length;
    const words=(text.match(/[A-Za-z0-9]+/g)||[]).length;
    $('readingTime').textContent='约 '+Math.max(1,Math.ceil(cjk/420+words/220))+' 分钟';
    window.enhance(article);
    const trail=$('breadcrumb'),parts=note.path.split('/');parts.pop();
    trail.replaceChildren();
    if(parts.length)trail.append(el('span','',parts.join(' / ')),icon('right'));
    trail.append(el('strong','',note.title));trail.title=note.path;
    buildRight(note);
  }
  async function navigate(path,opts={}) {
    if(!vault||(!opts.initial&&loading))return;
    pager.stop();
    const epoch=++noteId;
    const note=await window.api('note',{path});
    if(epoch!==noteId||!vault)return;
    if(!opts.refresh)$('toast').hidden=true;
    const previous=snapshot();
    persistPosition();hidePreview();closeFind();hideStyle();
    if(opts.switchTab){
      const t=opts.switchTab;
      opts.activate();back=t.back;forward=t.forward;
      if(t.format!=null)vault.positions[':format:'+path]=t.format;
      shelf.chapter(t.chapter??null);
    }else if(opts.fromStack){
      const from=opts.fromStack==='back'?back:forward,to=from===back?forward:back;
      from.pop();if(previous)to.push(previous);
    }else if(!opts.refresh&&previous&&(previous.path!==note.path||opts.anchor)){
      back.push(previous);if(back.length>300)back.shift();forward=[];
    }
    if(opts.switchTab)stack.restore(opts.switchTab.stack);
    else stack.before(note,opts,previous?.ratio||0);
    overlay='';layout();current=note;restore=null;positionDirty=false;
    if(!opts.refresh||(!shelf.isActive()&&!window.workPages.active()))showReader();
    renderNote(note);stack.after();pager.sync();pager.updateAuto();shelf.syncChapter();
    if(!opts.refresh){
      vault.history=[note.path,...vault.history.filter(p=>p!==note.path)].slice(0,300);
      vault.lastPath=note.path;
      save({lastPath:note.path});
    }
    revealPath(note.path);renderTree(true);navState();
    const isPdf=/\.pdf$/i.test(note.path)&&!!opts.anchor&&!!window.formatJump;
    const pos=opts.position,target=isPdf?null:targetFor(article,opts.anchor);
    const ratio=pos?.ratio??(opts.anchor?0:vault.positions[note.path]||0);
    const pixel=pos&&pos.width===article.clientWidth&&pos.size===prefs.size?pos.top:null;
    restore={until:Date.now()+3500,target,ratio,pixel};
    applyRestore();updateReading();
    if(!opts.refresh) {
      article.classList.remove('turn-in');
      void article.offsetWidth;
      article.classList.add('turn-in');
    }
    window.explore.decorate(article);window.compatibility.decorate(article);
    emit('readerNote',note);
    if(isPdf)window.formatJump(article,opts.anchor);
    else if(opts.anchor&&!target)toast('已打开笔记，未找到指定标题或段落。');
    if(!opts.refresh)scroller.focus({preventScroll:true});
    if(opts.query) {
      $('findInput').value=opts.query;
      findInPage();
      if(matches.length)$('findBar').hidden=false;
      else closeFind();
    }
    if(target||pos||!maxScroll()) {
      positionDirty=true;
      clearTimeout(saveTimer);saveTimer=setTimeout(persistPosition,260);
    }
  }
  function go(path,anchor='') {
    navigate(path,{anchor}).catch(report);
  }
  function move(direction) {
    if(loading||isModal())return;
    if(window.workPages.active()){window.workPages.close();return}
    if(shelf.isActive()){if(current&&direction==='back')showReader();return}
    const stack=direction==='back'?back:forward;
    while(stack.length&&!files.has(stack[stack.length-1].path))stack.pop();
    const pos=stack[stack.length-1];
    if(pos)navigate(pos.path,{position:pos,fromStack:direction}).catch(report);
    else navState();
  }
  on('back',()=>move('back'));on('forward',()=>move('forward'));
  window.addEventListener('navBack',()=>move('back'));window.addEventListener('navForward',()=>move('forward'));
  function applyScan(update){
    if(!vault||!Array.isArray(update.files)||update.root&&update.root!==vault.root)return;
    const moves=update.moves||{};
    if(Object.keys(moves).length){
      const dest=p=>Object.hasOwn(moves,p)?moves[p]:p;
      if(current)current.path=dest(current.path);
      vault.history=vault.history.map(dest);vault.bookmarks=vault.bookmarks.map(dest);
      vault.lastPath=dest(vault.lastPath);
      for(const [a,b] of Object.entries(moves)){
        const move=(obj,prefix='')=>{
          if(obj&&Object.hasOwn(obj,prefix+a)){obj[prefix+b]=obj[prefix+a];delete obj[prefix+a]}
        };
        move(vault.positions);move(vault.positions,':format:');move(vault.covers);move(vault.shelf.catalog);
      }
      for(const [key,plan] of Object.entries(vault.shelf))if(key.startsWith('book:')&&plan?.paths)plan.paths=plan.paths.map(dest);
      window.study.rename(moves);desktop.rename(dest);
      window.dispatchEvent(new CustomEvent('movedFiles',{detail:dest}));
    }
    vault.indexing=!!update.indexing;
    if(update.autoCovers)vault.autoCovers=update.autoCovers;
    const entries=update.files,prior=current&&files.get(current.path);
    setFiles(entries);renderTree();shelf.rebuild();
    if(shelf.isActive())shelf.refresh(true);
    if(current&&!files.has(current.path)){
      closeFind();hidePreview();noteId++;empty('这篇笔记已移动或删除','请从目录重新选择一篇笔记。');
    }else if(current&&!shelf.isActive()&&(prior?.modified!==files.get(current.path)?.modified||!document.querySelector('audio,video'))){
      navigate(current.path,{refresh:true,position:snapshot()}).catch(report);
    }
    if($('searchBox').open)runSearch();
  }
  window.addEventListener('vaultUpdated',e=>{
    if(loading){pendingScan=e.detail;return}
    applyScan(e.detail);
  });

  // Only the host may resolve paths or open an external website.
  function openLink(link,beside=false,force=false){
    hidePreview();
    if(link.dataset.url){window.api('external',{url:link.dataset.url}).catch(report);return}
    const anchor=link.dataset.anchor||'';
    const follow=path=>{
      if(force&&!stack.isEnabled())stack.toggle();
      navigate(path,{anchor,link:!beside,stack:beside}).catch(report);
    };
    if(link.classList.contains('ambiguous')){
      let choices=[];try{choices=JSON.parse(link.dataset.choices)}catch{}
      const list=$('candidates');list.replaceChildren();
      for(const path of choices)if(files.has(path)){
        const btn=linkedButton({path,title:path},()=>{$('choicesBox').close();follow(path)});
        list.append(btn);
      }
      if(list.children.length)present('choicesBox');else toast('没有可阅读的目标笔记。');
    }else if(link.hasAttribute('data-path'))follow(link.dataset.path||current.path);
    else toast('找不到对应的文件或笔记。');
  }
  article.addEventListener('click',e=>{
    const link=e.target.closest('a[data-path],a[data-url],.unresolved,.ambiguous');if(!link)return;
    e.preventDefault();openLink(link,false,e.shiftKey);
  });
  article.addEventListener('keydown',e=>{
    if((e.key==='Enter'||e.key===' ')&&e.target.closest('.ambiguous')){
      e.preventDefault();e.target.closest('.ambiguous').click();
    }
  });
  function hidePreview() {
    clearTimeout(previewTimer);window.explore?.reset();previewId++;$('preview').hidden=true;
    $('preview').querySelector('.prose').replaceChildren();
  }
  article.addEventListener('pointerover',e=>{
    const link=e.target.closest('a[data-path]');
    if(!prefs.preview||!link||!stack.stackable(link.dataset.path)||link.contains(e.relatedTarget)||!files.has(link.dataset.path))return;
    hidePreview();const token=previewId;
    previewTimer=setTimeout(async()=>{
      try{
        const note=await window.api('note',{path:link.dataset.path});
        if(token!==previewId||!link.isConnected||!link.matches(':hover'))return;
        const panel=$('preview'),body=panel.querySelector('.prose');
        window.explore.preview(note);
        panel.querySelector('strong').textContent=note.title;
        const source=document.createElement('template');source.innerHTML=note.html;
        const target=targetFor(source.content,link.dataset.anchor);
        if(target&&/^#?fn/.test(link.dataset.anchor)){
          panel.querySelector('strong').textContent='脚注';
          body.textContent=(target.closest('li')||target).textContent.replace(/↩.*$/,'').trim();
        }
        let start=target;
        while(start&&start.parentNode!==source.content)start=start.parentElement;
        let node=body.textContent?null:start||source.content.firstElementChild;
        while(node&&body.children.length<5&&body.textContent.length<460){
          const next=node.nextElementSibling;
          if(!node.matches('.frontmatter')&&!(node.tagName==='H1'&&normalize(node.textContent)===normalize(note.title)))body.append(node);
          node=next;
        }
        for(const node of body.querySelectorAll('[id]'))node.removeAttribute('id');
        if(!body.textContent&&!body.children.length)body.textContent='这篇笔记还没有正文。';
        window.enhance(body);panel.hidden=false;
        const rect=link.getBoundingClientRect(),w=panel.offsetWidth,h=panel.offsetHeight;
        panel.style.left=bounded(rect.left-12,12,innerWidth-w-12)+'px';
        panel.style.top=bounded(rect.bottom+h+16<innerHeight?rect.bottom+8:rect.top-h-8,10,innerHeight-h-10)+'px';
      }catch{/* Navigation reports errors directly. */}
    },330);
  });
  article.addEventListener('pointerout',e=>{
    const link=e.target.closest('a[data-path]');if(link&&!link.contains(e.relatedTarget)){
      clearTimeout(previewTimer);previewTimer=setTimeout(()=>{if(!$('preview').matches(':hover,:focus-within'))hidePreview()},240);
    }
  });

  // Full-vault search uses only plain text from the host.
  function highlighted(container,text,needle){
    text=String(text||'');
    if(!needle){container.textContent=text;return}
    const lower=text.toLocaleLowerCase(),match=needle.toLocaleLowerCase();
    let index=0,from;
    while((from=lower.indexOf(match,index))!==-1){
      container.append(document.createTextNode(text.slice(index,from)),el('mark','search-hit',text.slice(from,from+match.length)));
      index=from+match.length;
    }
    container.append(document.createTextNode(text.slice(index)));
  }
  function selectResult(i){
    if(!results.length)return;
    const list=$('results');
    list.children[resultIndex]?.setAttribute('aria-selected','false');
    resultIndex=(i+results.length)%results.length;
    window.discovery.detail(results[resultIndex]);
    const btn=list.children[resultIndex];btn.setAttribute('aria-selected','true');
    btn.scrollIntoView({block:'nearest'});$('searchInput').setAttribute('aria-activedescendant',btn.id);
  }
  function chooseResult(i){
    const item=results[i];if(!item)return;
    const query=$('searchInput').value.trim();
      window.searchTools.remember(query);
    $('searchBox').close();
      if(item.prior){openVault(item.root,false,{path:item.path});return}
      if(item.root&&item.root!==vault.root){window.api('switchWindow',{root:item.root,path:item.path}).catch(report);return}
      navigate(item.path,{anchor:item.anchor||'',query:/[:"]|\s(?:AND|OR|NOT)\s/i.test(query)?'':query}).catch(report);
  }
  function showResults(items,q){
    window.discovery.update(items);results=items;resultIndex=-1;
    $('searchHint').textContent=q?(items.length?'匹配笔记 · '+items.length:'没有匹配的笔记，换个词试试。'):'最近阅读';
    const list=$('results');list.replaceChildren();
    items.forEach((item,i)=>{
      const btn=el('button','nav-item');btn.setAttribute('role','option');btn.title=item.path;
      btn.id='result-'+i;btn.tabIndex=-1;btn.dataset.path=item.path;btn.setAttribute('aria-selected','false');
      if(item.root&&item.root!==vault.root)delete btn.dataset.path;
      const box=el('span','meta'),title=el('strong'),desc=el('small');
      discovery.highlight(title,item.title,q);discovery.highlight(desc,item.snippet||item.path,q);
      btn.onpointerenter=()=>discovery.detail(item);
      box.append(title,desc);btn.append(icon(q?'file':'history'),box);list.append(btn);
      btn.onclick=()=>chooseResult(i);
    });
    list.scrollTop=0;selectResult(0);
  }
  function runSearch(){
    const id=++searchId;clearTimeout(searchTimer);discovery.clear();
    const q=$('searchInput').value.trim();$('searchInput').removeAttribute('aria-activedescendant');
    if(!q){
      let items=vault.history.filter(p=>files.has(p)).slice(0,12).map(p=>files.get(p));
      if(!items.length)items=[...files.values()].slice(0,12);
      showResults(items,'');return;
    }
    if(vault.indexing){
      const hits=[],query=q.toLocaleLowerCase();
      for(const item of files.values()){
        if(item.path.toLocaleLowerCase().includes(query)||item.title.toLocaleLowerCase().includes(query))hits.push(item);
        if(hits.length>=80)break;
      }
      showResults(hits,q);
      $('searchHint').textContent='先显示标题和路径匹配项，索引完成后自动搜索正文。';
      return;
    }
    results=[];resultIndex=-1;$('results').replaceChildren();$('searchHint').textContent='正在搜索…';
    searchTimer=setTimeout(async()=>{
      try{
          const items=await window.discovery.search(q,showResults);if(!items)return;
          if(id===searchId&&discovery.plain()&&/^[a-z]{2,}$/i.test(q))await window.searchTools.expand(items,q,()=>id!==searchId);
        if(id===searchId&&$('searchBox').open)showResults(items,q);
      }catch(e){if(id===searchId)$('searchHint').textContent=e.message}
    },120);
  }
  function showSearch(){
    window.workPages.close();
    if(!vault||loading)return;
    hideTools();closeFind();$('searchInput').value='';present('searchBox');window.searchTools.refresh();discovery.reset();$('searchInput').focus();runSearch();
  }
  window.addEventListener('quickFind',()=>vault?showSearch():$('openVault').focus());
  on('quickFile',()=>window.api('quickFile').catch(report));
  $('hotkey').onchange=async e=>{
    try{e.target.checked=await window.api('hotkey',{enabled:e.target.checked})}
    catch(error){e.target.checked=false;$('syInfo').textContent=error.message}
  };
  on('vaultSearch',showSearch);
  $('searchInput').addEventListener('input',runSearch);
  $('searchAll').onchange=runSearch;
  window.addEventListener('openPeer',e=>{if(vault?.root===e.detail.root)desktop.open(e.detail.path)});
  $('searchInput').addEventListener('keydown',e=>{
    if(e.isComposing)return;
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();selectResult(resultIndex+(e.key==='ArrowDown'?1:-1));
    }else if(e.key==='Enter'){e.preventDefault();chooseResult(resultIndex)}
  });
  $('searchBox').addEventListener('close',()=>{
    // A queued close event may arrive after a second Ctrl+K has started a new search.
    if(!$('searchBox').open){searchId++;clearTimeout(searchTimer)}
  });

  // Keep highlighted ranges separate from the rendered Markdown and KaTeX DOM.
  let matches=[],matchIndex=-1;
  function clearMatches(){
    CSS.highlights?.delete('find-all');CSS.highlights?.delete('find-current');
    matches=[];matchIndex=-1;$('findCount').textContent='';
    $('prevMatch').disabled=true;$('nextMatch').disabled=true;
  }
  function closeFind(){
    $('findBar').hidden=true;$('findInput').value='';clearMatches();
  }
  function showFind(){
    if(!current)return;
    hideStyle();hidePreview();overlay='';layout();
    const selection=window.getSelection();
    if(selection&&!selection.isCollapsed&&article.contains(selection.anchorNode)){
      const text=selection.toString().trim();
      if(text.length<=100)$('findInput').value=text;
    }
    $('findBar').hidden=false;$('findInput').focus();$('findInput').select();findInPage();
  }
  function nextMatch(delta=1) {
    if(!matches.length)return;
    restore=null;matchIndex=(matchIndex+delta+matches.length)%matches.length;
    const range=matches[matchIndex];
    window.formatReveal?.(range.startContainer.parentElement);
    $('findCount').textContent=(matchIndex+1)+' / '+matches.length;
    if(CSS.highlights)CSS.highlights.set('find-current',new Highlight(range));
    else {const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range)}
    const rect=range.getBoundingClientRect(),view=scroller.getBoundingClientRect();
    if(!pager.reveal(rect)&&(rect.top<view.top+72||rect.bottom>view.bottom-24))scroller.scrollTop+=rect.top-view.top-view.height*.32;
    const horizontal=range.startContainer.parentElement.closest('pre,table');
    if(horizontal){
      const b=horizontal.getBoundingClientRect();
      if(rect.left<b.left||rect.right>b.right)horizontal.scrollLeft+=rect.left-b.left-10;
    }
  }
  function findInPage(){
    clearMatches();
    const needle=$('findInput').value.toLocaleLowerCase();if(!needle)return;
    const walker=document.createTreeWalker(article,NodeFilter.SHOW_TEXT);
    let node;
    while((node=walker.nextNode())){
      if(node.parentElement.closest('.katex-mathml,details:not([open]) :not(summary)'))continue;
      const hay=node.data.toLocaleLowerCase();let from=0,index;
      while((index=hay.indexOf(needle,from))!==-1){
        const r=document.createRange();
        r.setStart(node,Math.min(index,node.length));r.setEnd(node,Math.min(index+needle.length,node.length));
        matches.push(r);from=index+needle.length;
      }
    }
    if(!matches.length){$('findCount').textContent='0 / 0';return}
    $('prevMatch').disabled=false;$('nextMatch').disabled=false;
    if(CSS.highlights) {
      const group=new Highlight();for(const r of matches)group.add(r);
      CSS.highlights.set('find-all',group);
    }
    nextMatch();
  }
  on('openFind',showFind);on('closeFind',()=>{closeFind();scroller.focus()});
  on('prevMatch',()=>nextMatch(-1));on('nextMatch',()=>nextMatch());
  $('findInput').addEventListener('input',findInPage);
  $('findInput').addEventListener('keydown',e=>{
    if(e.key==='Enter'&&!e.isComposing){e.preventDefault();nextMatch(e.shiftKey?-1:1)}
  });

  document.addEventListener('keydown',e=>{
    if(e.isComposing||e.defaultPrevented||isModal()||window.workPages.active())return;
    const key=e.key.toLowerCase(),control=e.ctrlKey&&!e.altKey;
    let action=null;
    if(key==='escape'){
      if(!$('preview').hidden)action=hidePreview;
      else if(!$('toolsMenu').hidden)action=hideTools;
      else if(!$('stylePanel').hidden)action=hideStyle;
      else if(!$('findBar').hidden)action=()=>{closeFind();scroller.focus()};
      else if(overlay)action=()=>{overlay='';layout()};
      else if(shelf.isActive()&&current)action=showReader;
      else if(focusMode)action=()=>setFocus(false);
      else if(pager.key(e))return e.preventDefault();
      else if(stack.isEnabled())action=stack.disable;
    }else if(control&&key==='/')action=()=>present('keysBox');
    else if(!vault||loading)return;
    else if(control&&key==='k')action=showSearch;
    else if(control&&e.shiftKey&&key==='h')action=shelf.isActive()&&current?showReader:showShelf;
    else if(shelf.isActive())return;
    else if(e.target.closest?.('#stylePanel input'))return;
    else if(control&&key==='f')action=showFind;
    else if(control&&key==='d')action=toggleBookmark;
    else if(control&&key==='j')action=pager.toggleAuto;
    else if(control&&key==='l'&&e.shiftKey)action=stack.toggle;
    else if(control&&key==='arrowleft')action=()=>$('prevChapter').click();
    else if(control&&key==='arrowright')action=()=>$('nextChapter').click();
    else if(control&&key==='b')action=()=>toggleSide(e.shiftKey?'right':'left');
    else if(control&&(key==='='||key==='+'))action=()=>changeSize(1);
    else if(control&&key==='-')action=()=>changeSize(-1);
    else if(control&&key==='0')action=()=>updateStyle({size:18});
    else if(key==='f3')action=()=>$('findBar').hidden?showFind():nextMatch(e.shiftKey?-1:1);
    else if(key==='f11'&&current)action=()=>setFocus(!focusMode);
    else if(e.altKey&&key==='arrowleft')action=()=>move('back');
    else if(e.altKey&&key==='arrowright')action=()=>move('forward');
    else if(pager.key(e))return e.preventDefault();
    else if(['pagedown','pageup','home','end','arrowup','arrowdown',' '].includes(key)){restore=null;pager.stop()}
    if(action){e.preventDefault();action()}
  });

  async function start(){
    try {
      const init=await window.api('init');
      recent=init.recent||[];usePrefs(init.settings);
      showHome();
      if(prefs.resume&&init.lastRoot)await openVault(init.lastRoot,false,init.launch);
      if(init.recovered)toast('本机记录异常，已从上一次的备份恢复。');
    }catch(e){showHome();report(e)}
  }
  start();
})();
