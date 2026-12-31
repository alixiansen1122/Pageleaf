'use strict';
window.library=(()=>{
  const el=(tag,text,cls='')=>{const n=document.createElement(tag);n.className=cls;if(text!=null)n.textContent=text;return n};
  const button=(text,fn,cls='')=>{const b=el('button',text,cls);b.onclick=fn;return b};
  function panel(id,title,page=false){
    // The native close event is queued, so a rapidly reopened panel may still have its old id.
    const previous=document.getElementById(id);
    if(previous instanceof HTMLDialogElement&&!previous.open)previous.remove();
    const dlg=el(page?'section':'dialog',null,'leaf-panel');dlg.id=id;
    const head=el('header'),body=el('div',null,'leaf-body'),aside=el('aside'),main=el('main'),foot=el('footer');
    const out=el('output'),close=button('关闭',()=>dlg.close());
    head.append(el('h2',title),close);body.append(aside,main);foot.append(out);dlg.append(head,body,foot);
    if(page){
      close.remove();
      window.workPages.show(id,dlg);
    }else{
      document.body.append(dlg);
      dlg.addEventListener('close',()=>dlg.remove(),{once:true});
    }
    return {dlg,head,body,aside,main,foot,out,actions:(...nodes)=>page?head.append(...nodes):close.before(...nodes)};
  }
  async function publish(out,params){
    try{out.textContent=await api('publish',params)?'已保存到所选位置':'已取消导出'}
    catch(e){out.textContent=e.message}
  }
  const escape=text=>{const n=el('div',text);return n.innerHTML};
  async function bind(dir=''){
    const v=reader.vault;
    const all=v.files.filter(f=>f.path.toLowerCase().endsWith('.md')&&(!dir||f.path.startsWith(dir+'/')));
    if(!all.length)return reader.toast('此目录没有 Markdown 笔记。');
    const {dlg,aside,main,actions,foot,out}=panel('volume','编排与连续阅读');
    const title=el('input');title.value=dir.split('/').pop()||v.name;title.setAttribute('aria-label','书名');
    const book=el('div',null,'leaf-volume'),select=el('select');
    select.setAttribute('aria-label','章节顺序');
    for(const [id,name] of [['manual','上次编排'],['path','目录与编号'],['order','YAML 顺序'],['moc','当前笔记双链']])select.add(new Option(name,id));
    const limit=400,sort=new Intl.Collator('zh-CN',{numeric:true}).compare;
    const paths=all.map(f=>f.path).sort(sort),groups=new Map([['',paths]]);
    for(const path of paths){
      const part=path.slice(dir?dir.length+1:0),i=part.indexOf('/');
      if(i===-1)continue;
      const name=part.slice(0,i);
      if(!groups.has(name))groups.set(name,[]);
      groups.get(name).push(path);
    }
    const folder=el('select'),volume=el('select');
    folder.setAttribute('aria-label','章节目录');volume.setAttribute('aria-label','选择分卷');
    for(const [k,list] of groups)folder.add(new Option((k||'全部目录')+' · '+list.length,k));
    folder.hidden=groups.size===1;
    let key,plan,scope;
    function chooseVolume(){
      const start=volume.selectedIndex*limit;
      const set=groups.get(folder.value),pages=Math.ceil(set.length/limit);
      scope=set.slice(start,start+limit);
      const root=[dir,folder.value].filter(Boolean).join('/');
      key='book:'+root+(start?':vol'+(volume.selectedIndex+1):'');
      plan=v.shelf?.[key]||{};
      title.value=plan.title||((root.split('/').pop()||v.name)+(pages>1?' · 第 '+(volume.selectedIndex+1)+' 卷':''));
      select.value=plan.paths?'manual':'path';
      return arrange();
    }
    function chooseFolder(){
      const set=groups.get(folder.value);
      volume.replaceChildren();
      for(let i=0;i<set.length;i+=limit)volume.add(new Option('第 '+(i/limit+1)+' 卷  ·  '+(i+1)+'–'+Math.min(i+limit,set.length),String(i)));
      volume.hidden=volume.length===1;
      return chooseVolume();
    }
    let chapters=[],generation=0,ready=false,words=0;
    main.append(book);dlg.showModal();
    function remember(){
      if(!ready||!dlg.open||v!==reader.vault)return;
      plan={title:title.value,paths:chapters.map(c=>c.path)};
      v.shelf={...v.shelf,[key]:plan};
      reader.save({shelf:v.shelf});
    }
    function draw(){
      aside.replaceChildren();book.replaceChildren();
      const cover=el('div',title.value,'leaf-cover');cover.append(el('small',chapters.length+' 章　·　约 '+Math.ceil(words/420)+' 分钟'));
      book.append(cover);
      chapters.forEach((c,i)=>{
        const row=el('div',null,'leaf-item'),num=String(i+1).padStart(2,'0');
        const jump=button(num+'　'+c.name,()=>c.node.scrollIntoView({block:'start'}));
        jump.title=c.path;
        const move=offset=>{
          const j=i+offset;if(j<0||j>=chapters.length)return;
          [chapters[i],chapters[j]]=[chapters[j],chapters[i]];
          const top=aside.scrollTop;draw();aside.scrollTop=top;remember();
        };
        row.append(jump,button('↑',()=>move(-1)),button('↓',()=>move(1)),button('×',()=>{
          if(chapters.length<=1)return;
          chapters.splice(i,1);words-=c.length;draw();remember();
        }));
        aside.append(row);
        const heading=c.body.firstElementChild?.textContent.trim();
        c.node.firstChild.textContent='第 '+(i+1)+' 章'+(heading===c.name?'':'　/　'+c.name);
        book.append(c.node);
      });
      book.append(el('div','终','leaf-cover'));
    }
    function status(){
      if(!ready)return;
      const ratio=main.scrollTop/Math.max(1,main.scrollHeight-main.clientHeight);
      out.textContent=Math.round(ratio*100)+'%　·　剩余约 '+Math.ceil(words*(1-ratio)/420)+' 分钟'+
        (volume.length>1?'　·　第 '+(volume.selectedIndex+1)+' / '+volume.length+' 卷，导出当前卷':'');
      const current=chapters.findLastIndex(c=>c.node.getBoundingClientRect().top<=main.getBoundingClientRect().top+120);
      [...aside.children].forEach((row,i)=>row.classList.toggle('selected',i===current));
    }
    async function arrange(){
      const token=++generation;ready=false;
      let paths=scope.slice();
      const map=new Set(scope);
      aside.replaceChildren();book.replaceChildren();
      if(select.value==='manual'&&plan.paths?.some(p=>map.has(p)))paths=plan.paths.filter(p=>map.has(p));
      if(select.value==='moc'){
        const links=Array.from(document.querySelectorAll('#content a[data-path]'),n=>n.dataset.path).filter(p=>map.has(p));
        if(!links.length){select.value='path';reader.toast('当前笔记没有指向此目录的双链，已按文件名编排。')}
        else paths=[...new Set(links)];
      }
      paths=[...new Set(paths)].slice(0,limit);
      chapters=[];words=0;
      try{
        for(const path of paths){
          if(token!==generation||!dlg.open||v!==reader.vault)return;
          out.textContent='正在整理 '+(chapters.length+1)+' / '+paths.length;
          const note=await api('note',{path});
          if(token!==generation||!dlg.open)return;
          const node=el('section',null,'chapter'),body=el('div',null,'prose');
          body.innerHTML=note.html;
          body.querySelectorAll('.frontmatter,.pl-format,button,input').forEach(n=>n.remove());
          if(body.firstElementChild?.tagName!=='H1')body.prepend(el('h1',note.title));
          body.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
          const raw=body.cloneNode(true);
          if(raw.firstElementChild?.tagName==='H1' && raw.firstElementChild.textContent.trim()===note.title)raw.firstElementChild.remove();
          raw.querySelectorAll('p,h1,h2,h3,h4,li,br,tr').forEach(n=>n.after('\n'));
          const text=raw.textContent.trim();
          words+=text.length;
          if(words>3000000)throw new Error('本册超过 300 万字，请选择较小的文件夹。');
          node.append(el('small'),body);
          chapters.push({path,name:note.title,node,body,text,length:text.length});
        }
        if(select.value==='order'){
          const order=await api('chapterOrder',{paths});
          if(token!==generation||!dlg.open||v!==reader.vault)return;
          chapters.sort((a,b)=>(order[a.path]??Infinity)-(order[b.path]??Infinity));
        }
        if(token!==generation||!dlg.open)return;
        draw();chapters.forEach(c=>window.enhance(c.body));
        main.scrollTop=0;ready=true;status();remember();
      }catch(e){if(token===generation)out.textContent='无法编排此册。'+e.message}
    }
    async function output(ext){
      if(!ready)return;
      const params={title:title.value||'未命名',ext};
      if(ext==='epub')params.chapters=chapters.map(c=>({name:c.name,text:c.text}));
      if(ext==='html'){
        const copy=book.cloneNode(true);
        for(const img of copy.querySelectorAll('img')){
          if(img.src.startsWith('https://assets.pageleaf.invalid/')){
            try{
              const raw=await fetch(img.src);
              if(!raw.ok)throw new Error();
              const blob=await raw.blob();
              img.src=await new Promise((ok,no)=>{const f=new FileReader();f.onload=()=>ok(f.result);f.onerror=no;f.readAsDataURL(blob)});
            }catch{img.replaceWith(el('span',img.alt||'〔插图〕'))}
          }
        }
        copy.querySelectorAll('a').forEach(n=>n.removeAttribute('href'));
        params.content='<!doctype html><html lang="zh"><meta charset="utf-8"><title>'+escape(title.value)+'</title><style>body{margin:5em auto;max-width:40em;padding:0 2em;font:18px/1.9 serif}img{max-width:100%}section{margin-block:5em}pre{white-space:pre-wrap}.leaf-cover{font-size:2em}small{display:block;font-size:14px}.katex-html{display:none}</style><body>'+copy.outerHTML+'</body></html>';
      }
      if(ext==='pdf'){
        document.body.classList.add('print-book');
        await Promise.allSettled([...book.querySelectorAll('img')].map(img=>{img.loading='eager';return img.decode()}));
      }
      try{await publish(out,params)}finally{document.body.classList.remove('print-book')}
    }
    book.onclick=e=>{
      const a=e.target.closest('a[data-path]');if(!a)return;e.preventDefault();
      const item=chapters.find(c=>c.path===a.dataset.path);
      if(item)item.node.scrollIntoView();else{dlg.close();reader.go(a.dataset.path)}
    };
    title.onchange=()=>{if(ready){draw();remember()}};select.onchange=arrange;main.onscroll=status;
    folder.onchange=chooseFolder;volume.onchange=chooseVolume;
    actions(title,folder,volume,select);foot.append(button('HTML',()=>output('html')),button('PDF',()=>output('pdf')),button('EPUB 纯文字',()=>output('epub'),'primary'));
    await chooseFolder();
  }
  return {el,panel,button,publish,bind};
})();
