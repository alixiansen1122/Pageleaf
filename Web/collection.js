'use strict';
window.collection=(()=>{
  const {panel,el,button}=library,$=id=>document.getElementById(id);
  const states=['自动','待读','在读','已读','搁置'];
  const pick=(values,label)=>{
    const s=el('select');for(const v of values)s.add(new Option(v,v));
    s.setAttribute('aria-label',label);return s;
  };
  function edit(item,onSave){
    const {dlg,main,aside,foot,out}=panel('entryEditor','分类与封面');
    const v=reader.vault,old=v.shelf.catalog?.[item.path]||{},fields={};
    main.append(el('h2',item.title),el('p',item.path));
    function add(key,label,input){
      const box=el('label',null,'type-row');
      input.id='meta-'+key;box.append(el('span',label),input);
      if(old[key]!=null)input.value=old[key];main.append(box);fields[key]=input;
    }
    add('status','阅读状态',pick(states,'阅读状态'));
    for(const [key,title] of Object.entries({group:'书架分组',list:'阅读清单（逗号分隔）',author:'作者',year:'年份',series:'系列',caption:'封面标题',rank:'自定顺序'})){
      const input=el('input');input.maxLength=96;
      if(key==='rank'){input.type='number';input.min=0;input.max=99998}
      add(key,title,input);
    }
    const palette=pick(['自动','苔绿','砖红','靛蓝','落日','青瓷','暮紫','沙金','墨绿'],'封面配色');
    palette.selectedIndex=(old.palette??-1)+1;
    let pattern=old.pattern||0;
    const preview=el('div',null,'jacket');
    function paint(){
      const val=palette.selectedIndex-1;
      preview.replaceChildren(window.coverDesign(item,fields.caption.value,val,pattern));
    }
    preview.className='design-preview';
    aside.append(preview,palette,button('换一个图案',()=>{pattern+=391;paint()}),el('p','自选图片优先。可在书册详情中恢复默认封面以显示此设计。'));
    fields.caption.oninput=palette.onchange=paint;paint();
    const bookmark=el('input');bookmark.type='checkbox';bookmark.checked=v.bookmarks.includes(item.path);
    if(!item.folder){const box=el('label','收藏　');box.append(bookmark);foot.append(box)}
    foot.append(button('保存到本机',async()=>{
      if(reader.vault!==v)return;
      const info=Object.fromEntries(Object.entries(fields).map(([k,n])=>[k,n.value.trim()]));
      if(info.status==='自动')delete info.status;
      if(info.rank==='')delete info.rank;else info.rank=Math.max(0,Math.min(99998,Number(info.rank)));
      info.pattern=pattern;info.palette=palette.selectedIndex-1;
      v.shelf.catalog={...v.shelf.catalog,[item.path]:info};
      try{
        await api('save',{shelf:v.shelf});
        if(!item.folder&&bookmark.checked!==v.bookmarks.includes(item.path))reader.bookmark(item.path);
        dlg.close();onSave();
      }catch(e){out.textContent=e.message}
    },'primary'));
    dlg.showModal();
  }
  async function show(){
    if(!reader.vault||reader.vault.indexing)return reader.toast('请等待索引完成。');
    const v=reader.vault,{dlg,main,aside,actions,out,foot}=panel('collection','藏书馆',true);
    const mode=pick(['笔记库','书架分组','阅读清单','阅读状态','收藏分组','作者','年份','系列','标签','最近新增','最近更新'],'归类方式');
    const q=el('input');q.type='search';q.placeholder='书名、路径或作者';
    actions(mode,q);out.textContent='正在整理已打开的库…';
    const home=button('首页设置',()=>{
      const p=panel('homeModules','书架首页');p.aside.remove();
      for(const [k,name] of [['hideContinue','继续阅读'],['hideWork','知识与摘录入口'],['hideDemo','示例库入口']]){
        const row=el('label',null,'type-row'),box=el('input');box.type='checkbox';box.checked=!v.shelf[k];
        box.onchange=()=>{v.shelf[k]=!box.checked;reader.save({shelf:v.shelf});window.refreshShelf()};
        row.append(el('span',name),box);p.main.append(row);
      }
      p.dlg.showModal();
    });
    foot.append(home,button('检查当前库重复文件',async e=>{
      const b=e.currentTarget;b.disabled=true;out.textContent='正在对比同大小文件的内容…';
      try{
        const {groups,skipped}=await api('duplicates');
        if(!dlg.isConnected)return;
        main.replaceChildren(el('h2','重复文件 · 只读检查'));
        for(const group of groups)main.append(el('pre',group.join('\n')));
        out.textContent=groups.length+' 组内容一致，跳过 '+skipped+' 项（单项 128 MiB，总计 2 GiB）。';
        aside.replaceChildren(button('返回藏书馆',draw));
      }catch(e){out.textContent=e.message}finally{b.disabled=false}
    }));
    let libraries;
    try{libraries=await api('collections')}catch(e){out.textContent=e.message;return}
    if(!dlg.isConnected)return;
    const all=[];
    for(const lib of libraries){
      const saved=new Set(lib.bookmarks);
      for(const f of lib.entries){
        let dir=f.path,meta={};
        while(dir){meta={...lib.catalog?.[dir],...meta};const i=dir.lastIndexOf('/');dir=i<0?'':dir.slice(0,i)}
        const series=meta.series||f.series||f.title.match(/^(.+?)[\s·_-]*(?:第?[一二三四五六七八九十百0-9]+[册卷部集章]|[（(]\d+[）)])/)?.[1];
        all.push({...f,lib,meta,series,author:meta.author||f.author,year:meta.year||f.year||new Date(f.created).getFullYear(),saved:saved.has(f.path)});
      }
    }
    function draw(){
      const groups=new Map(),key=q.value.trim().toLowerCase(),type=mode.selectedIndex;
      let rows=all.filter(x=>!key||[x.title,x.path,x.author,x.series].join(' ').toLowerCase().includes(key));
      if(type>=9)rows=rows.sort((a,b)=>type===9?b.created-a.created:b.modified-a.modified).slice(0,200);
      else rows.sort((a,b)=>(a.meta.rank??99999)-(b.meta.rank??99999)||a.title.localeCompare(b.title,'zh-CN',{numeric:true}));
      for(const f of rows){
        if(type===4&&!f.saved)continue;
        const m=f.meta,labels=[[f.lib.name],[m.group],(m.list||'').split(/[,，]/),[m.status||'自动'],[m.group],[f.author],[f.year],[f.series],f.tags.length?f.tags:['未标注'],['最新 200 篇'],['最新 200 篇']][type];
        for(const label of new Set(labels)){
          const k=String(label||'未分类').trim();if(!groups.has(k))groups.set(k,[]);groups.get(k).push(f);
        }
      }
      main.replaceChildren();aside.replaceChildren();
      function display(b,k,items){
        for(const x of aside.children)x.classList.toggle('selected',b===x);
        main.replaceChildren(el('h2',k));main.scrollTop=0;let pos=0;
        const more=button('加载更多',append);
        function append(){
          more.remove();
          for(const f of items.slice(pos,pos+70)){
            const line=el('div',null,'collection-row');
            const open=button(f.title,async()=>{
              if(f.lib.root!==v.root){try{await api('switchWindow',{root:f.lib.root,path:f.path})}catch(e){out.textContent=e.message}return}
              workPages.close();reader.go(f.path);
            },'atlas-item');
            open.append(el('small',[f.lib.name,f.author,f.meta.status,f.path].filter(Boolean).join('　·　')));
            line.append(open);
            if(f.lib.root===v.root)line.append(button('分类',()=>edit(f,()=>{window.refreshShelf();show()})));
            main.append(line);
          }
          pos+=70;if(pos<items.length)main.append(more);
        }
        append();out.textContent=items.length+' 项　·　'+libraries.length+' 个已打开的库';
      }
      const entries=[...groups];let offset=0;
      function batch(){
        for(const [k,items] of entries.slice(offset,offset+100)){
          const b=button(k+'　'+items.length,()=>display(b,k,items));aside.append(b);
          if(aside.children.length===1)display(b,k,items);
        }
        offset+=100;
        if(offset<entries.length){const next=button('更多分组',()=>{next.remove();batch()});aside.append(next)}
      }
      batch();
      if(!groups.size)out.textContent='没有匹配的内容';
    }
    mode.onchange=q.oninput=draw;draw();
  }
  $('collectionEntry').onclick=show;
  return {edit,show};
})();
