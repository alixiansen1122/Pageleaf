'use strict';
// Only locally packaged dependencies are loaded. Attachment data arrives as
// text in a template and is never passed to eval, Function or innerHTML.
(() => {
  const load = new Map(), cleanup = new Map();
  const $ = (tag, cls = '', text = '') => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== '') node.textContent = text;
    return node;
  };
  const clamp = (n,min,max) => Math.max(min,Math.min(max,n));
  const number = (v, fallback = 0) => Number.isFinite(+v) ? clamp(+v,-1e7,1e7) : fallback;
  const norm = s => String(s).toLocaleLowerCase().replace(/\s+/g,'');
  const button = (label, fn, tip = label) => {
    const b = $('button','pl-btn',label);
    b.type='button'; b.title=tip; b.setAttribute('aria-label',tip);
    b.addEventListener('click',fn);
    return b;
  };
  const select = (items, fn, label) => {
    const s = $('select','pl-select');
    s.setAttribute('aria-label',label);
    items.forEach((name,i)=>s.add(new Option(name,i)));
    s.onchange=()=>fn(Number(s.value));
    return s;
  };
  const field = (type, hint) => {
    const input = $('input','pl-field');
    input.type=type;input.placeholder=hint;input.setAttribute('aria-label',hint);input.spellcheck=false;
    input.onkeydown=e=>e.stopPropagation();
    return input;
  };
  const lib = name => {
    if (!load.has(name)) load.set(name,new Promise((resolve,reject)=>{
      const s=document.createElement('script');
      s.src='lib/'+name+'.min.js';
      s.onload=resolve;
      s.onerror=()=>reject(new Error('本地组件缺失：'+name));
      document.head.append(s);
    }));
    return load.get(name);
  };
  const warn = (box,text) => box.replaceChildren($('p','pl-warning',text));
  const run = (box,fn) => Promise.resolve().then(fn).catch(e=>{
    if (box.isConnected && e.name!=='RenderingCancelledException')
      warn(box,'预览失败。'+String(e.message||e).slice(0,260));
  });
  function closeUnused(){
    for(const [node,dispose] of cleanup) if(!node.isConnected){
      cleanup.delete(node);
      try{dispose()}catch{}
    }
  }
  new MutationObserver(closeUnused).observe(document.body,{subtree:true,childList:true});

  // Keep page, chapter and playback positions in the same per-vault store as
  // scroll offsets. The host also routes these writes to RAM in private mode.
  function position(box){
    const ui=window.reader, vault=ui?.vault, file=ui?.current?.path;
    const enabled=box.parentElement?.id==='content' && vault?.positions && file;
    const key=':format:'+file;
    return {
      read:()=>enabled ? Number(vault.positions[key]||0) : 0,
      save:n=>{
        if(!enabled||!box.isConnected||vault!==ui.vault||file!==ui.current?.path||
           !Number.isFinite(n)||n<0||vault.positions[key]===n)return;
        vault.positions[key]=n;
        ui.save({positions:{[key]:n}});
      }
    };
  }
  window.formatReveal=target=>{
    const chapter=target?.closest('.pl-chapter,.pl-base-view');
    if(!chapter?.hidden)return false;
    chapter.parentElement.showChapter?.(chapter);
    return true;
  };

  // PDF.js renders the active page only. Navigation cancels the older render.
  const pageFrom = value => Number(String(value||'').match(/(?:^|[&#])page=(\d+)/i)?.[1]||0);
  window.formatJump = (article,anchor) => {
    const page = pageFrom(anchor);
    const box=article.querySelector('[data-format=pdf]');
    if(!box||!page)return false;
    box.dataset.page=page;
    if(box.jumpPage)box.jumpPage(page);
    return true;
  };
  async function pdf(box, data) {
    const pagePosition=position(box);
    let scrollPages=null;
    const loading=$('div','pl-state','正在打开 PDF…');
    box.append(loading);
    const pdfjs=await import('./lib/pdf.min.mjs');
    if(!box.isConnected)return;
    const base=new URL('lib/',document.baseURI).href;
    pdfjs.GlobalWorkerOptions.workerSrc=base+'pdf.worker.min.mjs';
    const job=pdfjs.getDocument({
      url:data.url,isEvalSupported:false,enableXfa:false,enableHWA:false,useWasm:true,
      cMapUrl:base+'cmaps/',cMapPacked:true,standardFontDataUrl:base+'standard_fonts/',
      wasmUrl:base+'wasm/',iccUrl:base+'iccs/',useWorkerFetch:true,maxImageSize:32_000_000,
      disableAutoFetch:true,disableStream:true,rangeChunkSize:512*1024
    });
    let seq=0,findSeq=0,task=null,resize=null,resizeTimer;
    cleanup.set(box,()=>{
      seq++;findSeq++;scrollPages?.disconnect();task?.cancel();resize?.disconnect();clearTimeout(resizeTimer);
      job.destroy().catch(()=>{});
    });
    job.onPassword = (reply,reason) => {
      const secret=field('password',reason===2?'密码不正确，请重试':'输入文档密码');
      const send=()=>{const value=secret.value;secret.value='';reply(value)};
      secret.addEventListener('keydown',e=>{if(e.key==='Enter')send()});
      loading.replaceChildren(secret,button('打开',send));
      secret.focus();
    };
    const doc=await job.promise;
    if(!box.isConnected)return;
    let mode='single',crop=0;
    const pinsKey='pdf:'+(data.path||window.reader.current?.path);
    const pins=new Set(window.reader.vault?.shelf?.[pinsKey]||[]);
    let current=0,zoom=1,active='',previousFind='',previousPage=0;
    const bar=$('div','pl-toolbar'), view=$('div','pl-pdf-view'), pageInput=field('number','页码');
    const msg=$('span','pl-status'),search=field('search','查找 PDF 文字'), fit=button('适宽',()=>{zoom=1;show(current)});
    const prev=button('‹',()=>show(current-1),'上一页'),next=button('›',()=>show(current+1),'下一页');
    pageInput.min='1';pageInput.max=doc.numPages;
    const change=()=>show(Number(pageInput.value)||current);
    pageInput.onchange=change;
    pageInput.addEventListener('keydown',e=>{if(e.key==='Enter') change()});
    const setZoom=delta=>{zoom=clamp(zoom+delta,.5,4);show(current)};
    bar.append(prev,pageInput,$('span','pl-status','/ '+doc.numPages),next,
      button('−',()=>setZoom(-.25),'缩小'),fit,button('+',()=>setZoom(.25),'放大'),
      search,button('查找',find,'查找下一匹配页'),msg);
    const layout=select(['单页','双页','连续'],i=>{mode=['single','double','scroll'][i];show(current)},'PDF 排版');
    const trim=button('裁白边',()=>{crop=(crop+1)%3;trim.textContent=['裁白边','紧凑裁切','恢复边距'][crop];show(current)});
    const nav=$('select','pl-select');nav.setAttribute('aria-label','文档目录与书签');
    const pin=button('加书签',()=>{
      if(pins.has(current))pins.delete(current);else pins.add(current);
      const shelf=window.reader.vault.shelf;shelf[pinsKey]=[...pins];window.reader.save({shelf});outline();
    });
    const toc=[];
    function outline(){
      nav.replaceChildren(new Option('目录与书签',''));
      for(const page of [...pins].sort((a,b)=>a-b))nav.add(new Option('书签 · 第 '+page+' 页',page));
      for(const [text,page] of toc)nav.add(new Option(text,page));
      pin.textContent=pins.has(current)?'移除书签':'加书签';
    }
    nav.onchange=()=>{if(nav.value)show(+nav.value);nav.selectedIndex=0};
    async function loadToc(){
      const queue=await doc.getOutline()||[];
      while(queue.length&&toc.length<400&&box.isConnected){
        const item=queue.shift(),dest=typeof item.dest==='string'?await doc.getDestination(item.dest):item.dest;
        if(dest?.length)toc.push([item.title,1+(typeof dest[0]==='number'?dest[0]:await doc.getPageIndex(dest[0]))]);
        if(item.items?.length)queue.unshift(...item.items);
      }
      outline();
    }
    bar.append(layout,trim,pin,nav);outline();
    const tools=window.papers.attach({box,bar,view,doc,show,data,now:()=>current});
    box.replaceChildren(bar,view);loadToc().catch(()=>{});
    const cache=new Map();
    async function textFor(n,page){
      if(cache.has(n))return cache.get(n);
      const content=await (page||await doc.getPage(n)).getTextContent();
      const items=content.items.filter(x=>x.str), flat=norm(items.map(x=>x.str).join(''));
      const data={items,flat};
      if(cache.size>=12)cache.delete(cache.keys().next().value);
      cache.set(n,data);
      return data;
    }
    async function draw(n){
      const generation=++seq;
      scrollPages?.disconnect();scrollPages=null;
      if(task){task.cancel();task=null}
      current=clamp(Math.trunc(n),1,doc.numPages); pageInput.value=current;
      prev.disabled=current<=1; next.disabled=current>=doc.numPages;
      fit.textContent=zoom===1?'适宽':Math.round(zoom*100)+'%';
      box.dataset.page=current;
      pagePosition.save(current);
      outline();
      const page=await doc.getPage(current);
      if(generation!==seq || !box.isConnected)return;
      const origin=page.getViewport({scale:1});
      const width=clamp((view.clientWidth || 700)-20,180,1700);
      const scale=zoom*(mode==='double'?(width-16)/2:width)/origin.width;
      const viewport=page.getViewport({scale});
      const dpr=Math.min(devicePixelRatio||1,2,Math.sqrt(13e6/(viewport.width*viewport.height)),
        8192/Math.max(viewport.width,viewport.height));
      const canvas=$('canvas');
      canvas.width=Math.max(1,Math.ceil(viewport.width*dpr));
      canvas.height=Math.max(1,Math.ceil(viewport.height*dpr));
      canvas.style.width=viewport.width+'px';canvas.style.height=viewport.height+'px';
      const context=canvas.getContext('2d',{alpha:false});
      task=page.render({canvas,canvasContext:context,viewport,transform:[dpr,0,0,dpr,0,0]});
      await task.promise;
      if(generation!==seq)return;
      task=null;
      if(active){
        const result=await textFor(current,page);
        if(generation!==seq)return;
        const index=result.flat.indexOf(active);
        if(index>=0){
          context.fillStyle='rgba(255,212,32,.48)';
          let pos=0;
          for(const item of result.items){
            const start=pos;
            pos+=norm(item.str).length;
            if(pos<=index||start>=index+active.length)continue;
            const tr=pdfjs.Util.transform(viewport.transform,item.transform);
            const h=Math.hypot(tr[2],tr[3]);
            context.fillRect(tr[4]*dpr,(tr[5]-h)*dpr,Math.max(1,item.width*scale*dpr),1.2*h*dpr);
          }
        }
      }
      const spread=$('div','pdf-spread');
      spread.dataset.mode=mode;
      async function sheet(num,p,cv,vp,ratio){
        const wrap=$('div','pdf-sheet'),layer=$('div','pdf-type');
        wrap.dataset.number=num;
        const result=await textFor(num,p);
        const measure=document.createElement('canvas').getContext('2d');
        const rects=[];
        for(const item of result.items){
          const tr=pdfjs.Util.transform(vp.transform,item.transform);
          const size=Math.hypot(tr[2],tr[3]),w=item.width*vp.scale;
          if(!size||!w)continue;
          const part=$('span','',item.str);
          measure.font=size+'px sans-serif';
          const sx=w/Math.max(.1,measure.measureText(item.str).width);
          Object.assign(part.style,{fontSize:size+'px',left:tr[4]+'px',top:tr[5]-size*.84+'px',
            transform:'rotate('+Math.atan2(tr[1],tr[0])+'rad) scaleX('+sx+')'});
          layer.append(part);
          rects.push([tr[4],tr[5]-size,tr[4]+w,tr[5]+size*.3]);
        }
        const art=$('div','pdf-art');art.append(cv,layer);wrap.append(art);
        const edges=[0,0,vp.width,vp.height];
        if(crop&&rects.length){
          const ctx=cv.getContext('2d'),pixels=ctx.getImageData(0,0,cv.width,cv.height).data;
          let l=cv.width,r=0,t=cv.height,b=0;
          for(let y=0;y<cv.height;y+=2)for(let x=0;x<cv.width;x+=2){
            const k=(y*cv.width+x)*4;
            if(Math.min(pixels[k],pixels[k+1],pixels[k+2])>232)continue;
            l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y);
          }
          if(r>l&&b>t){
            const gap=crop===1?16:2;
            edges[0]=Math.max(0,l/ratio-gap);edges[1]=Math.max(0,t/ratio-gap);
            edges[2]=Math.min(vp.width,r/ratio+gap);edges[3]=Math.min(vp.height,b/ratio+gap);
          }
        }
        wrap.style.width=edges[2]-edges[0]+'px';wrap.style.height=edges[3]-edges[1]+'px';
        art.style.transform='translate('+(-edges[0])+'px,'+(-edges[1])+'px)';
        await tools.sheet(num,p,art,vp,cv);
        return wrap;
      }
      const first=await sheet(current,page,canvas,viewport,dpr);
      if(generation!==seq||!box.isConnected)return;
      async function extra(num){
        const p=await doc.getPage(num),vp=p.getViewport({scale:zoom*(mode==='double'?(width-16)/2:width)/p.getViewport({scale:1}).width});
        const cv=$('canvas'),ratio=Math.min(1.5,Math.sqrt(6000000/(vp.width*vp.height)),8192/Math.max(vp.width,vp.height));
        cv.width=Math.ceil(vp.width*ratio);cv.height=Math.ceil(vp.height*ratio);
        cv.style.width=vp.width+'px';cv.style.height=vp.height+'px';
        await p.render({canvas:cv,canvasContext:cv.getContext('2d'),viewport:vp,transform:[ratio,0,0,ratio,0,0]}).promise;
        return sheet(num,p,cv,vp,ratio);
      }
      const update=()=>{tools.sync();if(box.parentElement?.id==='content')window.dispatchEvent(new Event('pdfReady'))};
      view.replaceChildren(spread);view.scrollTop=0;view.scrollLeft=0;
      if(mode==='scroll'){
        const firstNum=current;
        scrollPages=new IntersectionObserver(entries=>{
          for(const event of entries){
            const host=event.target,num=+host.dataset.n;
            if(generation!==seq)break;
            if(!event.isIntersecting){
              if(host.firstChild&&!host.contains(getSelection()?.anchorNode)){
                host.style.height=host.offsetHeight+'px';host.replaceChildren();update();
              }
              continue;
            }
            if(host.firstChild||host.dataset.busy)continue;
            host.dataset.busy='1';
            extra(num).then(node=>{
              if(generation!==seq||!host.isConnected)return;
              host.style.height='auto';host.append(node);update();
            }).catch(()=>{}).finally(()=>delete host.dataset.busy);
          }
        },{root:view,rootMargin:'400px 0px'});
        for(let i=1;i<=doc.numPages;i++){
          const host=$('div','pdf-slot');host.dataset.n=i;
          if(i===firstNum)host.append(first);else host.style.height=viewport.height+'px';
          spread.append(host);scrollPages.observe(host);
        }
        view.scrollTop=spread.children[firstNum-1].offsetTop;
        view.onscroll=()=>{
          const slot=[...spread.querySelectorAll('.pdf-sheet')].find(s=>s.getBoundingClientRect().bottom>view.getBoundingClientRect().top+55);
          if(!slot||current===+slot.dataset.number)return;
          current=+slot.dataset.number;pageInput.value=current;box.dataset.page=current;pagePosition.save(current);
          prev.disabled=current<=1;next.disabled=current>=doc.numPages;outline();
        };
      }else{
        view.onscroll=null;spread.append(first);
        if(mode==='double'){
          if(box.even&&current%2&&current>1)spread.prepend(await extra(current-1));
          else if(box.even&&current===1){const pad=$('div','pdf-pad');pad.style.width=viewport.width+'px';spread.prepend(pad)}
          else if(current<doc.numPages)spread.append(await extra(current+1));
        }
      }
      update();
    }
    function show(n){return run(box,()=>draw(n))}
    box.jumpPage=show;
    function find(){
      const key=norm(search.value),generation=++findSeq;
      if(!key){msg.textContent='';active='';previousFind='';show(current);return}
      run(box,async()=>{
        const start=previousFind===key && previousPage===current?current%doc.numPages+1:current;
        for(let i=0;i<doc.numPages;i++){
          const n=(start+i-1)%doc.numPages+1;
          msg.textContent='扫描 '+n;
          const page=await doc.getPage(n);
          const text=await textFor(n,page);
          if(generation!==findSeq || !box.isConnected)return;
          if(text.flat.includes(key)){
            active=previousFind=key;previousPage=n;
            msg.textContent='第 '+n+' 页';await show(n);return;
          }
          if(n!==current)page.cleanup();
        }
        msg.textContent='未找到文字';
      });
    }
    search.oninput=()=>{findSeq++;msg.textContent='';if(!search.value)find()};
    search.addEventListener('keydown',e=>{if(e.key==='Enter')find()});
    await show(Number(box.dataset.page)||pageFrom(data.anchor)||pagePosition.read()||1);
    let last=view.clientWidth;
    resize=new ResizeObserver(()=>{
      if(Math.abs(view.clientWidth-last)<2)return;
      last=view.clientWidth;clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>show(current),160);
    });
    if(box.isConnected)resize.observe(view);
  }

  async function mermaid(box, source) {
    const details=$('details','pl-source'), code=$('pre');
    code.textContent=source;
    details.append($('summary','','查看图表源码'),code);
    box.append(details);
    try{
      // Do not allow per-document configuration or interactive directives.
      if(source.length>50000 || /^\s*---|%%\s*\{|^\s*(?:click|linkStyle\s+\d+\s+url)\s|javascript\s*:|<\s*\/?\s*(?:script|iframe|img|style|object|embed|svg)\b|url\s*\(\s*['"]?(?!#)/im.test(source))
        throw new Error('已忽略含交互指令、自定义配置或过长的图表。');
      await lib('mermaid');
      if(!box.isConnected)return;
      const engine=window.mermaid;
      engine.initialize({startOnLoad:false,securityLevel:'strict',suppressErrorRendering:true,
        htmlLabels:false,flowchart:{htmlLabels:false},maxEdges:550,maxTextSize:50000,
        theme:document.documentElement.dataset.theme==='dark'?'dark':'neutral'});
      const id='plm'+crypto.randomUUID().replaceAll('-','');
      const {svg}=await engine.render(id,source);
      // Display as a non-interactive SVG image, never inject the SVG as markup.
      const image=$('img','pl-diagram');image.alt='Mermaid 图表';
      image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
      box.prepend(image);
    }catch(e){details.open=true;box.prepend($('p','pl-warning','图表未渲染，已保留源码。'+String(e.message||'').slice(0,130)))}
  }

  function sheet(box,data){
    const {sheets,truncated}=data;
    let tab=0,offset=0,key=-1,asc=true;
    const toolbar=$('div','pl-toolbar'), scroll=$('div','pl-tablewrap'), info=$('span','pl-status');
    const filter=field('search','在本表中查找');
    const change=()=>{offset=0;redraw()};
    const picker=select(sheets.map(s=>s.name),n=>{tab=n;filter.value='';key=-1;change()},'工作表');
    filter.oninput=change;
    const prev=button('‹',()=>{offset-=100;redraw()},'前 100 行');
    const next=button('›',()=>{offset+=100;redraw()},'后 100 行');
    toolbar.append(picker,filter,prev,info,next);
    box.append(toolbar,scroll);
    if(truncated)box.append($('small','pl-warning','表格过大，仅显示受限范围内的数据。'));
    const collator=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'});
    function redraw(){
      const rows=sheets[tab].rows;
      const query=norm(filter.value);
      const result=rows.map((cells,i)=>({cells,i})).filter(x=>!query||x.cells.some(c=>norm(c).includes(query)));
      if(key>=0)result.sort((a,b)=>collator.compare(a.cells[key]||'',b.cells[key]||'')*(asc?1:-1));
      const displayed=result.slice(offset,offset+100);
      const columns=rows.reduce((n,r)=>Math.max(n,r.length),0);
      const table=$('table'),head=$('thead'),titles=$('tr'),body=$('tbody');
      titles.append($('th','','#'));
      const letter=k=>k<26?String.fromCharCode(65+k):letter(Math.floor(k/26)-1)+letter(k%26);
      for(let i=0;i<columns;i++){
        const th=$('th');
        th.append(button(letter(i)+(i===key?(asc?' ↑':' ↓'):''),()=>{asc=i!==key||!asc;key=i;change()},'按此列排序'));
        titles.append(th);
      }
      for(const row of displayed){
        const tr=$('tr');tr.append($('th','',row.i+1));
        for(let i=0;i<columns;i++)tr.append($('td','',row.cells[i]||''));
        body.append(tr);
      }
      head.append(titles);table.append(head,body);scroll.replaceChildren(table);scroll.scrollTop=0;
      prev.disabled=offset===0;next.disabled=offset+100>=result.length;
      info.textContent=result.length?(offset+1)+'–'+(offset+displayed.length)+' / '+result.length:'没有记录';
    }
    redraw();
  }

  function chapters(box,isBook){
    const rows=Array.from(box.children).filter(n=>n.matches(isBook?'.pl-chapter':'.pl-base-view'));
    if(!rows.length)return;
    const chapterPosition=position(box);
    let ix=0;
    const bar=$('div','pl-toolbar');
    const prev=button('‹',()=>change(ix-1),'上一章'),next=button('›',()=>change(ix+1),'下一章');
    const picker=select(rows.map((n,i)=>isBook?(i+1)+' · '+n.dataset.label:n.dataset.label),n=>change(n),isBook?'章节':'视图');
    const status=$('span','pl-status');
    if(isBook)bar.append(prev,picker,next,status);
    else bar.append($('span','pl-status','视图'),picker);
    box.prepend(bar);
    function change(n,scroll=true,bookmark=''){
      if(!rows[n])return;
      rows[ix].hidden=true;ix=n;rows[ix].hidden=false;
      picker.value=n;prev.disabled=n===0;next.disabled=n===rows.length-1;
      status.textContent=(n+1)+' / '+rows.length;
      if(isBook)chapterPosition.save(n);
      if(scroll){
        window.reader?.interrupt?.();
        const target=bookmark&&Array.from(rows[n].querySelectorAll('[data-bookmark]')).find(el=>el.dataset.bookmark===bookmark);
        (target||box).scrollIntoView({block:'start'});
      }
    }
    box.showChapter=section=>change(rows.indexOf(section),false);
    box.addEventListener('click',e=>{
      const link=e.target.closest('a[data-chapter]');
      if(!link)return;
      e.preventDefault();e.stopPropagation();change(Number(link.dataset.chapter),true,link.dataset.dest);
    });
    change(isBook?clamp(Math.floor(chapterPosition.read()),0,rows.length-1):0,false);
  }

  // The board is a single camera over a fixed set of document coordinates.
  // No edit handles are created and pointer gestures never mutate source data.
  function board(box,bounds){
    let x=0,y=0,z=1,drag=null;
    const bar=$('div','pl-toolbar'), view=$('div','pl-board'), world=$('div','pl-world');
    const zoom=$('span','pl-status');
    view.tabIndex=0;view.setAttribute('aria-label','画布。滚轮缩放，拖动平移，按 0 复位。');
    view.append(world);box.append(bar,view);
    const apply=()=>{
      world.style.transform='translate('+x+'px,'+y+'px) scale('+z+')';
      view.style.backgroundPosition=x+'px '+y+'px';
      zoom.textContent=Math.round(z*1000)/10+'%';
    };
    const fit=()=>{
      const w=Math.max(100,view.clientWidth),h=Math.max(100,view.clientHeight);
      z=clamp(Math.min((w-54)/Math.max(1,bounds.r-bounds.l),(h-52)/Math.max(1,bounds.b-bounds.t)),.000001,1.4);
      x=(w-z*(bounds.l+bounds.r))/2;y=(h-z*(bounds.t+bounds.b))/2;apply();
    };
    const step=(ratio,px=view.clientWidth/2,py=view.clientHeight/2)=>{
      const before=z;
      z=clamp(z*ratio,.000001,12);
      x=px-(px-x)*z/before;y=py-(py-y)*z/before;apply();
    };
    bar.append(button('−',()=>step(.8),'缩小'),zoom,button('+',()=>step(1.25),'放大'),
      button('全图',fit,'适应画布'),button('1:1',()=>step(1/z),'实际尺寸'),
      $('span','pl-status','滚轮缩放 · 拖动平移'));
    view.addEventListener('wheel',e=>{
      if(e.target.closest('a'))return;
      e.preventDefault();
      const r=view.getBoundingClientRect();
      step(Math.exp(-clamp(e.deltaY,-500,500)*.0017),e.clientX-r.left,e.clientY-r.top);
    },{passive:false});
    view.onpointerdown=e=>{
      if(e.button!==0||e.target.closest('a,button'))return;
      drag=[e.clientX-x,e.clientY-y];view.setPointerCapture(e.pointerId);view.classList.add('dragging');
    };
    view.onpointermove=e=>{if(drag){x=e.clientX-drag[0];y=e.clientY-drag[1];apply()}};
    view.onpointerup=view.onpointercancel=view.onlostpointercapture=()=>{drag=null;view.classList.remove('dragging')};
    view.onkeydown=e=>{
      if(e.key==='0')fit();
      else if(e.key==='+'||e.key==='=')step(1.2);
      else if(e.key==='-')step(.8);
      else if(e.key.startsWith('Arrow')){
        x+=e.key==='ArrowLeft'?40:e.key==='ArrowRight'?-40:0;
        y+=e.key==='ArrowUp'?40:e.key==='ArrowDown'?-40:0;apply();
      }else return;
      e.preventDefault();e.stopPropagation();
    };
    fit();return world;
  }
  function svg(tag,attrs={}){
    const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));
    return node;
  }
  function layer(world){
    const s=svg('svg',{width:1,height:1,overflow:'visible'});
    const id='tip'+crypto.randomUUID().replaceAll('-','');
    const tip=svg('marker',{id,markerWidth:7,markerHeight:7,refX:8,refY:5,orient:'auto-start-reverse',viewBox:'0 0 10 10'});
    tip.append(svg('path',{d:'M0 0L10 5L0 10Z',fill:'context-stroke'}));
    const defs=svg('defs');defs.append(tip);s.append(defs);
    world.append(s);return [s,'url(#'+id+')'];
  }
  const safeColor = (color,fallback) => typeof color==='string' && /^#[\da-f]{3,8}$/i.test(color)?color:fallback;
  function bounds(nodes){
    const out={l:Infinity,t:Infinity,r:-Infinity,b:-Infinity};
    for(const n of nodes){
      const x=number(n.x),y=number(n.y),w=number(n.width),h=number(n.height);
      out.l=Math.min(out.l,x,x+w);out.r=Math.max(out.r,x,x+w);
      out.t=Math.min(out.t,y,y+h);out.b=Math.max(out.b,y,y+h);
    }
    return out;
  }
  function canvas(box,data){
    const nodes=(data.nodes||[]).filter(n=>n&&typeof n==='object');
    if(!nodes.length)return warn(box,'这张画布还没有卡片。');
    const world=board(box,bounds(nodes)),map=new Map(nodes.map(n=>[n.id,n]));
    const hues=['var(--edge)','#d56c5a','#da9846','#c7b146','#58a467','#4a99c9','#9871ce'];
    const color=v=>safeColor(v,hues[Number(v)]||hues[0]);
    const [drawing,tip]=layer(world);
    function point(n,side){
      const x=number(n.x),y=number(n.y),w=number(n.width),h=number(n.height);
      return (new Map([['left',[x,y+h/2,-1,0]],['right',[x+w,y+h/2,1,0]],['top',[x+w/2,y,0,-1]],['bottom',[x+w/2,y+h,0,1]]])).get(side)||[x+w/2,y+h/2,0,0];
    }
    for(const e of data.edges||[]){
      if(!e)continue;
      const n=map.get(e.fromNode),m=map.get(e.toNode);if(!n||!m)continue;
      const [a,b,p,q]=point(n,e.fromSide||'right'),[c,d,u,v]=point(m,e.toSide||'left');
      const t=clamp(Math.hypot(c-a,d-b)*.4,32,340);
      const curve=svg('path',{d:['M',a,b,'C',a+t*p,b+t*q,c+t*u,d+t*v,c,d].join(' '),
        fill:'none',stroke:e.color?color(e.color):'var(--quiet)','stroke-width':2.5});
      if(e.toEnd!=='none')curve.setAttribute('marker-end',tip);
      if(e.fromEnd==='arrow')curve.setAttribute('marker-start',tip);
      drawing.append(curve);
      if(e.label){
        const text=svg('text',{x:(a+c)/2,y:(b+d)/2-12,'text-anchor':'middle',fill:'var(--ink)',
          stroke:'var(--rail)','stroke-width':6,'paint-order':'stroke','font-size':16});
        text.textContent=e.label;drawing.append(text);
      }
    }
    for(const n of nodes){
      const group=n.type==='group',card=$('div',group?'pl-card pl-group':'pl-card');
      card.style.setProperty('--tone',color(n.color));
      Object.assign(card.style,{left:number(n.x)+'px',top:number(n.y)+'px',
        width:clamp(number(n.width,240),1,30000)+'px',height:clamp(number(n.height,120),1,30000)+'px'});
      if(group)card.append($('span','pl-group-name',n.label||''));
      else if(n.type==='file'){
        if(n.asset && String(n.asset).startsWith('https://assets.pageleaf.invalid/')){
          const img=$('img');img.draggable=false;img.alt=n.file;img.src=n.asset;card.append(img);
        }else{
          const content=String(n.preview||'').trim();
          const heading=content.match(/^#{1,6}\s+([^\n]+)/);
          const title=$(n.resolved?'a':'strong','',heading?.[1]||String(n.file||'笔记').split('/').pop().replace(/\.md$/i,''));
          title.title=n.file||'';
          if(n.resolved){title.href='#';title.dataset.path=n.resolved;title.dataset.anchor=String(n.subpath||'').replace(/^#/,'')}
          const lines=content.slice(heading?.[0].length||0).trim().replace(/\n{2,}/g,'\n')
            .replace(/^[-*] \[ \] /gm,'☐ ').replace(/^[-*] \[x\] /gim,'☑ ')
            .replace(/\[\[([^\]\n|]+)(?:\|([^\]\n]+))?\]\]/g,(_,target,alias)=>alias||target);
          card.append(title,$('div','pl-card-note',lines));
        }
      }else if(n.type==='link' && /^https?:\/\//i.test(n.url)){
        const link=$('a','',String(n.url));link.href='#';link.dataset.url=n.url;card.append(link);
      }else{
        const text=String(n.text||n.url||'');
        const heading=text.match(/^#{1,6}\s+([^\n]+)/);
        if(heading)card.append($('strong','',heading[1]));
        card.append($('div','pl-card-note',text.slice(heading?.[0].length||0).trim()));
      }
      const text=card.querySelector('.pl-card-note');
      if(text){
        const leading=card.firstChild===text?0:32;
        text.style.webkitLineClamp=Math.max(1,Math.floor((number(n.height,120)-40-leading)/24));
      }
      world.append(card);
    }
  }
  async function excalidraw(box,payload){
    let json=payload.source;
    if(payload.compressed){
      if(json.length>3_000_000)throw new Error('压缩图稿过大。');
      await lib('lz-string');
      json=window.LZString.decompressFromBase64(json.replace(/\s/g,''));
    }
    const data=JSON.parse(json);
    const nodes=(data?.elements||[]).filter(x=>x&&!x.isDeleted);
    if(!nodes.length)return warn(box,'图稿没有可显示的元素。');
    if(nodes.length>12000)throw new Error('图稿包含过多元素。');
    const world=board(box,bounds(nodes)),[drawing,tip]=layer(world);
    const bg=safeColor(data.appState?.viewBackgroundColor,'#ffffff');
    world.parentNode.style.backgroundColor=bg;
    let unsupported=0;
    for(const n of nodes){
      const x=number(n.x),y=number(n.y),w=number(n.width),h=number(n.height);
      const stroke=safeColor(n.strokeColor,'#202020'),fill=safeColor(n.backgroundColor,'none');
      const common={stroke,fill,'stroke-linejoin':'round','stroke-linecap':'round',
        'stroke-width':clamp(number(n.strokeWidth,1.5),.3,100)};
      if(n.strokeStyle==='dashed')common['stroke-dasharray']='9 6';
      if(n.strokeStyle==='dotted')common['stroke-dasharray']='1 5';
      let shape;
      if(['rectangle','frame','embeddable','iframe'].includes(n.type))
        shape=svg('rect',{...common,width:Math.abs(w),height:Math.abs(h),rx:n.roundness?10:0});
      else if(n.type==='ellipse')shape=svg('ellipse',{...common,cx:w/2,cy:h/2,rx:Math.abs(w/2),ry:Math.abs(h/2)});
      else if(n.type==='diamond')shape=svg('polygon',{...common,points:[w/2,0,w,h/2,w/2,h,0,h/2].join(' ')});
      else if(['freedraw','draw','line','arrow'].includes(n.type)){
        const pts=(n.points||[]).slice(0,100000).map(p=>[number(p?.[0]),number(p?.[1])].join(',')).join(' ');
        shape=svg('polyline',{...common,points:pts,fill:n.type==='line'?fill:'none'});
        if(n.type==='arrow' && n.endArrowhead!==null)shape.setAttribute('marker-end',tip);
        if(n.startArrowhead)shape.setAttribute('marker-start',tip);
      }else if(n.type==='text'){
        const size=clamp(number(n.fontSize,20),4,300),gap=size*clamp(number(n.lineHeight,1.25),.7,4);
        const tx=n.textAlign==='center'?w/2:n.textAlign==='right'?w:0;
        shape=svg('text',{fill:stroke,'font-size':size,'text-anchor':n.textAlign==='center'?'middle':n.textAlign==='right'?'end':'start',
          'font-family':n.fontFamily===3?'monospace':'Segoe UI, Microsoft YaHei, sans-serif'});
        String(n.text||n.originalText||'').split('\n').forEach((s,i)=>{
          const t=svg('tspan',{x:tx,y:size*0.9+i*gap});t.textContent=s;shape.append(t);
        });
      }else if(n.type==='image'){
        const src=data.files?.[n.fileId]?.dataURL;
        if(typeof src!=='string'||!/^data:image\/(?:png|jpeg|gif|webp|bmp);base64,/i.test(src)){unsupported++;continue}
        shape=svg('image',{href:src,width:w,height:h});
      }else{unsupported++;continue}
      shape.setAttribute('opacity',clamp(number(n.opacity,100)/100,0,1));
      shape.setAttribute('transform','translate('+x+' '+y+') rotate('+(number(n.angle)*180/Math.PI)+' '+(w/2)+' '+(h/2)+')');
      drawing.append(shape);
    }
    if(unsupported)box.append($('small','pl-warning',unsupported+' 个特殊元素或外部图片未显示。'));
  }

  const formats=new Map([['pdf',pdf],['mermaid',mermaid],['sheet',sheet],['canvas',canvas],
    ['excalidraw',excalidraw],['epub',box=>chapters(box,true)],['base',box=>chapters(box,false)],
    ['media',box=>{
      const media=box.querySelector('video,audio');
      if(!media)return;
      const state=position(box);
      let last=state.read();
      function resume(){
        if(last>0 && last<media.duration-1 && media.currentTime<1)media.currentTime=last;
      }
      if(media.readyState>=1)resume();else media.addEventListener('loadedmetadata',resume,{once:true});
      media.addEventListener('timeupdate',()=>{
        if(Math.abs(media.currentTime-last)>8){last=media.currentTime;state.save(last)}
      });
      media.addEventListener('pause',()=>state.save(media.currentTime));
      media.addEventListener('ended',()=>state.save(0));
      media.addEventListener('error',()=>box.append($('small','pl-warning','此设备无法解码音视频，请检查文件格式。')),{once:true});
      cleanup.set(box,()=>{media.pause();media.removeAttribute('src');media.load()});
    }]]);
  window.renderFormats=root=>{
    if(!root)return;
    for(const box of root.querySelectorAll('.pl-format[data-format]:not([data-attached])')){
      const initialize=formats.get(box.dataset.format);
      if(!initialize)continue;
      box.dataset.attached='true';
      run(box,()=>{
        const source=box.querySelector(':scope > template');
        const data=source ? JSON.parse(source.content.textContent):null;
        source?.remove();
        return initialize(box,data);
      });
    }
  };
  window.addEventListener('readerNote',()=>window.renderFormats(document.getElementById('content')));
})();
