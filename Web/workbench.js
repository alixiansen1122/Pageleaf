'use strict';
window.workbench=(()=>{
  const {el,button}=library,$=id=>document.getElementById(id);
  const environments=[
    ['休闲阅读','仅显示正文',[]],
    ['知识探索','目录与局部图谱',[['navigator','left',226],['relations','right',284],['tools','bottom',182]]],
    ['学术研究','引文与对照原文',[['citations','left',230],['reference','right',425],['tools','bottom',185]]],
    ['学习复习','摘录与卡片',[['outline','left',215],['cards','right',300],['marks','bottom',192]]]
  ];
  const dir=path=>path.slice(0,Math.max(0,path.lastIndexOf('/')));
  function entry(body,caption,small,run){
    const b=button(caption,run,'dock-link');
    if(small)b.append(el('small',small));
    body.append(b);return b;
  }
  function navigator(body){
    const v=reader.vault,folder=dir(reader.current.path);
    const nav=el('div',null,'bench-actions');
    nav.append(button('书架',()=>$('goHome').click()),button('装订成书',()=>library.bind(folder)),button('分类',()=>collection.show()));
    body.append(nav);
    const group=(name,items)=>{
      if(!items.length)return;
      body.append(el('h4',name+'　'+items.length));
      for(const f of items.slice(0,60)){
        const b=entry(body,f.title,'',()=>reader.go(f.path));b.title=f.path;
        if(f.path===reader.current.path)b.setAttribute('aria-current','page');
      }
    };
    group(folder.split('/').pop()||'根目录',reader.folderNotes(folder));
    group('收藏',v.bookmarks.map(reader.file).filter(Boolean));
    body.append(button('打开文件树',()=>$('toggleLeft').click()));
  }
  function relations(body){
    const n=reader.current,links=new Map();
    const outgoing=new Set(Array.from($('content').querySelectorAll('a[data-path]'),a=>a.dataset.path));
    const incoming=new Set((n.backlinks||[]).map(b=>b.path));
    for(const path of new Set([...outgoing,...incoming])){
      const f=reader.file(path);
      if(f&&path!==n.path)links.set(path,f);
    }
    const label=f=>incoming.has(f.path)?outgoing.has(f.path)?'相互引用':'反向链接':'文中链接';
    const ns='http://www.w3.org/2000/svg';
    const svg=(tag,attrs,text)=>{
      const s=document.createElementNS(ns,tag);
      for(const [k,v] of Object.entries(attrs))s.setAttribute(k,v);
      if(text)s.textContent=text;return s;
    };
    const map=svg('svg',{viewBox:'0 0 260 214',role:'img','aria-label':'本篇与直接关联的笔记'});
    const node=(x,y,f,center)=>{
      const g=svg('g',{'data-node':center?'center':'link'});
      g.append(svg('title',{},f.title),svg('circle',{cx:x,cy:y,r:center?9:5}),
        svg('text',{x,y:y+(center?25:20),'text-anchor':'middle'},Array.from(f.title).length>6?Array.from(f.title).slice(0,5).join('')+'…':f.title));
      if(!center)g.onclick=()=>reader.go(f.path);
      map.append(g);
    };
    const sample=[...links.values()].slice(0,6);
    sample.forEach((f,i)=>{
      const a=i*Math.PI*2/sample.length-Math.PI/2;
      const x=130+90*Math.cos(a),y=96+77*Math.sin(a);
      map.prepend(svg('line',{x1:130,y1:96,x2:x,y2:y,'stroke-dasharray':outgoing.has(f.path)?'none':'4 3'}));
      node(x,y,f,false);
    });
    node(130,96,n,true);
    body.append(map,button('展开图谱',()=>graph.open('local')),button('知识地图',()=>maps.open()));
    if(!links.size)body.append(el('p','当前笔记没有直接关联的文章。'));
    else body.append(el('h4','关联笔记　'+links.size));
    for(const f of [...links.values()].slice(0,100))entry(body,f.title,label(f),()=>reader.go(f.path));
  }
  function inbox(p,body){
    const q=el('input'),result=el('div'),v=reader.vault;
    q.type='search';q.placeholder='搜索当前库，支持 tag: 和 title:';q.value=p.query||'';
    q.setAttribute('aria-label','工作台搜索');q.className='bench-query';
    const more=button('高级搜索',()=>{
      $('vaultSearch').click();$('searchInput').value=q.value;$('searchInput').dispatchEvent(new Event('input'));
    });
    let timer=0,id=0;
    q.oninput=()=>{
      clearTimeout(timer);result.replaceChildren();
      const seq=++id,query=q.value.trim();p.query=q.value;
      if(!query)return;
      timer=setTimeout(async()=>{
        if(!body.isConnected||v!==reader.vault)return;
        try{
          const rows=await api('search',{query});
          if(!body.isConnected||v!==reader.vault||seq!==id)return;
          if(!rows.length)result.append(el('p','没有匹配的笔记。'));
          for(const r of rows.slice(0,60))entry(result,r.title,r.snippet,()=>reader.navigate(r.path,{query}));
        }catch(e){if(seq===id)result.textContent=e.message}
      },180);
    };
    q.onkeydown=e=>{if(e.key==='Enter')result.querySelector('button')?.click()};
    body.append(q,more,result);q.oninput();
  }
  function cards(body){
    const all=reader.vault.study.marks.filter(m=>m.card).sort((a,b)=>a.card.due-b.card.due);
    const due=all.filter(m=>m.card.due<=Date.now());
    body.append(el('h4','待复习 '+due.length+'　共 '+all.length+' 张'),button('开始复习',()=>study.open('review')),button('学习计划',()=>practice.open()));
    if(!all.length){body.append(el('p','选中正文，添加摘录并创建卡片。'));return}
    const face=el('section',null,'bench-card');
    function draw(i,revealed=false){
      const m=all[i],{text,answer}=practice.face(m.card,revealed);
      face.replaceChildren(el('small',(i+1)+' / '+all.length),text);
      if(revealed)face.append(el('p',answer));
      face.append(button(revealed?'隐藏答案':'查看答案',()=>draw(i,!revealed)),
        button('下一张',()=>draw((i+1)%all.length)),button('回原文',()=>study.jump(m.path,m)));
    }
    draw(0);body.append(face);
  }
  function citations(body){
    const content=$('content').textContent;
    const keys=[...new Set(Array.from(content.matchAll(/(?:^|[\s[;(（])@([\w.:/-]+)/gu),m=>m[1]))];
    const identifiers=[...new Set(Array.from(content.matchAll(/\b10\.\d{4,9}\/[^\s，。；、<>"\]]+/gu),m=>m[0].replace(/[.,;)]+$/,'')))];
    body.append(button('文献与引用',()=>papers.open()),el('h4','本篇引用'));
    if(!keys.length&&!identifiers.length)body.append(el('p','正文中未检测到 @引用键 或 DOI。'));
    for(const key of keys.slice(0,50))entry(body,'@'+key,'查找引用',()=>{
      $('vaultSearch').click();$('searchInput').value='@'+key;$('searchInput').dispatchEvent(new Event('input'));
    });
    for(const doi of identifiers.slice(0,25))entry(body,doi,'在浏览器打开 DOI',()=>api('external',{url:'https://doi.org/'+doi}).catch(e=>reader.toast(e.message)));
    const files=reader.vault.files.filter(f=>/\.(bib|ris|json)$/i.test(f.path));
    if(files.length)body.append(el('h4','库内文献文件'));
    for(const f of files.slice(0,25))entry(body,f.title,f.path,()=>papers.open(f.path));
  }
  function tools(p,body,show){
    const tabs=el('nav',null,'bench-tabs'),view=el('div',null,'bench-view');
    const labels={marks:'摘录',links:'双链',inbox:'搜索结果',cards:'复习卡片',history:'阅读足迹'};
    const buttons={};
    function select(kind){
      p.tab=kind;view.replaceChildren();
      for(const [k,b] of Object.entries(buttons))b.setAttribute('aria-pressed',k===kind);
      if(kind==='inbox')inbox(p,view);
      else show({kind},view);
    }
    for(const [k,label] of Object.entries(labels)){
      const b=button(label,()=>select(k));buttons[k]=b;tabs.append(b);
    }
    body.append(tabs,view);select(Object.hasOwn(labels,p.tab)?p.tab:'marks');
  }
  function content(p,body,show){
    switch(p.kind){
      case 'navigator':navigator(body);break;
      case 'relations':relations(body);break;
      case 'cards':cards(body);break;
      case 'citations':citations(body);break;
      case 'inbox':inbox(p,body);break;
      case 'tools':tools(p,body,show);break;
      default:return false;
    }
    return true;
  }
  return {content,environments};
})();
