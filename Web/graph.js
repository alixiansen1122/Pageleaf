'use strict';
(()=>{
  const dialog=document.createElement('dialog');
  dialog.id='plGraph';dialog.setAttribute('aria-label','关系图谱');
  dialog.innerHTML=[
    '<header><h2>关系图谱</h2><button id="pgGlobal">全库</button><button id="pgLocal">局部</button>',
    '<select aria-label="链接深度" id="pgDepth"><option value="1">一层</option><option value="2" selected>两层</option><option value="3">三层</option></select>',
    '<span id="pgCount"></span><button id="plGraph3d" title="切换立体视角">3D</button>',
    '<button id="pgExit" aria-label="关闭图谱">×</button></header>',
    '<section id="pgSpace"><canvas id="plGraphCanvas" aria-label="单击圆点预览，拖动移动，滚轮缩放"></canvas>',
    '<div id="pgLegend"></div><footer><button id="pgOut" aria-label="缩小">−</button><button id="pgFit">复位</button><button id="pgIn" aria-label="放大">＋</button><span id="pgTip"></span></footer></section>',
    '<aside><div id="pgLookup"><input id="pgQuery" type="search" autocomplete="off" placeholder="定位笔记…" aria-label="定位笔记"><div hidden id="pgResults"></div></div>',
    '<div class="pg-row"><select id="pgColor" aria-label="颜色"><option value="folder">按文件夹</option><option value="tag">按标签</option><option value="cluster">按聚类</option></select>',
    '<label><input id="pgHide" type="checkbox">隐藏孤点</label></div>',
    '<div class="pg-row"><button id="pgPlay">回放</button><input id="pgTime" aria-label="按创建时间回放" type="range" min="1" max="100" value="100" style="min-width:0;width:100%"></div><small id="pgDate"></small>',
    '<div class="pg-row"><button id="pgRemember">记住视角</button><button id="pgRestore">还原视角</button></div>',
    '<div class="pg-row"><select aria-label="图谱导出" id="pgExport"><option value="png">PNG</option><option value="svg">SVG</option><option value="graphml">GraphML</option></select><button id="pgWrite">导出图谱</button></div><small id="pgSaved"></small>',
    '<article><small id="pgFolder"></small><h3 id="plGraphTitle"></h3><p id="pgText"></p><small id="pgLinks"></small><button id="pgOpen">打开阅读</button></article>',
    '<div class="pg-row"><strong>最短路径</strong><button id="pgSet">设为起点</button></div>',
    '<small id="pgInfo">选定起点后，单击另一篇笔记或搜索终点。</small><ol id="pgRoute"></ol></aside>'
  ].join('');
  document.body.append(dialog);
  const $=id=>dialog.querySelector('#'+id),canvas=$('plGraphCanvas'),ctx=canvas.getContext('2d');
  let nodes=new Map(), visible=[], edges=[], focus, dest, hover, mode, start, route=[], three=false;
  let scale,dx,dy,yaw,pitch,drag,frame,epoch=0,preview=0,active=0;
  const palette=['#238870','#b37938','#547eb8','#a85b60','#7c67a1','#728f41','#ba6551','#228692'];
  function button(label,onClick){
    const button=document.createElement('button');button.textContent=label;button.onclick=onClick;return button;
  }
  // Both outgoing and incoming links are traversable. The complete graph is used for paths.
  function walk(from,to,limit=Infinity){
    const steps=new Map([[from,0]]),prev=new Map(),q=[from];
    for(let i=0;i<q.length;i++){
      const n=q[i];
      if(n===to)break;
      if(steps.get(n)>=limit)continue;
      for(const next of n.links)if(!steps.has(next)){
        steps.set(next,steps.get(n)+1);prev.set(next,n);q.push(next);
      }
    }
    if(!to)return q;
    if(!steps.has(to))return [];
    const path=[];
    for(let n=to;n;n=prev.get(n))path.push(n);
    return path.reverse();
  }
  function clusters(){
    // Asynchronous label propagation on the displayed subgraph, with deterministic ties.
    for(const n of visible)n.group=n.id;
    for(let j=0;j<7;j++){
      let changed=false;
      for(const n of visible){
        const counts=new Map();let value=n.group,max=0;
        for(const q of n.links)if(q.active===active){
          const c=(counts.get(q.group)||0)+1;counts.set(q.group,c);
          if(c>max||(c===max&&q.group<value)){value=q.group;max=c}
        }
        if(value!==n.group){changed=true;n.group=value}
      }
      if(!changed)break;
    }
  }
  function groups(){
    const by=$('pgColor').value,colors=new Map();
    if(by==='cluster')clusters();
    for(const n of visible){
      const key=by==='tag'?(n.tags[0]?'#'+n.tags[0]:'无标签'):by==='cluster'?n.group:n.folder;
      if(!colors.has(key))colors.set(key,palette[colors.size%palette.length]);
      n.color=colors.get(key);
    }
    $('pgLegend').replaceChildren();
    let i=0;
    for(const [name,color] of colors){
      if(i===8){$('pgLegend').append('另 '+(colors.size-i)+' 组');break}
      const item=document.createElement('span');item.style.setProperty('--swatch',color);
      item.textContent=by==='cluster'?'群组 '+(i+1):name;
      $('pgLegend').append(item);i++;
    }
  }
  let sequence=[],timer;
  function stop(){clearInterval(timer);timer=null;$('pgPlay').textContent='回放'}
  $('pgPlay').onclick=()=>{
    if(timer){stop();return}
    if(!sequence.length)return;
    if(+$('pgTime').value>=sequence.length)$('pgTime').value=1;
    const speed=Math.max(1,Math.ceil(sequence.length/40));
    $('pgPlay').textContent='暂停';build();
    timer=setInterval(()=>{
      $('pgTime').value=+$('pgTime').value+speed;build();
      if(+$('pgTime').value>=sequence.length)stop();
    },440);
  };
  $('pgTime').oninput=()=>{stop();build()};
  function build(){
    if(!focus)return;
    const all=mode==='local'?walk(focus,null,+$('pgDepth').value):Array.from(nodes.values());
    const count=+$('pgTime').value;
    const eligible=n=>n&&n.rank<count&&(!$('pgHide').checked||n.links.size);
    $('pgDate').textContent=sequence.length?new Date(sequence[count-1].created).toLocaleDateString()+' · 建库顺序 '+count+' / '+sequence.length:'';
    const view=all.filter(eligible);
    // Draw a bounded view of dense libraries while keeping the selection and its path.
    const important=[...route.slice(0,1100),focus,dest].filter(eligible);
    if(mode==='global'&&view.length>1200)view.sort((a,b)=>b.links.size-a.links.size);
    visible=Array.from(new Set([...important,...view.slice(0,1200)])).slice(0,1200);
    active++;edges=[];hover=null;
    for(const n of visible)n.active=active;
    for(const n of visible)for(const other of n.links){
      if(n.id<other.id&&other.active===active&&edges.length<9000)edges.push([n,other]);
    }
    $('pgCount').textContent=visible.length+' 篇'+(view.length>1200?' · 共 '+view.length+' 篇，已抽样':'')+' · '+edges.length+' 条连接'+(edges.length===9000?'（上限）':'');
    $('pgDepth').hidden=mode!=='local';
    $('pgGlobal').setAttribute('aria-pressed',mode==='global');
    $('pgLocal').setAttribute('aria-pressed',mode==='local');
    groups();layout();reset();
  }
  function layout(){
    const size=visible.length;
    // Golden-angle seed followed by spring relaxation. Use sampled repulsion on large graphs.
    const spread=165/Math.sqrt(Math.max(1,size)),step=Math.ceil(size/130);
    visible.forEach((n,i)=>{
      const a=2.3999632*i, d=spread*Math.sqrt(i);
      n.x=Math.cos(a)*d;n.y=Math.sin(a)*d;n.z=85*Math.sin(i*4.733);n.vx=n.vy=0;
      n.radius=2+Math.min(11,Math.sqrt(n.incoming)*2)+(size<50?3:0);
    });
    for(let t=0;t<(size<150?90:30);t++){
      for(let i=0;i<size;i++){
        const n=visible[i];
        for(let j=(i+1+t%step);j<size;j+=step){
          const m=visible[j],x=n.x-m.x,y=n.y-m.y,d=x*x+y*y+1;
          const k=.055*spread*spread*step/d;
          n.vx+=k*x;n.vy+=k*y;m.vx-=k*x;m.vy-=k*y;
        }
      }
      for(const [a,b] of edges){
        const x=b.x-a.x,y=b.y-a.y;
        const f=.038*(1-1.24*spread/Math.max(1,Math.hypot(x,y)));
        a.vx+=x*f;a.vy+=y*f;b.vx-=x*f;b.vy-=y*f;
      }
      for(const n of visible){
        n.x+=Math.max(-8,Math.min(8,n.vx-=n.x*.009));n.vx*=.54;
        n.y+=Math.max(-8,Math.min(8,n.vy-=n.y*.009));n.vy*=.54;
      }
    }
    for(const axis of ['x','y']){
      const values=visible.map(n=>n[axis]),lo=Math.min(...values),hi=Math.max(...values);
      for(const n of visible)n[axis]=(n[axis]-(hi+lo)/2)*350/Math.max(90,hi-lo);
    }
  }
  function reset(){
    dx=dy=0;scale=1;yaw=three?.62:0;pitch=three?-.32:0;
    $('plGraph3d').setAttribute('aria-pressed',three);
    $('pgTip').textContent=three?'拖动旋转 · Shift 拖动平移 · 滚轮缩放':'拖动平移 · 滚轮缩放 · 圆点大小表示被引用次数';
    paint();
  }
  function paint(){
    cancelAnimationFrame(frame);frame=requestAnimationFrame(draw);
  }
  function draw(){
    if(!dialog.open)return;
    const w=canvas.clientWidth,h=canvas.clientHeight,pixel=window.devicePixelRatio||1;
    if(!w||!h)return;
    if(canvas.width!==Math.round(w*pixel)||canvas.height!==Math.round(h*pixel)){
      canvas.width=Math.round(w*pixel);canvas.height=Math.round(h*pixel);
    }
    ctx.setTransform(pixel,0,0,pixel,0,0);ctx.clearRect(0,0,w,h);
    const css=getComputedStyle(dialog),c=k=>css.getPropertyValue('--'+k).trim();
    const z=scale*Math.max(.25,Math.min((w-160)/350,(h-175)/350));
    for(const n of visible){
      const x=n.x*Math.cos(yaw)-n.z*Math.sin(yaw),a=n.x*Math.sin(yaw)+n.z*Math.cos(yaw);
      const y=n.y*Math.cos(pitch)-a*Math.sin(pitch),b=n.y*Math.sin(pitch)+a*Math.cos(pitch);
      n.p=three?560/(560-b):1;
      n.sx=w/2+dx+x*(three?z:scale*Math.max(.25,(w-155)/350))*n.p;n.sy=h/2+dy+y*z*n.p;
      n.r=n.radius*n.p*Math.min(2,Math.sqrt(scale));
    }
    const marked=new Set(route),near=hover||dest;
    ctx.lineCap='round';
    function line(a,b){ctx.moveTo(a.sx,a.sy);ctx.lineTo(b.sx,b.sy)}
    for(const high of [false,true]){
      ctx.beginPath();
      for(const [a,b] of edges)if((a===near||b===near)===high)line(a,b);
      ctx.strokeStyle=high?c('accent'):c('edge');ctx.lineWidth=high?1.5:1;
      ctx.globalAlpha=high?.75:edges.length>1000?.28:.88;ctx.stroke();
    }
    ctx.globalAlpha=1;ctx.beginPath();
    for(let i=1;i<route.length;i++)if(route[i].active===active&&route[i-1].active===active)line(route[i-1],route[i]);
    ctx.strokeStyle=c('active');ctx.lineWidth=3;ctx.stroke();
    const order=visible.slice().sort((a,b)=>a.p-b.p);
    for(const n of order){
      const strong=n===near||n===dest||marked.has(n);
      ctx.globalAlpha=strong||!hover||hover.links.has(n)?1:.38;
      ctx.fillStyle=n.color;ctx.strokeStyle=c('paper');ctx.lineWidth=1.6;
      ctx.beginPath();ctx.arc(n.sx,n.sy,n.r,0,Math.PI*2);ctx.fill();ctx.stroke();
      if(strong||n===start){
        ctx.strokeStyle=n.color;ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(n.sx,n.sy,n.r+3,0,Math.PI*2);ctx.stroke();
      }
    }
    ctx.globalAlpha=1;ctx.textBaseline='middle';ctx.textAlign='center';
    ctx.font='13px '+c('ui');ctx.lineWidth=4;ctx.strokeStyle=c('paper');ctx.lineJoin='round';
    const rects=[],labels=new Set([hover,dest,start,...route,...order.sort((a,b)=>b.incoming-a.incoming)]);
    for(const n of labels){
      if(!n||n.active!==active||rects.length>100)continue;
      const s=n.title.length>18?n.title.slice(0,17)+'…':n.title;
      const x=n.sx,y=n.sy+n.r+17,half=ctx.measureText(s).width/2;
      if(x+half<0||x-half>w||y<0||y>h||rects.some(r=>Math.abs(r.y-y)<21&&Math.abs(r.x-x)<r.half+half+10))continue;
      if(n!==hover&&n!==dest&&visible.some(m=>Math.abs(m.sx-x)<half+m.r&&Math.abs(m.sy-y)<m.r+9))continue;
      rects.push({x,y,half});ctx.fillStyle=n===dest?c('active'):c('ink');
      ctx.strokeText(s,x,y);ctx.fillText(s,x,y);
    }
    if(!visible.length){ctx.fillStyle=c('quiet');ctx.fillText('此范围暂无连接，请调整筛选条件',w/2,h/2)}
  }
  function find(event){
    let best=null,d=Infinity;
    for(const n of visible){
      const dist=Math.hypot(event.offsetX-n.sx,event.offsetY-n.sy);
      if(dist<Math.max(10,n.r+4)&&dist<d){best=n;d=dist}
    }
    return best;
  }
  function zoom(factor,x=0,y=0){
    const value=Math.min(12,Math.max(.25,scale*factor));
    dx=x+(dx-x)*value/scale;dy=y+(dy-y)*value/scale;scale=value;paint();
  }
  canvas.onwheel=e=>{e.preventDefault();zoom(e.deltaY<0?1.17:1/1.17,e.offsetX-canvas.clientWidth/2,e.offsetY-canvas.clientHeight/2)};
  canvas.onpointerdown=e=>{
    canvas.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,dx,dy,yaw,pitch,rotate:three&&!e.shiftKey,moved:false};
  };
  canvas.onpointermove=e=>{
    if(!drag){
      const current=find(e);
      if(current!==hover){hover=current;canvas.style.cursor=hover?'pointer':'grab';canvas.title=hover?.path||'';paint()}
      return;
    }
    const x=e.clientX-drag.x,y=e.clientY-drag.y;
    if(Math.hypot(x,y)>3)drag.moved=true;
    if(drag.rotate){yaw=drag.yaw+x/145;pitch=drag.pitch+y/145}
    else{dx=drag.dx+x;dy=drag.dy+y}
    paint();
  };
  canvas.onpointerup=e=>{const n=find(e);if(drag&&!drag.moved&&n)select(n);drag=null};
  canvas.onpointercancel=()=>{drag=null};
  canvas.onpointerleave=()=>{hover=null;paint()};
  function pathPanel(){
    $('pgRoute').replaceChildren();
    $('pgSet').textContent=start?'清除起点':'设为起点';
    route=start&&start!==dest?walk(start,dest):[];
    $('pgInfo').textContent=!start?'选定起点后，单击另一篇笔记或搜索终点。':
      start===dest?'从「'+start.title+'」出发，请选终点。':route.length?(route.length-1)+' 步 · 双向查找，含反向链接':'两篇笔记之间没有连通路径。';
    for(const n of route.slice(0,1100)){
      const li=document.createElement('li'),target=button(n.title,()=>openNote(n));
      target.title=n.path;li.append(target);$('pgRoute').append(li);
    }
    if(route.length>1100)$('pgRoute').append('仅列出前 1,100 个节点');
  }
  function openNote(n){if(!n)return;dialog.close();reader.go(n.path)}
  async function select(n,reframe=false){
    const token=++preview;dest=n;
    if(reframe&&mode==='local'&&!start)focus=n;
    if(start&&n!==start)mode='global';
    pathPanel();
    if(n.active!==active||reframe||route.length)build();else paint();
    $('pgFolder').textContent=n.path;
    $('plGraphTitle').textContent=n.title;
    $('pgLinks').textContent=n.incoming+' 次被引用　·　'+n.links.size+' 篇相连笔记';
    $('pgText').textContent='正在预览…';
    try{
      const data=await api('note',{path:n.path});
      if(token!==preview)return;
      const tpl=document.createElement('template');tpl.innerHTML=data.html;
      tpl.content.querySelectorAll('h1,svg,style,script').forEach(el=>el.remove());
      $('pgText').textContent=tpl.content.textContent.trim().replace(/\s+/g,' ').slice(0,200)||'打开阅读以查看内容。';
    }catch(e){if(token===preview)$('pgText').textContent=e.message}
  }
  function locate(n){
    $('pgResults').hidden=true;$('pgQuery').value='';
    if(!n.links.size)$('pgHide').checked=false;
    select(n,true);
  }
  $('pgQuery').oninput=e=>{
    const q=e.target.value.trim().toLowerCase(),results=$('pgResults');
    results.replaceChildren();results.hidden=!q;
    if(!q)return;
    for(const n of nodes.values())if(n.path.toLowerCase().includes(q)||n.title.toLowerCase().includes(q)){
      results.append(button(n.path,()=>locate(n)));if(results.children.length===15)break;
    }
    if(!results.childElementCount)results.textContent='没有匹配的笔记';
  };
  $('pgQuery').onkeydown=e=>{if(e.key==='Enter')$('pgResults').querySelector('button')?.click()};
  dialog.addEventListener('click',e=>{if(!e.target.closest('#pgLookup'))$('pgResults').hidden=true});
  $('pgSet').onclick=()=>{start=start?null:dest;pathPanel();paint()};
  $('pgOpen').onclick=()=>openNote(dest);
  $('pgGlobal').onclick=()=>{mode='global';build()};
  $('pgLocal').onclick=()=>{start=null;pathPanel();focus=dest;mode='local';build()};
  $('plGraph3d').onclick=()=>{three=!three;reset()};
  $('pgColor').onchange=()=>{groups();paint()};
  $('pgHide').onchange=$('pgDepth').onchange=build;
  $('pgFit').onclick=reset;$('pgIn').onclick=()=>zoom(1.3);$('pgOut').onclick=()=>zoom(1/1.3);
  $('pgRemember').onclick=()=>{
    if(!dest)return;
    const shelf=reader.vault.shelf;
    shelf.graphView={focus:focus.path,path:dest.path,mode,three,scale,dx,dy,yaw,pitch,color:$('pgColor').value,depth:$('pgDepth').value,hide:$('pgHide').checked};
    reader.save({shelf});$('pgSaved').textContent='已保存当前视角';
  };
  $('pgRestore').onclick=async()=>{
    const s=reader.vault.shelf.graphView;
    if(!s||!nodes.has(s.path)){$('pgSaved').textContent='没有可恢复的视角';return}
    start=null;mode=s.mode;three=s.three;focus=nodes.get(s.focus)||nodes.get(s.path);
    $('pgColor').value=s.color;$('pgDepth').value=s.depth;$('pgHide').checked=s.hide;
    await select(nodes.get(s.path));build();
    ({scale,dx,dy,yaw,pitch}=s);paint();
  };
  $('pgWrite').onclick=()=>{
    const ext=$('pgExport').value,w=canvas.clientWidth,h=canvas.clientHeight;
    const esc=t=>t.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    let content='';
    if(ext==='png')content=canvas.toDataURL().split(',')[1];
    if(ext==='svg'){
      content='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' '+h+'">';
      for(const [a,b] of edges)content+='<line x1="'+a.sx+'" y1="'+a.sy+'" x2="'+b.sx+'" y2="'+b.sy+'" stroke="#9badab"/>';
      for(const n of visible)content+='<circle cx="'+n.sx+'" cy="'+n.sy+'" r="'+n.r+'" fill="'+n.color+'"/><text font-size="12" text-anchor="middle" x="'+n.sx+'" y="'+(n.sy+n.r+15)+'">'+esc(n.title)+'</text>';
      content+='</svg>';
    }
    if(ext==='graphml'){
      content='<?xml version="1.0" encoding="UTF-8"?><graphml xmlns="http://graphml.graphdrawing.org/xmlns"><key id="path" for="node" attr.name="path" attr.type="string"/><graph edgedefault="undirected">';
      for(const n of nodes.values())content+='<node id="n'+n.id+'"><data key="path">'+esc(n.path)+'</data></node>';
      for(const n of nodes.values())for(const next of n.links)if(n.id<next.id)content+='<edge source="n'+n.id+'" target="n'+next.id+'"/>';
      content+='</graph></graphml>';
    }
    library.publish($('pgSaved'),{ext,content,title:'关系图谱'});
  };
  $('pgExit').onclick=()=>dialog.close();
  new ResizeObserver(paint).observe(canvas);
  dialog.onclose=()=>{
    stop();sequence=[];epoch++;preview++;nodes.clear();visible=[];edges=[];route=[];
    focus=dest=start=hover=drag=null;
    for(const id of ['pgResults','pgRoute','plGraphTitle','pgText','pgFolder','pgLinks','pgLegend','pgInfo'])$(id).replaceChildren();
    $('pgQuery').value='';$('pgResults').hidden=true;canvas.title='';canvas.width=1;
  };
  window.addEventListener('readerClose',()=>dialog.close());
  window.graph={async open(type){
    if(dialog.open||!reader.vault)return;
    if(reader.vault.indexing){reader.toast('请在索引完成后打开图谱。');return}
    mode=type;const token=++epoch;
    $('pgCount').textContent='读取链接中…';$('pgHide').checked=false;
    $('pgOpen').disabled=$('pgSet').disabled=$('pgLocal').disabled=true;
    dialog.showModal();
    try{
      const data=await api('graph');
      if(token!==epoch||!dialog.open)return;
      const files=new Map(reader.vault.files.map(n=>[n.path,n.title]));
      for(const entry of data){
        const path=entry.path;
        nodes.set(path,{id:nodes.size,path,title:files.get(path)||path.split('/').pop().replace(/\.md$/i,''),tags:entry.tags||[],
          folder:path.includes('/')?path.split('/')[0]:'根目录',links:new Set(),incoming:0});
      }
      for(const entry of data){
        const from=nodes.get(entry.path);
        for(const p of entry.targets){
          const to=nodes.get(p);if(!to||to===from)continue;
          from.links.add(to);to.links.add(from);to.incoming++;
        }
      }
      const dates=new Map(reader.vault.files.map(f=>[f.path,f.created||f.modified]));
      sequence=Array.from(nodes.values());for(const n of sequence)n.created=dates.get(n.path);
      sequence.sort((a,b)=>a.created-b.created||a.path.localeCompare(b.path));
      sequence.forEach((n,i)=>n.rank=i);
      $('pgTime').max=Math.max(1,sequence.length);$('pgTime').value=sequence.length;
      focus=nodes.get(reader.current?.path)||Array.from(nodes.values()).sort((a,b)=>b.incoming-a.incoming)[0];
      if(!focus){$('pgCount').textContent='当前库没有可显示的笔记';return}
      $('pgOpen').disabled=$('pgSet').disabled=$('pgLocal').disabled=false;
      await select(focus,true);
    }catch(e){$('pgCount').textContent=e.message}
  }};
})();
