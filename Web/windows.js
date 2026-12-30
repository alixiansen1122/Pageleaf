'use strict';
window.leafCommands.push(['nativeOptions','窗口与快捷键','window','迷你 托盘 记忆 置顶 更新 系统']);
window.leafCommands.push(['miniReader','切换迷你阅读','pin','迷你 置顶 悬浮',true]);
window.nativeOptions=(()=>{
  const {panel,el,button}=library,$=id=>document.getElementById(id);
  let commands=[],execute=null,initial=true,primary=false;
  window.bindWindowCommands=(items,run)=>{commands=items;execute=run};
  const pick=()=>reader.prefs.shell||{};
  const mini=async()=>{
    if(!document.body.classList.contains('mini-reader')&&(!reader.current||reader.shelfVisible()))return;
    if(document.body.classList.contains('focus-mode'))return reader.toast('请先退出专注阅读。');
    try{await api('window',{action:'mini'})}catch(e){reader.toast(e.message)}
  };
  window.miniReader={open:mini};
  const restore=button('退出迷你',mini);
  restore.id='restoreMini';restore.title='恢复原窗口';
  $('windowActions').before(restore);
  const settings=button('窗口与快捷键',open,'row link-row');
  settings.id='openWindowOptions';$('showStudio').after(settings);
  $('toast').setAttribute('role','status');$('toast').setAttribute('aria-live','polite');
  $('scroller').setAttribute('role','region');
  $('deskPage').setAttribute('role','region');
  $('deskPage').setAttribute('aria-label','工作区内容');
  window.addEventListener('windowState',e=>{
    if(typeof e.detail.miniMode==='boolean')document.body.classList.toggle('mini-reader',e.detail.miniMode);
  });
  window.addEventListener('shelfVisibility',e=>{
    if(e.detail.open&&document.body.classList.contains('mini-reader'))mini();
  });
  window.addEventListener('rememberWindow',e=>{
    if(!primary||!pick().remember||document.body.dataset.private==='true')return;
    if(JSON.stringify(pick().rect)===JSON.stringify(e.detail))return;
    reader.prefs.shell={...pick(),rect:e.detail};reader.save({settings:reader.prefs});
  });
  window.addEventListener('shellReady',async e=>{
    primary=e.detail.primary;
    if(!e.detail.interactive)return;
    const p=pick();
    await api('windowOptions',{...p,initial});initial=false;
    if(primary&&p.updates&&e.detail.first){
      try{
        const latest=await api('updates');
        if(latest.newer&&primary)reader.toast('页间 '+latest.version+' 已发布，可在设置中检查更新。');
      }catch{/* An optional update check must never block opening a library. */}
    }
  });
  const shortcut=e=>{
    const key=e.key.toUpperCase();
    if(!e.ctrlKey&&!e.altKey||e.metaKey||!/^(?:[A-Z0-9]|F(?:[1-9]|1[0-2]))$/.test(key))return '';
    return [e.ctrlKey?'Ctrl':'',e.altKey?'Alt':'',e.shiftKey?'Shift':'',key].filter(Boolean).join('+');
  };
  const builtin=c=>c.keys?.replaceAll(' ','+').toUpperCase();
  function open(){
    $('settingsBox').close();
    const {dlg,main,aside,foot,out}=panel('windowPrefs','窗口与快捷键');
    const draft={...pick()},keys={...reader.prefs.keymap};
    aside.append(el('h3','桌面行为'));
    for(const [k,name] of Object.entries({tray:'最小化到系统托盘',remember:'记住主窗口大小与位置',updates:'启动时检查更新',contrast:'增强文字对比度'})){
      const row=el('label'),input=el('input');input.type='checkbox';input.id='native-'+k;input.checked=!!draft[k];
      input.onchange=()=>{draft[k]=input.checked};
      row.append(input,name);aside.append(row);
    }
    aside.append(el('p','托盘图标可单击恢复。启动检查仅在普通主窗口连接 GitHub，不会自动下载。'));
    if(reader.current&&!reader.shelfVisible())aside.append(button(document.body.classList.contains('mini-reader')?'恢复窗口':'迷你阅读',()=>{dlg.close();mini()}));
    if(document.body.dataset.private!=='true'&&!reader.vault?.single){
      const publish=button('用本库收藏替换任务列表',()=>jump(true));
      publish.disabled=!reader.vault?.bookmarks?.length;
      async function jump(add){
        try{
          const n=await api('publishJumpTasks',add?{items:reader.vault.bookmarks.slice(0,10)}:{});
          out.textContent=add?'已提交 '+n+' 项。显示数量由 Windows 决定。':'已清除页间任务列表。';
        }catch(e){out.textContent=e.message}
      }
      aside.append(el('h3','任务栏跳转列表'),el('p','将前 10 项收藏的文件名和路径交给 Windows 保存，点击后以单文件方式预览。请在此单独清除。'),
        publish,button('清除任务列表',()=>jump(false)));
    }
    const list=el('div');list.id='nativeShortcuts';
    const filter=el('input');filter.type='search';filter.placeholder='筛选命令';filter.setAttribute('aria-label',filter.placeholder);
    main.append(el('h3','附加快捷键'),el('p','选择右侧按键框后按组合键。支持 Ctrl 或 Alt 配合字母、数字或功能键，允许增加 Shift。按退格清除。'),filter,list);
    function render(){
      list.replaceChildren();const term=filter.value.trim().toLowerCase();
      for(const c of commands){
        if(!(c.title+' '+c.alias+' '+(keys[c.id]||'')).toLowerCase().includes(term))continue;
        const row=el('label',null,'shortcut-row'),input=el('input');
        input.readOnly=true;input.value=keys[c.id]||'';input.placeholder='按下组合键';input.setAttribute('aria-label',c.title+'附加快捷键');
        input.onkeydown=e=>{
          if(['Escape','Tab','Shift','Control','Alt','Meta'].includes(e.key))return;
          e.stopPropagation();e.preventDefault();out.textContent='';
          if(e.key==='Backspace'||e.key==='Delete'){delete keys[c.id];input.value='';return}
          const value=shortcut(e);
          if(!value){out.textContent='请使用 Ctrl 或 Alt 组合键。';return}
          const dupe=commands.find(t=>t.id!==c.id&&(keys[t.id]===value||builtin(t)===value.toUpperCase()));
          if(dupe){out.textContent='此按键已用于「'+dupe.title+'」。';return}
          if(/^(?:Ctrl\+(?:[AXCVZWY0-9]|Shift\+[TW])|Alt\+F4)$/.test(value)){
            out.textContent='此按键由系统或常规编辑操作保留。';return;
          }
          keys[c.id]=input.value=value;
        };
        row.append(el('span',c.title),el('small',c.keys),input);list.append(row);
      }
    }
    filter.oninput=render;render();
    foot.append(button('清空附加按键',()=>{for(const k of Object.keys(keys))delete keys[k];render()}),
      button('应用',async()=>{
        try{
          if(!draft.remember)delete draft.rect;
          reader.prefs.shell=draft;reader.prefs.keymap=keys;
          await api('save',{settings:reader.prefs});await api('windowOptions',draft);
          setContrast();dlg.close();
        }catch(e){out.textContent=e.message}
      },'primary'));
    dlg.showModal();
  }
  function setContrast(){document.body.classList.toggle('text-contrast',!!pick().contrast)}
  window.addEventListener('shellReady',setContrast);
  window.addEventListener('readerClose',e=>{if(e.detail.clear)document.body.classList.remove('text-contrast')});
  window.addEventListener('keydown',e=>{
    if(e.isComposing||!window.reader||e.defaultPrevented||document.querySelector('dialog[open]')||
       e.target.closest?.('textarea,input,select,[contenteditable=true]'))return;
    const key=shortcut(e);if(!key)return;
    const c=commands.find(x=>reader.prefs.keymap?.[x.id]===key&&x.enabled());
    if(!c)return;
    e.stopImmediatePropagation();e.preventDefault();if(!e.repeat)execute(c);
  },true);
  return {open};
})();
