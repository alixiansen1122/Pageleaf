'use strict';
window.createDesktop=(ui,host)=>{
  const $=id=>document.getElementById(id),body=document.body,root=document.documentElement;
  const strip=$('pageTabs'),menu=$('tabMenu');
  const fail=e=>ui.toast(e.message||'操作未完成。');
  const command=(action,fields={})=>window.api('window',{action,...fields}).catch(fail);
  let tabs=[],active=null,closed=[],drag=null,busy=false,nextId=0,quietTimer,remembered='',nativeDrag=true;
  function frame(info){
    if(!info)return;
    nativeDrag=!!info.nativeDrag;
    body.classList.toggle('win-max',info.maximized);
    body.classList.toggle('win-inactive',!info.active);
    body.classList.toggle('mica',!!info.backdrop);
    $('winMax').title=info.maximized?'向下还原':'最大化';
    $('winMax').setAttribute('aria-label',$('winMax').title);
    $('onTop').setAttribute('aria-pressed',info.topmost);
    $('onTop').title=info.topmost?'取消置顶':'窗口置顶';
  }
  function title(){
    const name=ui.shelfVisible()?ui.vault?.name:ui.current?.title;
    const hidden=body.dataset.private==='true';
    $('sessionHint').textContent=ui.vault?.single?'单文件预览':hidden?'隐私阅读':'';
    window.api('frame',{title:hidden?'隐私阅读':name||'',dark:root.dataset.dim==='true',
      edge:getComputedStyle(root).getPropertyValue('--rail').trim()}).then(frame).catch(fail);
  }
  window.addEventListener('windowState',e=>frame(e.detail));
  $('dragArea').onmousedown=e=>{if(!nativeDrag&&e.button===0)command('drag')};
  $('dragArea').ondblclick=()=>{if(!nativeDrag)command('maximize')};
  $('winMin').onclick=()=>command('minimize');
  $('winMax').onclick=()=>command('maximize');
  $('winClose').onclick=()=>command('close');
  $('onTop').onclick=()=>command('pin');
  $('windowBrand').onclick=()=>{window.workPages.close();ui.vault?host.toggleShelf():ui.openVault()};
  function newWindow(path='',anchor='',ratio=null){
    window.dispatchEvent(new Event('flushPosition'));
    return command('new',{path,anchor,ratio});
  }
  $('newWindow').onclick=()=>newWindow();
  const entry=(path='',anchor='')=>({id:++nextId,path,anchor,back:[],forward:[],position:null});
  function capture(){
    if(!active||!ui.vault)return;
    Object.assign(active,host.capture());
    active.path=ui.current?.path||'';active.anchor='';
    if(active.path)active.format=ui.vault.positions[':format:'+active.path]||0;
  }
  function persist(){
    if(!active||!ui.vault||!ui.prefs.restoreTabs||host.loading())return;
    const state={current:tabs.indexOf(active),items:tabs.map(t=>({
      path:t.path,ratio:t===active&&ui.current?ui.progress():t.position?.ratio,format:t.format
    }))};
    const key=JSON.stringify(state);
    if(key!==remembered){remembered=key;ui.save({workspace:state})}
  }
  function reset(vault,restore){
    busy=false;drag=null;closed=[];tabs=[];active=null;remembered='';
    hideMenu();
    if(vault){
      const layout=vault.workspace;
      if(restore&&ui.prefs.restoreTabs&&Array.isArray(layout?.items)){
        layout.items.slice(0,80).forEach((item,i)=>{
          if(!item||typeof item.path!=='string'||item.path&&!host.file(item.path))return;
          const t=entry(item.path);
          if(Number.isFinite(item.ratio))t.position={ratio:item.ratio};
          if(Number.isFinite(item.format))t.format=item.format;
          tabs.push(t);if(i===layout.current)active=t;
        });
      }
      if(!tabs.length)tabs.push(entry());
      active??=tabs[0];
    }
    render();
    return active;
  }
  function render(){
    $('windowName').hidden=!!active;
    $('newTab').hidden=!active;
    $('tabList').hidden=tabs.length<2;
    const frag=document.createDocumentFragment();
    for(const item of tabs){
      const el=document.createElement('div'),button=document.createElement('button'),x=document.createElement('button');
      const selected=item===active, label=document.createElement('span');
      el.className='page-tab';el.classList.toggle('current',selected);el.draggable=true;
      el.dataset.path=item.path;el.dataset.id=item.id;
      const name=item.path?host.file(item.path)?.title||item.path.split('/').pop():'书架';
      label.textContent=name;
      button.className='page-choose';button.title=item.path||name;button.tabIndex=selected?0:-1;
      button.setAttribute('role','tab');button.setAttribute('aria-selected',selected);
      button.append(ui.icon(item.path?'file':'library'),label);button.onclick=()=>choose(item);
      x.className='page-dismiss';x.title='关闭标签页';x.setAttribute('aria-label','关闭 '+name);
      x.tabIndex=-1;x.append(ui.icon('x'));x.onclick=()=>closeTab(item);
      el.append(button,x);
      el.onmousedown=e=>{if(e.button===1)e.preventDefault()};
      el.onauxclick=e=>{if(e.button===1){e.preventDefault();closeTab(item)}};
      el.oncontextmenu=e=>{e.preventDefault();context(item,e.clientX,e.clientY)};
      el.ondragstart=e=>{
        drag=item;hideMenu();e.dataTransfer.effectAllowed='move';
        e.dataTransfer.setData('application/x-pageleaf-tab',String(item.id));el.classList.add('dragging');
      };
      el.ondragover=e=>{
        if(!drag||drag===item)return;
        e.preventDefault();e.dataTransfer.dropEffect='move';
        el.dataset.drop=tabs.indexOf(drag)<tabs.indexOf(item)?'after':'before';
      };
      el.ondragleave=e=>{if(!el.contains(e.relatedTarget))delete el.dataset.drop};
      el.ondrop=e=>{
        if(!drag||item===drag)return;
        e.preventDefault();reorder(drag,tabs.indexOf(item));drag=null;
      };
      el.ondragend=()=>{drag=null;el.classList.remove('dragging');for(const node of strip.children)delete node.dataset.drop};
      frag.append(el);
    }
    strip.replaceChildren(frag);
    strip.querySelector('.current')?.scrollIntoView({block:'nearest',inline:'nearest'});
    title();
  }
  function reorder(item,index){
    if(index<0||index>=tabs.length||!tabs.includes(item))return;
    tabs.splice(tabs.indexOf(item),1);tabs.splice(index,0,item);render();persist();
  }
  strip.onwheel=e=>{if(strip.scrollWidth>strip.clientWidth){e.preventDefault();strip.scrollLeft+=e.deltaY||e.deltaX}};
  async function choose(item,insert=false){
    hideMenu();
    if(!item||busy||host.loading()||!ui.vault)return false;
    if(item===active&&window.workPages.active()){window.workPages.close();return true}
    if(item===active){if(ui.shelfVisible()&&ui.current)host.toggleShelf();return true}
    if(insert&&tabs.length>=80){ui.toast('最多同时打开 80 个标签页。');return false}
    busy=true;
    const old=active,vault=ui.vault;
    try{
      if(item.path&&!host.file(item.path)){ui.toast('文件已移动或删除。');item.path=''}
      capture();
      const activate=()=>{
        if(insert)tabs.splice(tabs.indexOf(old)+1,0,item);
        active=item;
      };
      await host.switchTab(item,activate);
      if(ui.vault!==vault||active!==item)return false;
      item.anchor='';render();persist();return true;
    }catch(e){fail(e);return false}
    finally{busy=false}
  }
  function open(path='',anchor=''){
    if(!ui.vault)return ui.openVault();
    return choose(entry(path,anchor),true);
  }
  function copy(item){
    capture();
    const next=entry(item.path);next.position=item.position;next.format=item.format;
    return choose(next,true);
  }
  function remember(item){
    if(!item.path)return;
    item.stack=null;closed.push(item);if(closed.length>16)closed.shift();
  }
  async function closeTab(item){
    if(!item||busy||host.loading())return;
    if(item===active){
      if(tabs.length===1){
        if(!item.path){command('close');return}
        if(!await choose(entry(),true))return;
      }else{
        const index=tabs.indexOf(item);
        if(!await choose(tabs[index+1]||tabs[index-1]))return;
      }
    }
    if(!tabs.includes(item))return;
    remember(item);tabs.splice(tabs.indexOf(item),1);render();persist();
  }
  function reopen(){
    const item=closed.at(-1);
    if(item)choose(item,true).then(ok=>{if(ok)closed.pop()});
    else ui.toast('没有可重新打开的标签。');
  }
  function hideMenu(){menu.hidden=true;menu.replaceChildren()}
  function row(text,icon,fn,shortcut=''){
    const button=document.createElement('button'),label=document.createElement('span');
    label.textContent=text;button.append(ui.icon(icon),label);
    if(shortcut){const key=document.createElement('kbd');key.textContent=shortcut;button.append(key)}
    button.onclick=()=>{hideMenu();fn()};menu.append(button);return button;
  }
  function place(x,y){
    menu.hidden=false;
    menu.style.left=Math.max(6,Math.min(x,innerWidth-menu.offsetWidth-8))+'px';
    menu.style.top=Math.max(6,Math.min(y,innerHeight-menu.offsetHeight-8))+'px';
    menu.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
  }
  function context(item,x,y){
    hideMenu();
    row('新建标签页','plus',()=>open(),'Ctrl T');
    row('复制标签页','layers',()=>copy(item));
    row('在新窗口中打开','window',()=>{capture();newWindow(item.path,'',item.position?.ratio)});
    menu.append(document.createElement('hr'));
    row('关闭标签页','x',()=>closeTab(item),item===active?'Ctrl W':'');
    row('关闭其他标签页','fold',async()=>{
      if(item!==active&&!await choose(item))return;
      for(const t of tabs)if(t!==item)remember(t);
      tabs=[item];render();persist();
    }).disabled=tabs.length<2;
    row('重新打开已关闭标签','history',reopen,'Ctrl Shift T').disabled=!closed.length;
    place(x,y);
  }
  $('tabList').onclick=()=>{
    if(!menu.hidden){hideMenu();return}
    const r=$('tabList').getBoundingClientRect();
    tabs.forEach(t=>{
      const b=row(host.file(t.path)?.title||t.path||'书架',t.path?'file':'library',()=>choose(t));
      b.title=t.path;b.classList.toggle('selected',t===active);
    });
    place(r.right-238,r.bottom+5);
  };
  $('newTab').onclick=()=>open();
  document.addEventListener('pointerdown',e=>{if(!e.target.closest('#tabMenu,#tabList'))hideMenu()});
  window.addEventListener('blur',hideMenu);
  function targetFor(e){
    const node=e.target.closest('#tree [data-path],#backlinks [data-path],#content a[data-path],#stackArticle a[data-path],#historyLane a[data-path],#results [data-path],#books [data-book]');
    if(!node||!ui.vault)return;
    const path=node.dataset.path??node.dataset.book;
    if(!host.file(path))return;
    return {path,anchor:node.dataset.anchor||'',node};
  }
  function follow(e){
    if(e.button!==1&&!e.ctrlKey)return;
    const dest=targetFor(e);if(!dest)return;
    e.preventDefault();e.stopImmediatePropagation();
    if(e.shiftKey)newWindow(dest.path,dest.anchor);
    else open(dest.path,dest.anchor);
  }
  document.addEventListener('click',follow,true);
  document.addEventListener('auxclick',follow,true);
  document.addEventListener('mousedown',e=>{if(e.button===1&&targetFor(e))e.preventDefault()},true);
  const copyText=async text=>{
    try{await window.api('copyText',{text});ui.toast('已复制')}
    catch(e){ui.toast(e.message||'无法访问剪贴板，请稍后重试。')}
  };
  document.addEventListener('contextmenu',e=>{
    if(e.defaultPrevented||document.querySelector('dialog[open]')||e.target.closest('input,textarea,select,[contenteditable=true]'))return;
    const target=e.target,link=target.closest('.prose a'),dest=targetFor(e),dir=target.closest('#tree [data-folder]');
    const img=target.closest('.prose img'),area=target.closest('#content,#stackArticle,#historyLane');
    const selection=window.getSelection(),text=area&&area.contains(selection?.anchorNode)?selection.toString().trim():'';
    if(!dest&&!dir&&!area&&!target.closest('.topbar'))return;
    e.preventDefault();hideMenu();ui.interrupt();
    if(text){
      row('复制选中文字','copy',()=>copyText(text),'Ctrl C');
      row('在库中搜索','search',()=>{
        $('vaultSearch').click();$('searchInput').value=text.slice(0,180);
        $('searchInput').dispatchEvent(new Event('input'));
      });
    }else if(img){
      row('放大查看','image',()=>window.showPicture(img));
      if(img.alt)row('复制图片说明','copy',()=>copyText(img.alt));
    }else if(dir){
      const path=dir.dataset.folder;
      row(dir.getAttribute('aria-expanded')==='true'?'折叠文件夹':'展开文件夹','folderOpen',()=>dir.click());
      row('将此目录编成书','book',()=>window.library.bind(path));
      row('复制相对路径','copy',()=>copyText(path));
    }else if(dest){
      const {path,anchor}=dest;
      row('打开','file',()=>ui.go(path,anchor));
      row('在新标签中打开','plus',()=>open(path,anchor),'Ctrl 单击');
      row('在新窗口中打开','window',()=>newWindow(path,anchor));
      if(!ui.shelfVisible()&&ui.current?.path!==path&&ui.current&&/\.md$/i.test(ui.current.path))
        row('在旁边阅读','layers',()=>ui.openLink(dest.node,false,true));
      menu.append(document.createElement('hr'));
      row(ui.vault.bookmarks.includes(path)?'取消收藏':'加入收藏','bookmark',()=>ui.bookmark(path));
      row('复制双链','link',()=>copyText('[['+path.replace(/\.md$/i,'')+(anchor?'#'+anchor.replace(/^#/,''):'')+']]'));
      row('复制相对路径','copy',()=>copyText(path));
    }else if(link?.dataset.url){
      row('在浏览器中打开','exit',()=>ui.openLink(link));
      row('复制链接地址','link',()=>copyText(link.dataset.url));
    }else if(area){
      const code=target.closest('pre');
      if(code)row('复制代码','copy',()=>copyText(code.innerText));
      row('页内查找','find',()=>$('openFind').click(),'Ctrl F');
      row('阅读样式','style',()=>$('appearance').click());
      row(body.classList.contains('focus-mode')?'退出专注':'专注阅读','expand',()=>$(body.classList.contains('focus-mode')?'leaveFocus':'focus').click(),'F11');
      row('划线与批注','pen',()=>window.study.open('notes'));
      row('命令面板','command',()=>$('paletteButton').click(),'Ctrl P');
    }else row('自定义阅读工具栏','tune',()=>$('editToolbar').click());
    if(menu.children.length)place(e.clientX,e.clientY);
  });
  document.addEventListener('keydown',e=>{
    if(e.isComposing||e.defaultPrevented||document.querySelector('dialog[open]'))return;
    if(window.workPages.active()&&e.ctrlKey&&e.key.toLowerCase()==='w'&&!e.shiftKey)return;
    if(!menu.hidden){
      if(e.key==='Escape'||e.key==='Tab'){e.preventDefault();hideMenu();return}
      if(['ArrowUp','ArrowDown','Home','End'].includes(e.key)){
        e.preventDefault();
        const buttons=[...menu.querySelectorAll('button:not(:disabled)')],i=buttons.indexOf(document.activeElement);
        const index=e.key==='Home'?0:e.key==='End'?buttons.length-1:i+(e.key==='ArrowUp'?-1:1);
        buttons[(index+buttons.length)%buttons.length]?.focus();return;
      }
    }
    let action;
    if(e.target.closest?.('#pageTabs')&&['ArrowLeft','ArrowRight'].includes(e.key)){
      const delta=e.key==='ArrowLeft'?-1:1;
      action=async()=>{
        if(e.ctrlKey&&e.shiftKey)reorder(active,tabs.indexOf(active)+delta);
        else await choose(tabs[(tabs.indexOf(active)+delta+tabs.length)%tabs.length]);
        strip.querySelector('.current .page-choose')?.focus();
      };
    }else if(e.ctrlKey&&!e.altKey){
      const key=e.key.toLowerCase();
      if(key==='n')action=()=>e.shiftKey&&ui.current?newWindow(ui.current.path,'',ui.progress()):newWindow();
      else if(key==='w')action=()=>e.shiftKey||!active?command('close'):closeTab(active);
      else if(key==='t')action=()=>e.shiftKey?reopen():open();
      else if(key==='tab'&&active)action=()=>choose(tabs[(tabs.indexOf(active)+(e.shiftKey?-1:1)+tabs.length)%tabs.length]);
      else if(/^[1-9]$/.test(key)&&active)action=()=>choose(+key===9?tabs.at(-1):tabs[+key-1]);
    }
    if(action){e.preventDefault();e.stopImmediatePropagation();action()}
  },true);

  function applyPanes(){
    for(const splitter of document.querySelectorAll('.splitter')){
      const side=splitter.dataset.side,w=ui.prefs[side+'Width'];
      if(w)root.style.setProperty('--'+side+'-width',w+'px');
      else root.style.removeProperty('--'+side+'-width');
      splitter.setAttribute('aria-valuemin','186');splitter.setAttribute('aria-valuemax','440');
      splitter.setAttribute('aria-valuenow',w||$(side).offsetWidth);
    }
  }
  function resize(side,value,save){
    ui.prefs[side+'Width']=value?Math.round(Math.min(440,Math.max(186,value))):0;
    applyPanes();ui.layout();
    if(save)ui.save({settings:ui.prefs});
  }
  for(const bar of document.querySelectorAll('.splitter')){
    const side=bar.dataset.side,sign=side==='left'?1:-1;
    let start;
    bar.onpointerdown=e=>{
      if(e.button!==0)return;
      start={x:e.clientX,w:$(side).offsetWidth};
      bar.setPointerCapture(e.pointerId);body.classList.add('sizing');
    };
    bar.onpointermove=e=>{if(start)resize(side,start.w+sign*(e.clientX-start.x),false)};
    bar.onlostpointercapture=()=>{start=null;body.classList.remove('sizing');ui.save({settings:ui.prefs})};
    bar.ondblclick=()=>resize(side,0,true);
    bar.onkeydown=e=>{
      if(!['ArrowLeft','ArrowRight','Home'].includes(e.key))return;
      e.preventDefault();resize(side,e.key==='Home'?0:$(side).offsetWidth+(e.key==='ArrowRight'?12:-12)*sign,true);
    };
  }
  $('resetPanes').onclick=()=>{resize('left',0,false);resize('right',0,true)};
  function quiet(){
    clearTimeout(quietTimer);body.classList.remove('reading-quiet');
    if(ui.prefs.quietTools)quietTimer=setTimeout(()=>{
      if(ui.current&&!ui.shelfVisible()&&!window.workPages.active()&&!document.querySelector('dialog[open],.topbar:hover,.topbar:has(:focus-visible),#stylePanel:not([hidden]),#toolsMenu:not([hidden]),#tabMenu:not([hidden])'))
        body.classList.add('reading-quiet');
    },3000);
  }
  for(const event of ['pointermove','pointerdown','keydown','deskClosed','shelfVisibility'])window.addEventListener(event,quiet,{passive:true});
  document.addEventListener('close',quiet,true);
  function sync(){
    for(const key of ['quietTools','reduceMotion','restoreTabs'])$(key).checked=ui.prefs[key];
    body.classList.toggle('low-motion',ui.prefs.reduceMotion);quiet();applyPanes();title();
  }
  for(const key of ['quietTools','reduceMotion','restoreTabs'])$(key).onchange=e=>{
    ui.prefs[key]=e.target.checked;sync();ui.save({settings:ui.prefs});
    if(key==='restoreTabs'){remembered='';if(ui.prefs.restoreTabs)persist();else if(ui.vault)ui.save({workspace:{}})}
  };
  window.addEventListener('flushPosition',()=>{if(active&&!host.loading()){capture();persist()}});
  window.addEventListener('shelfVisibility',title);
  window.addEventListener('readerNote',()=>{
    if(!active||!ui.vault)return;
    active.path=ui.current?.path||'';
    active.position=null;active.anchor='';
    render();quiet();
    if(!host.loading())persist();
  });
  function rename(dest){
    for(const t of [...tabs,...closed]){
      t.path=dest(t.path);
      for(const pos of [...t.back,...t.forward])if(pos?.path)pos.path=dest(pos.path);
      for(const item of t.stack?.items||[])item.note.path=dest(item.note.path);
    }
    render();
  }
  function snapshotWorkspace(){
    capture();
    return {current:tabs.indexOf(active),items:tabs.map(t=>({path:t.path,
      ratio:t===active&&ui.current?ui.progress():t.position?.ratio,format:t.format}))};
  }
  async function restoreWorkspace(state){
    if(!ui.vault||busy||host.loading()||!Array.isArray(state?.items))return false;
    const restored=[];let target=null;
    state.items.slice(0,80).forEach((item,i)=>{
      if(!item||typeof item.path!=='string'||item.path&&!host.file(item.path))return;
      const t=entry(item.path);
      if(Number.isFinite(item.ratio))t.position={ratio:item.ratio};
      if(Number.isFinite(item.format))t.format=item.format;
      restored.push(t);if(i===state.current)target=t;
    });
    if(!target?.path)target=restored.find(t=>t.path);
    if(!target){ui.toast('此工作区中的文件均已移动或删除。');return false}
    busy=true;capture();
    try{
      await host.switchTab(target,()=>{
        for(const t of tabs)remember(t);
        tabs=restored;active=target;remembered='';
      });
      render();persist();return active===target;
    }catch(e){fail(e);return false}
    finally{busy=false}
  }
  return {reset,sync,persist,capture,open,newWindow,render,hideMenu,rename,snapshotWorkspace,restoreWorkspace};
};
