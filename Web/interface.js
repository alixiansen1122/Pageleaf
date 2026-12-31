'use strict';
// Keep the reader mounted so opening another page never resets the scroll position.
window.workPages=(()=>{
  const $=id=>document.getElementById(id), desk=$('desk'), page=$('deskPage');
  let origin=null;
  const active=()=>!desk.hidden;
  function unmount(){
    const old=page.firstElementChild;
    if(old){old.remove();old.dispatchEvent(new Event('close'))}
  }
  function close(){
    if(!active())return;
    unmount();desk.hidden=true;document.body.classList.remove('working');
    $('home').inert=false;$('reader').inert=window.reader.shelfVisible();
    const target=origin?.isConnected&&origin.getClientRects().length?origin:window.reader.shelfVisible()?$('libraryMenu'):$('scroller');
    target.focus({preventScroll:true});origin=null;
    window.dispatchEvent(new Event('deskClosed'));
  }
  function show(key,node){
    if(!active()){
      origin=document.activeElement;
      window.dispatchEvent(new Event('deskOpening'));
      $('home').inert=$('reader').inert=true;
      desk.hidden=false;document.body.classList.add('working');
    }
    if(node!==page.firstElementChild){unmount();page.append(node)}
    $('deskName').textContent=reader.vault.name;
    $('deskBack').querySelector('span').textContent=reader.shelfVisible()?'返回书架':'返回阅读';
    desk.dataset.page=key;
    for(const button of $('deskNav').children){
      if(button.dataset.page===key){
        button.setAttribute('aria-current','page');button.focus({preventScroll:true});
      }else button.removeAttribute('aria-current');
    }
  }
  $('deskBack').onclick=close;
  window.addEventListener('readerClose',close);
  return {show,close,active};
})();

