'use strict';
window.compatibility=(()=>{
  const {panel,el,button}=library,$=id=>document.getElementById(id);
  const json=s=>{try{return JSON.parse(s)||{}}catch{return {}}};
  let styleOn=false;
  function decorate(root){
    root.classList.toggle('number-math',!!reader.vault?.shelf?.equations);
    for(const marker of root.querySelectorAll('[data-block]')){
      if(!marker.previousSibling?.textContent.trim()&&marker.parentNode?.tagName==='P'&&marker.parentNode.previousElementSibling)
        marker.parentNode.previousElementSibling.append(marker);
    }
    for(const n of root.querySelectorAll('a[data-anchor^="fn"]')){
      const target=Array.from(root.querySelectorAll('[id]')).find(t=>t.id===n.dataset.anchor);
      if(target)n.title=target.textContent.slice(0,600);
    }
  }
  function folder(b,p){
    const data=reader.vault?.shelf?.folderDecor?.[p];if(!data)return;
    if(/^#[a-f\d]{6}$/i.test(data.color))b.style.color=data.color;
    if(data.icon){const part=el('small',String(data.icon).slice(0,8));b.append(part)}
  }
  async function open(){
    const v=reader.vault;
    const {main,aside,foot,out,dlg}=panel('obsReport','Obsidian 兼容性',true);
    if(v.single){main.textContent='单文件预览不读取相邻设置。';return}
    const known=new Set(v.files.map(f=>f.path));
    try{
      const data=await api('obsidian');if(!dlg.isConnected)return;
      const looks=json(data.appearance),saved=new Set(),icons=json(data.icons),paint=json(data.colors);
      function walk(rows){
        if(!Array.isArray(rows))return;
        for(const r of rows){
          if(known.has(r?.path))saved.add(r.path);
          if(r?.items)walk(r.items);
        }
      }
      walk(json(data.bookmarks).items);
      main.append(el('h2',v.name),el('p','仅读取本库的常用配置。插件脚本不会执行，样式须通过本机排版规则检查。'));
      const rows=[['可浏览文件',known.size],['Canvas',v.files.filter(f=>/\.canvas$/i.test(f.path)).length],
        ['Bases',v.files.filter(f=>/\.base$/i.test(f.path)).length],['可用书签',saved.size],
        ['主题名称',looks.cssTheme||'默认'],['已启用的样式片段',Object.keys(data.snippets).length]];
      for(const [k,n] of rows)main.append(el('p',k+'　'+n,'report-line'));
      const merge=button('合并书签到收藏',async()=>{
        await api('save',{restoreBookmarks:[...saved]});out.textContent='已合并到本机收藏。';
      });
      merge.disabled=!saved.size;
      aside.append(merge,button('采用配色和字体',()=>{
        const opts={theme:looks.theme==='obsidian'?'dark':'light'};
        if(typeof looks.textFontFamily==='string'&&looks.textFontFamily)Object.assign(opts,{customFont:looks.textFontFamily.slice(0,90),font:'custom'});
        if(Number.isFinite(looks.baseFontSize))opts.size=Math.min(30,Math.max(14,looks.baseFontSize));
        reader.updateStyle(opts);out.textContent='已采用明暗模式和可用字体。';
      }),button('读取文件夹标记',async()=>{
        const decor=Object.create(null);
        for(const path of new Set([...Object.keys(icons),...Object.keys(paint)])){
          const icon=icons[path]?.iconName||icons[path],color=paint[path]?.color||paint[path]||icons[path]?.iconColor;
          if(typeof icon==='string'||typeof color==='string')decor[path]={icon:typeof icon==='string'?icon:'',color};
        }
        v.shelf.folderDecor=decor;await reader.save({shelf:v.shelf});
        for(const b of document.querySelectorAll('#tree [data-folder]'))folder(b,b.dataset.folder);
        out.textContent=Object.keys(decor).length+' 个标记，支持文字图标和六位色值。';
      }));
      const eq=button('',()=>{v.shelf.equations=!v.shelf.equations;reader.save({shelf:v.shelf});decorate($('content'));label()});
      const label=()=>eq.textContent=(v.shelf.equations?'关闭':'开启')+'公式编号';label();aside.append(eq);
      for(const [name,text] of Object.entries(data.snippets)){
        main.append(button('本次阅读应用 · '+name,()=>{
          try{applySnippet(text);styleOn=true;out.textContent='已临时应用。切换库时恢复。'}catch(e){out.textContent=e.message}
        }));
      }
      main.append(el('h3','本篇需检查'),el('p',reader.current?.title||'请选择笔记'));
      const warnings=document.querySelectorAll('#content .unresolved,#content .ambiguous,#content .pl-error,#content .pl-fallback');
      for(const n of [...warnings].slice(0,60))main.append(el('p',n.textContent.slice(0,160)));
      if(!warnings.length)main.append(el('p','未检测到未解析的链接或格式提示。'));
      foot.append(button('恢复自定义样式',restore));
    }catch(e){out.textContent=e.message}
  }
  function restore(){if(styleOn){applySnippet($('customCss').value||'');styleOn=false}}
  window.addEventListener('readerClose',restore);
  return {open,decorate,folder};
})();
