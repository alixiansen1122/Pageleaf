'use strict';
window.desks=(()=>{
  const {el,button,panel}=library,$=id=>document.getElementById(id);
  const dock=$('workspace'),paper=$('paper');
  const kinds={reference:'参考原文',links:'双链关系',marks:'本篇摘录',outline:'文章大纲',history:'最近阅读',navigator:'我的书库',relations:'局部图谱',inbox:'库内搜索',cards:'复习卡片',citations:'参考文献',tools:'阅读工具'};
  const sides={left:'左侧',right:'右侧',bottom:'下方'};
  const presets=[
    ['标准','目录和大纲',[]],
    ['沉浸','只显示正文',[]],
    ['漫游','双链和最近阅读',[['links','right',325],['history','left',235]]],
    ['研读','参考原文和本篇摘录',[['reference','right',370],['marks','bottom',190]]],
    ['对读','独立的第二篇笔记',[['reference','right',485]]],
    ['复习','本篇摘录和大纲',[['marks','right',330],['outline','left',230]]]
  ];
  const host=el('div',null,'desk-targets');
  let panels=[],active=false,drag=null,revision=0,descriptions=new Map();
  const current=()=>reader.current?.path;
  const notes=()=>reader.vault.files.filter(f=>/\.md$/i.test(f.path)&&!f.path.endsWith('.excalidraw.md'));
  const firstOther=()=>notes().find(f=>f.path!==current())?.path||'';
  const choice=(names,key,title)=>{
    const list=el('select');list.setAttribute('aria-label',title);list.title=title;
    for(const [k,v] of Object.entries(names))list.add(new Option(v,k));
    list.value=key;return list;
  };
  function textButton(title,tip,run){
    const b=button(title,run);b.title=tip;b.setAttribute('aria-label',tip);return b;
  }
  function persist(){
    if(!reader.vault)return;
    const shelf=reader.vault.shelf;
    shelf.layoutPanels=structuredClone(panels);shelf.layoutActive=active;
    reader.save({shelf});
  }
  function fit(){
    const side=panels.filter(p=>p.side!=='bottom');
    const narrow=innerWidth<820,available=Math.max(0,innerWidth-Math.min(492,innerWidth*.49));
    const width=side.reduce((sum,p)=>sum+p.size,0)||1;
    const factor=Math.min(1,available/width);
    dock.classList.toggle('desk-narrow',narrow);
    dock.classList.toggle('desk-active',active);
    for(const [node,p] of descriptions){
      const bottom=narrow||p.side==='bottom';
      node.dataset.edge=bottom?'bottom':p.side;
      const width=side.length===2?Math.min(available-156,Math.max(156,p.size*factor)):p.size*factor;
      node.style.setProperty('--panel-size',(narrow?Math.min(240,innerHeight*.48/Math.max(1,panels.length)):bottom?Math.min(innerHeight*.43,p.size):width)+'px');
      const split=node.querySelector('.desk-split');
      split.setAttribute('aria-orientation',bottom?'horizontal':'vertical');
      split.setAttribute('aria-valuenow',Math.round(p.size));
    }
    reader.layout();
  }
  function saveAndDraw(){persist();draw()}
  function move(p,side){
    if(!p||side===p.side)return;
    const other=panels.find(q=>q.side===side);
    if(other){other.side=p.side;[other.size,p.size]=[p.size,other.size]}
    else if(side==='bottom'||p.side==='bottom')p.size=side==='bottom'?210:345;
    p.side=side;saveAndDraw();
  }
  for(const [side,label] of Object.entries(sides)){
    const target=el('div','停靠到'+label);
    target.dataset.target=side;
    target.ondragover=e=>{if(drag){e.preventDefault();e.dataTransfer.dropEffect='move';target.classList.add('over')}};
    target.ondragleave=()=>target.classList.remove('over');
    target.ondrop=e=>{
      if(!drag)return;e.preventDefault();e.stopPropagation();
      const p=drag;drag=null;host.remove();target.classList.remove('over');move(p,side);
    };
    host.append(target);
  }
  function resize(split,p){
    const change=n=>{p.size=Math.max(150,Math.min(820,n));fit()};
    split.onpointerdown=e=>{
      if(e.button!==0)return;
      const bottom=p.side==='bottom'||innerWidth<820;
      if(innerWidth<820)return;
      e.preventDefault();split.setPointerCapture(e.pointerId);
      const start=p.size;
      split.onpointermove=m=>change(start+(bottom?e.clientY-m.clientY:(m.clientX-e.clientX)*(p.side==='left'?1:-1)));
      split.onlostpointercapture=()=>{split.onpointermove=null;persist()};
    };
    split.onkeydown=e=>{
      const delta={ArrowLeft:-1,ArrowUp:-1,ArrowDown:1,ArrowRight:1}[e.key];
      if(!delta)return;
      e.preventDefault();e.stopPropagation();change(p.size+delta*(p.side==='left'?16:-16));persist();
    };
  }
  function reference(p,body){
    const select=el('div',null,'ref-picker'),query=el('input'),matches=el('div'),page=el('div',null,'prose ref-text');
    const docs=reader.vault.files.filter(f=>/\.(md|pdf|epub)$/i.test(f.path)),map=new Map(docs.map(f=>[f.path,f.title]));
    if(!map.has(p.path))p.path=firstOther()||docs[0]?.path;
    if(!p.path){body.textContent='库中没有可供对读的 Markdown。';return}
    let token=0;
    query.type='search';query.setAttribute('aria-label','查找参考笔记');query.placeholder='查找笔记、PDF 或 EPUB';
    const jump=textButton('↗','在主栏打开参考笔记',()=>reader.go(p.path));
    const pop=textButton('⧉','在独立窗口对读',()=>desktop.newWindow(p.path,'',p.ratio||0));
    select.append(query,jump,pop,matches);matches.hidden=true;body.append(select,page);
    async function render(path,anchor){
      const seq=++token;matches.hidden=true;query.value=map.get(path);query.title=path;
      try{
        const note=await api('note',{path});
        if(token!==seq||!page.isConnected)return;
        if(p.path!==path){p.path=path;p.ratio=0;persist()}
        page.innerHTML=note.html;page.dataset.path=path;window.renderFormats(page);
        const target=anchor&&Array.from(page.querySelectorAll('[id]')).find(n=>n.id===anchor||n.textContent===anchor);
        for(const n of page.querySelectorAll('[id]'))n.removeAttribute('id');
        if(!page.querySelector('h1'))page.prepend(el('h1',note.title));
        window.enhance(page);
        if(target)target.scrollIntoView({block:'nearest'});
        else page.scrollTop=(p.ratio||0)*Math.max(0,page.scrollHeight-page.clientHeight);
      }catch(e){if(token===seq)page.textContent=e.message}
    }
    page.onscroll=()=>{p.ratio=page.scrollTop/Math.max(1,page.scrollHeight-page.clientHeight)};
    page.onclick=e=>{
      const link=e.target.closest('a,.ambiguous');if(!link)return;
      e.preventDefault();const path=link.dataset.path;
      if(map.has(path)&&!e.ctrlKey)render(path,link.dataset.anchor);
      else reader.openLink(link);
    };
    function list(){
      const q=query.value.toLowerCase().trim();matches.replaceChildren();
      for(const f of docs)if((f.path+' '+f.title).toLowerCase().includes(q)){
        const b=button(f.title,()=>render(f.path));b.append(el('small',f.path));matches.append(b);
        if(matches.children.length===50)break;
      }
      if(!matches.childElementCount)matches.textContent='没有找到这篇笔记。';
      matches.hidden=false;
    }
    query.oninput=list;
    query.onfocus=()=>{query.select();list()};
    query.onkeydown=e=>{
      if(e.key==='Enter'){matches.firstElementChild?.click();query.blur()}
      if(e.key==='Escape'){e.stopPropagation();matches.hidden=true;query.blur()}
    };
    select.onfocusout=()=>setTimeout(()=>{if(!select.matches(':focus-within'))matches.hidden=true},120);
    render(p.path);
  }
  function listContent(p,body){
    const v=reader.vault,n=reader.current;
    body.replaceChildren();if(!n)return;
    const row=(title,caption,fn)=>{
      const b=button(title,fn,'dock-link');if(caption)b.append(el('small',caption));body.append(b);
    };
    if(workbench.content(p,body,listContent))return;
    if(p.kind==='marks'){
      body.append(button('整理摘录',()=>learn.open()),button('复习',()=>study.open('review')));
      const items=v.study.marks.filter(m=>m.path===n.path);
      for(const m of items.slice(0,150))row(m.quote,m.comment||m.group,()=>study.jump(m.path,m));
      if(!items.length)body.append(el('p','选中正文后添加划线，摘录和批注会显示在这里。'));
    }else if(p.kind==='outline'){
      for(const node of $('outline').querySelectorAll('button'))row(node.textContent,'',()=>node.click());
      if(!body.children.length)body.append(el('p','这篇文章没有小标题。'));
    }else{
      const paths=(caption,values)=>{
        const unique=Array.from(new Set(values)).filter(path=>reader.file(path)&&path!==n.path);
        body.append(el('h4',caption+'　'+unique.length));
        for(const path of unique.slice(0,100))row(reader.file(path).title,path,()=>reader.go(path));
      };
      if(p.kind==='history')paths('阅读足迹',v.history);
      else{
        paths('文中链接',Array.from($('content').querySelectorAll('a[data-path]'),a=>a.dataset.path));
        paths('反向链接',(n.backlinks||[]).map(item=>item.path));
        body.append(button('查看局部图谱',()=>graph.open('local')),button('对照原文',()=>explore.open()));
      }
    }
  }
  function mount(p){
    const node=el('section',null,'desk-panel'),head=el('header'),body=el('div',null,'dock-list'),split=el('div',null,'desk-split');
    node.dataset.kind=p.kind;node.setAttribute('aria-label',kinds[p.kind]);descriptions.set(node,p);
    const grip=el('span','⠿','desk-grip');grip.draggable=true;grip.title='拖动面板到左侧、右侧或下方';
    grip.ondragstart=e=>{
      drag=p;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',kinds[p.kind]);
      requestAnimationFrame(()=>{if(drag)dock.append(host)});
    };
    grip.ondragend=()=>{drag=null;host.remove();for(const b of host.children)b.classList.remove('over')};
    const kind=choice(kinds,p.kind,'选择面板内容'),side=choice(sides,p.side,'停靠位置');
    kind.onchange=()=>{p.kind=kind.value;saveAndDraw()};side.onchange=()=>move(p,side.value);
    head.append(grip,kind,side,textButton('×','关闭面板',()=>{panels=panels.filter(q=>q!==p);if(!panels.length)active=false;saveAndDraw()}));
    split.setAttribute('role','separator');split.setAttribute('aria-label','调整面板大小');
    split.tabIndex=0;resize(split,p);
    node.append(head,body,split);
    if(p.side==='bottom')paper.append(node);
    else if(p.side==='left')paper.before(node);else paper.after(node);
    if(p.kind==='reference')reference(p,body);else listContent(p,body);
  }
  function draw(){
    revision++;
    for(const node of descriptions.keys())node.remove();
    descriptions.clear();
    if(reader.current)panels.forEach(mount);
    window.paperColor?.apply();
    $('deskToggle').setAttribute('aria-pressed',active);
    fit();
  }
  function apply(i){
    active=i!==0;
    panels=presets[i][2].map(([kind,side,size])=>({kind,side,size,path:kind==='reference'?firstOther():''}));
    saveAndDraw();
  }
  function read(items){
    const used=new Set();
    return structuredClone((Array.isArray(items)?items:[]).filter(p=>{
      if(!p||!Object.hasOwn(kinds,p.kind)||!Object.hasOwn(sides,p.side)||used.has(p.side)||!Number.isFinite(p.size))return false;
      used.add(p.side);return true;
    }).slice(0,3));
  }
  function open(){
    const v=reader.vault;if(!v||!current())return;
    workPages.close();reader.hideStyle();
    const {dlg,main,aside,foot,out}=panel('deskPicker','阅读工作区');
    const choose=items=>{
      active=true;
      panels=items.map(([kind,side,size])=>({kind,side,size,path:kind==='reference'?firstOther():''}));
      dlg.close();saveAndDraw();
    };
    const modes=el('nav',null,'desk-modes');
    modes.setAttribute('aria-label','工作环境');
    workbench.environments.forEach(([title,desc,items],i)=>{
      const b=button('',()=>choose(items));b.dataset.environment=i;
      b.append(el('strong',title),el('small',desc));modes.append(b);
    });
    main.append(el('h3','工作环境'),modes,el('h3','基础布局'));
    const grid=el('div',null,'desk-grid');
    presets.forEach(([name,desc,items],i)=>{
      const b=button('',()=>{dlg.close();apply(i)}),diagram=el('div',null,'mini-desk');
      b.dataset.preset=i;
      for(const edge of ['left','center','right','bottom'])if(edge==='center'||!i&&edge!=='bottom'||items.some(t=>t[1]===edge))diagram.append(el('i',null,edge));
      b.append(diagram,el('strong',name),el('small',desc));grid.append(b);
    });
    main.append(grid,el('p','拖动面板顶端的手柄可换边。分隔线支持拖动和方向键。'));
    const name=el('input');name.maxLength=32;name.placeholder='工作区名称';name.setAttribute('aria-label',name.placeholder);
    let saved=v.shelf.desks||[];
    const render=()=>{
      aside.replaceChildren(el('h3','已保存的工作区'));
      if(!saved.length)aside.append(el('p','保存后可恢复此库的标签、阅读进度和面板布局。'));
      for(const desk of saved){
        const row=el('div',null,'saved-desk');
        const load=button(desk.name,async()=>{
          dlg.close();
          if(!await desktop.restoreWorkspace(desk.workspace))return;
          active=desk.active;panels=read(desk.panels);saveAndDraw();
        });
        const remove=textButton('×','删除此工作区',()=>{
          if(remove.textContent!=='确认'){remove.textContent='确认';return}
          v.shelf.desks=saved=saved.filter(s=>s!==desk);persist();render();
        });
        load.append(el('small',desk.workspace.items.length+' 个标签'));row.append(load,remove);aside.append(row);
      }
    };
    function save(){
      const label=name.value.trim();
      if(!label){out.textContent='请先输入名称。';name.focus();return}
      if(saved.some(d=>d.name===label)){out.textContent='名称已存在。';return}
      if(saved.length>=20){out.textContent='最多保存 20 个工作区。';return}
      const desk={name:label,active,panels:structuredClone(panels),workspace:desktop.snapshotWorkspace()};
      v.shelf.desks=saved=[desk,...saved];persist();name.value='';out.textContent='已保存';render();
    }
    name.onkeydown=e=>{if(e.key==='Enter')save()};
    const edge=Object.keys(sides).find(k=>!panels.some(p=>p.side===k));
    if(edge)foot.prepend(button('＋ 添加面板',()=>{dlg.close();active=true;panels.push({kind:'tools',side:edge,size:edge==='bottom'?210:270});saveAndDraw()}));
    foot.append(name,button('保存当前工作区',save,'primary'));render();reader.present('deskPicker');
  }
  window.addEventListener('readerVault',()=>{
    const shelf=reader.vault.shelf;panels=read(shelf.layoutPanels);active=!!shelf.layoutActive;draw();
  });
  window.addEventListener('readerNote',()=>{
    if(!descriptions.size||!reader.current)draw();
    else for(const [node,p] of descriptions)if(p.kind!=='reference')listContent(p,node.querySelector('.dock-list'));
  });
  window.addEventListener('bookmarksChanged',()=>{
    for(const [node,p] of descriptions)if(p.kind==='navigator')listContent(p,node.querySelector('.dock-list'));
  });
  window.addEventListener('studyChanged',()=>{
    for(const [node,p] of descriptions)if(['marks','cards','tools'].includes(p.kind))listContent(p,node.querySelector('.dock-list'));
  });
  window.addEventListener('readerClose',()=>{active=false;panels=[];draw()});
  window.addEventListener('movedFiles',e=>{
    const dest=e.detail;
    for(const d of reader.vault.shelf.desks||[])for(const item of [...d.panels,...d.workspace.items])if(item.path)item.path=dest(item.path);
    for(const item of panels)if(item.path)item.path=dest(item.path);
    reader.vault.shelf.layoutPanels=structuredClone(panels);
  });
  window.addEventListener('vaultUpdated',()=>{const id=++revision;setTimeout(()=>{if(revision===id&&panels.length)draw()},140)});
  window.addEventListener('resize',()=>{if(active)fit()});
  $('deskToggle').onclick=open;
  return {open,apply};
})();