window.createInterface=(ui,host)=>{
  const $=id=>document.getElementById(id),{el,button}=window.library,work=window.workPages;
  const click=id=>()=>$(id).click();
  const page=id=>()=>host.invoke(id);
  const layout=value=>()=>document.querySelector('#stylePanel [data-pref="layout"] [data-value="'+value+'"]').click();
  const query=$('commandQuery'),list=$('commandList'),bar=$('readingTools'),editor=$('toolbarEditor');
  const inBook=()=>!!ui.vault,reading=host.canRead;
  for(const b of $('deskNav').children)b.onclick=page(b.dataset.page);
  window.addEventListener('deskOpening',()=>{
    host.stop();host.hideTools();host.hidePreview();ui.hideStyle();$('toast').hidden=true;
    desktop.hideMenu();window.dispatchEvent(new Event('flushPosition'));
  });
  const commands=[];
  const register=(id,title,icon,run,keys='',enabled=()=>true,alias='')=>{
    commands.push({id,title,icon,run,keys,enabled,alias});
  };
  register('search','搜索笔记','search',host.search,'Ctrl K',inBook,'全库 正文 搜索 search');
  register('collection','藏书馆','library',page('collection'),'',inBook,'作者 年份 书架 书单 重复文件');
  register('atlas','知识地图与时间轴','local',page('atlas'),'',inBook,'孤立笔记 失效内链 标签');
  register('explore','知识漫游与对照','network',page('explore'),'',reading,'相关笔记 未读 差异 对比 路线');
  register('desks','阅读工作区','grid',()=>desks.open(),'',reading,'工作台 研读 对读 面板 布局 休闲阅读 知识探索 学术研究 学习复习');
  register('learning','摘录集与复习计划','review',()=>window.learn.open(),'',inBook,'专注计时 分类 Anki 学习');
  register('notes','划线与批注','pen',page('notes'),'',inBook,'摘录 高亮 标注 导出');
  register('records','阅读档案与备份','history',page('records'),'',inBook,'目标 海报 恢复 统计 CSV');
  register('review','卡片复习','review',page('review'),'',inBook);
  register('stats','阅读统计','stats',page('stats'),'',inBook,'热图 时长');
  register('global','全局图谱','network',page('global'),'',inBook,'关系 网络 graph');
  register('local','局部图谱','local',page('local'),'',reading);
  register('bind','编排与连续阅读','book',page('bind'),'',inBook,'成书 章节 导出 PDF EPUB HTML');
  register('toolbar','自定义阅读工具栏','tune',customize,'',undefined,'排序 隐藏 按钮');
  register('print','中文排版与方案','style',()=>window.printStyle.open(),'',reading,'字体 书斋 期刊 宣纸 字距');
  register('studio','外观与扩展包','style',page('studio'),'',undefined,'主题 配色');
  register('commands','扩展命令','layers',page('commands'),'',()=>!$('customActions').hidden);
  register('open','打开笔记库','folderOpen',()=>ui.openVault(),'Ctrl O');
  register('file','快速预览单个文件','file',click('quickFile'),'Ctrl Shift O');
  register('demo','试读观星笔记','book',click('openDemo'),'',()=>!inBook(),'示例');
  register('home','切换书架与正文','library',host.goHome,'Ctrl Shift H',inBook);
  register('new','新建标签页','plus',click('newTab'),'Ctrl T',inBook);
  register('newWindow','新建窗口','window',click('newWindow'),'Ctrl N');
  register('pop','在新窗口阅读当前笔记','window',()=>desktop.newWindow(ui.current.path,'',ui.progress()),'Ctrl Shift N',reading);
  register('pin','切换窗口置顶','pin',click('onTop'));
  register('stackToggle','堆叠阅读','layers',click('stackToggle'),'Ctrl Shift L',reading,'并排 双链');
  register('bookMark','收藏或取消收藏','bookmark',click('bookMark'),'Ctrl D',reading,'书签');
  register('openFind','页内查找','find',click('openFind'),'Ctrl F',reading,'搜索');
  register('appearance','阅读样式','style',click('appearance'),'',reading,'字体 字号 版心 行距');
  register('focus','切换专注阅读','expand',host.fullscreen,'F11',reading,'全屏 沉浸');
  register('left','开关文件侧栏','panel',click('toggleLeft'),'Ctrl B',reading);
  register('right','开关大纲与反链','panel',click('toggleRight'),'Ctrl Shift B',reading);
  register('scroll','滚动阅读','list',layout('scroll'),'',reading);
  register('single','单页阅读','file',layout('single'),'',reading);
  register('double','双页阅读','book',layout('double'),'',reading);
  register('auto','自动阅读或暂停','play',click('startAuto'),'Ctrl J',reading,'自动滚动');
  register('quiet','切换静读时自动隐藏工具栏','collapse',click('quietTools'));
  register('motion','切换减少界面动效','tune',click('reduceMotion'));
  register('reset','恢复默认侧栏宽度','panel',click('resetPanes'));
  register('settings','设置','settings',page('settings'),'');
  register('keys','键盘快捷键','keyboard',()=>ui.present('keysBox'),'Ctrl /');
  register('leave','关闭当前笔记库','exit',page('leave'),'',inBook);
  register('palette','命令面板','command',palette,'Ctrl P');
  for(const [id,title,icon,alias,readerOnly] of window.leafCommands)
    register(id,title,icon,()=>window[id].open(),'',readerOnly?reading:inBook,alias);
  const slot=$('toolsMenu').querySelector('[data-command=collection]');
  for(const [id,title,icon,,readerOnly] of window.leafCommands){
    const b=button(title,()=>{host.hideTools();window[id].open()});b.prepend(ui.icon(icon));b.dataset.leaf=id;
    if(readerOnly)b.dataset.needsNote='true';
    slot.before(b);
  }
  const lookup=new Map(commands.map(c=>[c.id,c]));
  window.bindWindowCommands?.(commands,run);
  let matches=[],selected=0;
  function run(c){
    if(!c?.enabled())return;
    if($('palette').open)$('palette').close();
    if(!['atlas','notes','records','stats','review','settings','keys','toolbar','studio','motion','quiet','pin','newWindow','file','commands'].includes(c.id))work.close();
    c.run();
  }
  function highlight(index){
    if(!matches.length)return;
    selected=(index+matches.length)%matches.length;
    for(const [i,b] of [...list.children].entries())b.setAttribute('aria-selected',String(i===selected));
    const current=list.children[selected];
    query.setAttribute('aria-activedescendant',current.id);current.scrollIntoView({block:'nearest'});
  }
  function render(){
    const terms=query.value.trim().toLowerCase().replaceAll('+',' ').split(/\s+/);
    matches=commands.filter(c=>c.id!=='palette'&&c.enabled()&&terms.every(t=>(c.title+' '+c.alias+' '+c.keys+' '+c.id).toLowerCase().includes(t)));
    list.replaceChildren();query.removeAttribute('aria-activedescendant');
    for(const c of matches){
      const b=button('',()=>run(c));b.id='cmd-'+c.id;b.setAttribute('role','option');b.tabIndex=-1;
      b.append(ui.icon(c.icon),el('span',c.title));
      if(c.keys)b.append(el('kbd',c.keys));
      b.onmousedown=e=>e.preventDefault();list.append(b);
    }
    if(!matches.length)list.append(el('p','没有找到命令，试试「外观」或「设置」。'));
    $('commandCount').textContent=matches.length+' 条命令';
    list.scrollTop=0;highlight(0);
  }
  function palette(){
    if($('palette').open){$('palette').close();return}
    desktop.hideMenu();query.value='';ui.present('palette');render();query.focus();
  }
  $('paletteButton').onclick=palette;
  query.oninput=render;
  query.onkeydown=e=>{
    if(e.isComposing)return;
    if(e.key==='ArrowDown')highlight(selected+1);
    else if(e.key==='ArrowUp')highlight(selected-1);
    else if(e.key==='Enter')run(matches[selected]);
    else return;
    e.preventDefault();
  };
  $('palette').addEventListener('close',()=>{if(!$('palette').open){query.value='';list.replaceChildren();matches=[]}});
  document.addEventListener('keydown',e=>{
    if(e.isComposing||e.defaultPrevented)return;
    const key=e.key.toLowerCase(),ctrl=e.ctrlKey&&!e.altKey;
    if(ctrl&&key==='p'&&!document.querySelector('dialog[open]:not(#palette)')){
      e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)palette();return;
    }
    if(!work.active()||document.querySelector('dialog[open]'))return;
    if(key==='escape'||(ctrl&&key==='w'&&!e.shiftKey)||(e.altKey&&key==='arrowleft')){
      work.close();e.preventDefault();e.stopImmediatePropagation();
    }else if(ctrl&&key==='k'){e.preventDefault();host.search()}
    else if(ctrl&&e.shiftKey&&key==='h'){e.preventDefault();work.close();host.goHome()}
  },true);
  const initial=['stackToggle','bookMark','openFind','appearance','focus'];
  const tools=[...initial,'search','notes','atlas','records','review','stats','bind','global','local','auto','palette','settings','print','collection','explore','learning','desks'];

  const validate=value=>Array.isArray(value)?[...new Set(value.filter(k=>tools.includes(k)))]:initial.slice();
  const items=new Map();
  for(const key of tools){
    const c=lookup.get(key);
    let b=initial.includes(key)?$(key):null;
    if(!b){
      b=button('',()=>run(c),'icon');b.append(ui.icon(c.icon));b.title=c.title+(c.keys?' ('+c.keys+')':'');
      b.setAttribute('aria-label',c.title);
    }
    b.dataset.tool=key;items.set(key,b);
  }
  let order=[];
  function fit(){
    const max=Math.max(3,Math.floor((innerWidth-460)/38));
    const visible=new Set(order.slice(0,max));
    for(const [key,b] of items)b.hidden=!visible.has(key);
  }
  function update(){
    order=validate(ui.prefs.toolbar);
    for(const key of [...order,...tools.filter(t=>!order.includes(t))])bar.append(items.get(key));
    fit();
  }
  function overflow(shelf){
    for(const b of document.querySelectorAll('#toolsMenu [data-needs-note]'))b.hidden=shelf;
    const box=$('extraTools');box.replaceChildren();
    if(!shelf)for(const key of order){
      const b=items.get(key),c=lookup.get(key);if(!b.hidden)continue;
      const item=button(c.title,()=>{host.hideTools();run(c)});item.prepend(ui.icon(c.icon));box.append(item);
      item.disabled=b.disabled;
    }
    box.hidden=!box.children.length;
  }
  window.addEventListener('resize',()=>{fit();host.hideTools()});
  let draft,checked,dragged;
  function drawTools(focus){
    const box=$('toolbarChoices');box.replaceChildren();
    function move(key,index){
      if(index<0||index>=draft.length)return;
      draft.splice(draft.indexOf(key),1);draft.splice(index,0,key);drawTools(key);
    }
    for(const [i,key] of draft.entries()){
      const c=lookup.get(key),row=el('div',null,'tool-choice'),label=el('label'),input=el('input');
      input.type='checkbox';input.checked=checked.has(key);input.onchange=()=>input.checked?checked.add(key):checked.delete(key);
      label.append(input,ui.icon(c.icon),el('span',c.title));row.append(label);
      row.dataset.tool=key;row.draggable=true;
      for(const [dir,icon,title] of [[-1,'up','上移'],[1,'down','下移']]){
        const arrow=button('',()=>move(key,i+dir),'icon sm');arrow.append(ui.icon(icon));arrow.disabled=!draft[i+dir];
        arrow.setAttribute('aria-label',title+c.title);row.append(arrow);
      }
      row.ondragstart=e=>{dragged=key;e.dataTransfer.setData('application/x-pageleaf-tool',key);e.dataTransfer.effectAllowed='move'};
      row.ondragover=e=>{
        if(!dragged||key===dragged)return;
        e.preventDefault();row.dataset.drop=draft.indexOf(dragged)<i?'after':'before';
      };
      row.ondragleave=()=>delete row.dataset.drop;
      row.ondragend=()=>{dragged=null;for(const r of box.children)delete r.dataset.drop};
      row.ondrop=e=>{if(!dragged)return;e.preventDefault();const id=dragged;dragged=null;move(id,i)};
      box.append(row);
      if(key===focus)input.focus({preventScroll:true});
    }
    if(focus)box.querySelector('[data-tool="'+focus+'"]').scrollIntoView({block:'nearest'});
  }
  function reset(keys){
    checked=new Set(keys);draft=[...keys,...tools.filter(k=>!checked.has(k))];dragged=null;drawTools();$('toolbarChoices').scrollTop=0;
  }
  function customize(){ui.present('toolbarEditor');reset(order)}
  $('editToolbar').onclick=customize;
  $('restoreBar').onclick=()=>reset(initial);
  $('applyBar').onclick=()=>{
    ui.prefs.toolbar=draft.filter(key=>checked.has(key));update();ui.save({settings:ui.prefs});editor.close();
  };
  const picture=$('picture'),viewer=$('pictureView');
  let zoom=1;
  function pictureSize(ratio){
    zoom=Math.min(6,Math.max(.001,ratio));
    picture.style.width=Math.round(picture.naturalWidth*zoom)+'px';
    $('pictureFit').textContent=Math.round(zoom*100)+'% · 适应';
  }
  function fitPicture(){
    if(!picture.naturalWidth)return;
    const box=picture.parentElement;
    pictureSize(Math.min(1,(box.clientWidth-32)/picture.naturalWidth,(box.clientHeight-32)/picture.naturalHeight));
  }
  $('pictureFit').onclick=fitPicture;
  $('pictureSmaller').onclick=()=>pictureSize(zoom/1.3);
  $('pictureLarger').onclick=()=>pictureSize(zoom*1.3);
  viewer.addEventListener('close',()=>{if(!viewer.open)picture.removeAttribute('src')});
  window.showPicture=img=>{
    picture.onload=fitPicture;
    picture.alt=img.alt;$('pictureLabel').textContent=img.alt||'图片';
    ui.present('pictureView');picture.src=img.currentSrc||img.src;
  };
  return {palette,customize,update,validate,overflow};
};
