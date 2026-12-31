'use strict';
window.papers=(()=>{
  const {el,button,panel,publish}=library;
  function parse(text,path){
    if(/\.json$/i.test(path)){
      const data=JSON.parse(text);
      const author=a=>typeof a==='string'?a:[a.literal,a.name,a.family||a.lastName,a.given||a.firstName].filter(Boolean).join(' ');
      return (Array.isArray(data)?data:data.items||[]).filter(x=>x?.title).map(x=>({
        key:x['citation-key']||x.citationKey||x.id,title:x.title,author:(x.author||x.creators||[]).map(author).join(', '),
        year:x.issued?.['date-parts']?.[0]?.[0]||String(x.date||'').slice(0,4),doi:x.DOI||x.doi,journal:x['container-title']||x.publicationTitle
      }));
    }
    if(/\.ris$/i.test(path))return text.split(/^ER\s+-/gm).map(block=>{
      const f=k=>[...block.matchAll(new RegExp('^('+k+')  - (.+)$','gm'))].map(m=>m[2]).join(', ');
      return {title:f('TI|T1'),author:f('AU'),journal:f('JO|JF'),year:f('PY').slice(0,4),doi:f('DO')};
    }).filter(x=>x.title);
    return text.split(/^\s*@\w+\s*[{(]/m).slice(1).map(block=>{
      const row={key:block.split(',')[0].trim()};
      for(const m of block.matchAll(/(\w+)\s*=\s*(?:\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}|"([^"]*)"|(\d+))/g)){
        const k=m[1].toLowerCase();
        if(['title','year','author','journal','doi','publisher'].includes(k))row[k]=(m[2]||m[3]||m[4]||'').replace(/[{}]/g,'');
      }
      return row;
    }).filter(x=>x.title);
  }
  function open(filePath){
    const v=reader.vault,{main,aside,out,actions,foot,dlg}=panel('references','文献与引用',true);
    const q=el('input'),style=el('select');q.placeholder='作者、题名、年份或 DOI';q.type='search';
    for(const s of ['GB/T 7714 简式','APA 简式'])style.add(new Option(s,s));
    actions(q,style);
    const files=v.files.filter(f=>/\.(bib|ris|json)$/i.test(f.path));let rows=[],seq=0;
    function draw(){
      const items=rows.filter(r=>Object.values(r).join(' ').toLowerCase().includes(q.value.trim().toLowerCase()));
      const entries=items.map(r=>{
        const ref=style.selectedIndex?[r.author,r.year?'('+r.year+')':'',r.title,r.journal||r.publisher]:[r.author,r.title+(r.journal?'[J]':''),r.journal||r.publisher,r.year];
        return ref.filter(Boolean).join('. ')+(r.doi?' · https://doi.org/'+r.doi:'');
      });
      main.replaceChildren();out.textContent=items.length+' 条文献';
      function chunk(from){
        for(let i=from;i<Math.min(from+80,items.length);i++){
          const r=items[i],row=el('section',null,'paper-cite');
          row.append(el('small',String(r.key||i+1)),el('p',entries[i]));
          if(r.doi&&/^10\.\d{4,9}\/[^\s]+$/i.test(r.doi))row.append(button('查看 DOI',()=>api('external',{url:'https://doi.org/'+r.doi})));
          if(r.key)row.append(button('查找引用',()=>{
            workPages.close();document.getElementById('vaultSearch').click();
            const search=document.getElementById('searchInput');search.value='@'+r.key;search.dispatchEvent(new Event('input'));
          }));
          main.append(row);
        }
        if(items.length>from+80){const b=button('更多文献',()=>{b.remove();chunk(from+80)});main.append(b)}
      }
      chunk(0);main.scrollTop=0;
      save.disabled=!entries.length;save.onclick=()=>publish(out,{ext:'md',title:'参考文献',content:entries.map((s,i)=>'['+(i+1)+'] '+s).join('\n\n')});
    }
    const save=button('导出当前结果');save.disabled=true;foot.append(save);
    q.oninput=style.onchange=draw;
    for(const f of files){
      const b=button(f.title,async()=>{
        const id=++seq;
        try{
          const raw=await api('bibliography',{path:f.path});
          if(id!==seq||!dlg.isConnected)return;
          rows=parse(raw,f.path);draw();
          if(!rows.length)main.textContent='未找到 BibTeX、RIS 或 Zotero / CSL JSON 文献条目。';
        }catch(e){rows=[];draw();out.textContent=e.message}
      });b.title=f.path;aside.append(b);
    }
    main.append(el('h2','本地文献库'),el('p','选择库中的 BibTeX、RIS、Zotero 或 CSL JSON 文件。格式化结果用于整理初稿，投稿前请核对期刊、卷期和页码。'));
    if(filePath)Array.from(aside.children).find(b=>b.title===filePath)?.click();
    else if(files.length===1)aside.firstChild.click();
  }
  function attach({box,bar,view,doc,show,data,now}){
    const v=reader.vault,path=data.path||reader.current.path,key='rectangles:'+path;
    let picking='',generation=0;
    const strip=el('div',null,'thumbnail-list');strip.hidden=true;
    const thumbs=button('缩略图',async()=>{
      strip.hidden=!strip.hidden;const id=++generation;
      strip.replaceChildren();if(strip.hidden)return;
      const start=Math.max(1,now()-5);
      for(let i=start;i<=Math.min(doc.numPages,start+15);i++){
        if(!strip.isConnected||generation!==id)return;
        try{
          const p=await doc.getPage(i),base=p.getViewport({scale:1}),vp=p.getViewport({scale:Math.min(100/base.width,142/base.height)});
          const canvas=el('canvas');canvas.width=Math.ceil(vp.width);canvas.height=Math.ceil(vp.height);
          await p.render({canvas,canvasContext:canvas.getContext('2d'),viewport:vp}).promise;
          if(generation!==id)return;
          const b=button('',()=>show(i));b.append(canvas,el('small','第 '+i+' 页'));strip.append(b);
        }catch{return}
      }
    },'pl-btn pdf-thumbs');
    const status=el('small');
    function tool(value){picking=picking===value?'':value;box.classList.toggle('pdf-pick',!!picking);status.textContent=picking?'拖选区域，再点工具取消':''}
    const parity=button('奇页在左',()=>{box.even=!box.even;parity.textContent=box.even?'偶页在左':'奇页在左';show(now())},'pl-btn');
    const auto=button('同步翻页',()=>{box.follow=!box.follow;auto.setAttribute('aria-pressed',!!box.follow)},'pl-btn');
    bar.append(thumbs,parity,button('框注',()=>tool('mark'),'pl-btn'),button('截取',()=>tool('image'),'pl-btn'),auto,status);
    box.insertBefore(strip,view);
    function sync(){
      if(!box.follow||box.closest('.ref-text'))return;
      for(const other of document.querySelectorAll('.ref-text [data-format=pdf]'))if(+other.dataset.page!==now())other.jumpPage?.(now());
    }
    function mark(art,r){
      const b=button('',null,'pdf-box-mark');b.title=r.note||'矩形批注';b.setAttribute('aria-label',b.title);
      b.onclick=()=>{
        const {dlg,main,aside,foot}=panel('regionNote','区域批注');aside.remove();
        const area=el('textarea');area.rows=5;area.maxLength=1200;area.value=r.note||'';area.placeholder='添加说明…';area.style.width='100%';main.append(area);
        foot.append(button('移除框注',()=>{v.shelf[key]=v.shelf[key].filter(x=>x!==r);reader.save({shelf:v.shelf});b.remove();dlg.close()}),
          button('保存',()=>{b.title=r.note=area.value;reader.save({shelf:v.shelf});dlg.close()}));
        dlg.showModal();
      };
      for(const a of ['left','top','width','height'])b.style[a]=r[a]*100+'%';
      art.append(b);
    }
    async function sheet(num,p,art,vp,cv){
      art.style.width=vp.width+'px';art.style.height=vp.height+'px';
      for(const r of v.shelf[key]||[])if(r.page===num)mark(art,r);
      art.addEventListener('pointerdown',e=>{
        if(!picking||e.button!==0)return;e.preventDefault();e.stopPropagation();art.setPointerCapture(e.pointerId);
        const rect=art.getBoundingClientRect(),clamp=x=>Math.max(0,Math.min(1,x));
        const x=clamp((e.clientX-rect.x)/rect.width),y=clamp((e.clientY-rect.y)/rect.height);
        const draft=el('div',null,'pdf-box-mark');art.append(draft);
        let r;
        art.onpointermove=m=>{
          const a=clamp((m.clientX-rect.x)/rect.width),b=clamp((m.clientY-rect.y)/rect.height);
          r={left:Math.min(x,a),top:Math.min(y,b),width:Math.abs(x-a),height:Math.abs(y-b)};
          for(const n in r)draft.style[n]=r[n]*100+'%';
        };
        art.onlostpointercapture=()=>{draft.remove();art.onpointermove=art.onpointerup=null};
        art.onpointerup=()=>{
          if(!r||r.width<.007||r.height<.007)return;
          if(picking==='mark'){
            r.page=num;(v.shelf[key]??=[]).push(r);reader.save({shelf:v.shelf});mark(art,r);
          }else{
            const canvas=el('canvas');canvas.width=Math.max(1,cv.width*r.width);canvas.height=Math.max(1,cv.height*r.height);
            canvas.getContext('2d').drawImage(cv,-cv.width*r.left,-cv.height*r.top);
            publish(status,{ext:'png',title:'第'+num+'页摘录',content:canvas.toDataURL().split(',')[1]});
          }
          tool(picking);
        };
      },true);
      try{
        for(const a of (await p.getAnnotations()).filter(a=>a.dest&&a.rect).slice(0,500)){
          const [x,y,u,w]=vp.convertToViewportRectangle(a.rect);
          const b=button('',async()=>{
            try{const d=typeof a.dest==='string'?await doc.getDestination(a.dest):a.dest;
              if(d)show(1+(typeof d[0]==='number'?d[0]:await doc.getPageIndex(d[0])))}
            catch{reader.toast('未找到目标页。')}
          },'pdf-crossref');
          b.title='跳转至引用页';b.setAttribute('aria-label',b.title);
          Object.assign(b.style,{left:Math.min(x,u)+'px',top:Math.min(y,w)+'px',width:Math.abs(x-u)+'px',height:Math.abs(y-w)+'px'});
          art.append(b);
        }
      }catch{/* An unreadable annotation must not hide a readable page. */}
    }
    return {sheet,sync};
  }
  return {open,attach,parse};
})();
