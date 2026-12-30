'use strict';
// Only read the host's graph snapshot. The exported page contains the visible
// SVG and a fixed viewer; no vault paths, source HTML, or live links are copied.
window.leafCommands.push(['maps','知识探索','network','思维导图 知识矩阵 桑基图 时间河流 关联路径']);
window.maps=(()=>{
  const {panel,el,button,publish}=library;
  const palette=['#238274','#bc7841','#6278b5','#ae5773','#68954b','#986caa','#448eae','#988354','#7b8995'];
  const labels=['星系聚类','思维导图','树状关系','时间河流','桑基图','知识矩阵'];
  const short=(t,n=9)=>Array.from(t).length>n?Array.from(t).slice(0,n-1).join('')+'…':t;
  function select(name,values){
    const s=el('select');s.title=name;s.setAttribute('aria-label',name);
    for(const a of values)s.add(new Option(a,a));
    return s;
  }
  function svg(tag,props,parent,value){
    const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [k,v] of Object.entries(props))n.setAttribute(k,v);
    if(value!=null)n.textContent=value;
    parent.append(n);return n;
  }
  // The viewer is also embedded verbatim in a standalone, offline export.
  function viewer(box,caption,initial){
    const art=box.querySelector('svg'),[w,h]=art.getAttribute('viewBox').split(' ').slice(-2).map(Number);
    let x=0,y=0,scale=1,drag=null,moved=false;
    function apply(){
      art.setAttribute('viewBox',[x,y,w/scale,h/scale].join(' '));
    }
    function zoom(factor){
      const before=scale;scale=Math.max(.7,Math.min(7,scale*factor));
      x+=w*(1/before-1/scale)/2;y+=h*(1/before-1/scale)/2;apply();
    }
    function reset(){
      x=y=0;scale=1;apply();
    }
    function restore(p){
      if(p&&[p.x,p.y,p.scale].every(Number.isFinite)&&p.scale>=.7&&p.scale<=7){
        x=p.x;y=p.y;scale=p.scale;apply();
      }else reset();
    }
    function info(t){return t.closest('[data-point]')?.querySelector('title')?.textContent}
    art.onwheel=e=>{e.preventDefault();zoom(e.deltaY>0?.85:1.18)};
    art.onpointerdown=e=>{
      moved=false;drag={sx:e.clientX,sy:e.clientY,x,y};
    };
    art.onpointermove=e=>{
      if(!drag||!(e.buttons&1)){
        caption.textContent=info(e.target)||initial;return;
      }
      const dx=e.clientX-drag.sx,dy=e.clientY-drag.sy;
      if(!moved&&Math.hypot(dx,dy)<5)return;
      moved=true;art.setPointerCapture(e.pointerId);
      const step=Math.max(w/art.clientWidth,h/art.clientHeight)/scale;
      x=drag.x-dx*step;y=drag.y-dy*step;apply();
    };
    art.onpointercancel=art.onpointerup=()=>drag=null;
    art.onpointerleave=()=>{if(!drag)caption.textContent=initial};
    art.addEventListener('click',e=>{if(moved){e.stopPropagation();e.preventDefault()}moved=false},true);
    art.onclick=e=>{
      const selected=e.target.closest('[data-point]');
      for(const n of art.querySelectorAll('.marked'))n.classList.remove('marked');
      if(selected){selected.classList.add('marked');caption.textContent=info(selected)}
    };
    art.onkeydown=e=>{
      if(e.key==='Enter'||e.key===' '){e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}))}
      else if(e.key==='0')reset();
      else if(e.key==='+')zoom(1.3);
      else if(e.key==='-')zoom(.77);
    };
    box.querySelector('[data-zoom=in]').onclick=()=>zoom(1.3);
    box.querySelector('[data-zoom=out]').onclick=()=>zoom(.77);
    box.querySelector('[data-zoom=reset]').onclick=reset;
    return {restore,position:()=>({x,y,scale})};
  }
  async function open(){
    const vault=reader.vault;
    if(!vault||vault.indexing)return reader.toast('请等待索引完成。');
    const {dlg,aside,main,actions,foot,out}=panel('maps','知识探索',true);
    const mode=select('视图',labels),group=select('聚类方式',['按目录','按标签']),scope=select('筛选',['全部笔记','未读笔记','孤立分群','中心节点','相似笔记']);
    const q=el('input');q.type='search';q.placeholder='标题、路径或标签';q.setAttribute('aria-label',q.placeholder);
    actions(mode,group,scope,q);
    out.textContent='正在读取链接…';
    let raw;
    try{raw=await api('graph')}catch(e){out.textContent=e.message;return}
    if(!dlg.isConnected||reader.vault!==vault)return;
    const files=new Map(vault.files.map(f=>[f.path,f])),seen=new Set([...vault.history,...Object.keys(vault.study?.activity||{})]);
    const all=new Map();
    for(const n of raw){
      const f=files.get(n.path);if(!f)continue;
      all.set(n.path,{...f,targets:n.targets,tags:n.tags||[],adj:new Set(),in:0,read:seen.has(f.path),
        folder:f.path.includes('/')?f.path.split('/')[0]:'根目录',time:f.created||f.modified||0});
    }
    if(!all.size){out.textContent='这个库中没有可供探索的内容。';return}
    for(const n of all.values())for(const t of n.targets){
      const other=all.get(t);if(!other||n===other)continue;
      n.adj.add(other);other.adj.add(n);other.in++;
    }
    const byRank=(a,b)=>b.adj.size-a.adj.size||b.in-a.in;
    const ranked=[...all.values()].sort(byRank);
    const components=[];
    for(const n of ranked){
      if(n.component)continue;
      const cluster=[n];n.component=cluster;components.push(cluster);
      for(const item of cluster)for(const next of item.adj)if(!next.component){next.component=cluster;cluster.push(next)}
    }
    components.sort((a,b)=>b.length-a.length);
    const largest=components[0];
    let root=all.get(reader.current?.path)||ranked[0],routes=[],trail=[],tool=null,timer;
    let rows=[],graph=null,sample=[],legend=[],id=0,candidates=[];
    const frame=el('div',null,'map-frame'),caption=el('div',null,'map-note'),controls=el('div',null,'map-zoom');
    const legendBar=el('nav',null,'map-legend'),detail=el('section',null,'map-detail');
    for(const [key,name] of [['out','−'],['reset','复位'],['in','+']]){
      const b=button(name);b.dataset.zoom=key;b.title=key==='in'?'放大':key==='out'?'缩小':'复位视角';controls.append(b);
    }
    frame.append(controls);main.append(legendBar,frame,caption);aside.append(detail);
    function go(n){workPages.close();reader.go(n.path)}
    function center(n){
      root=n;routes=[];trail=[];render();
    }
    function link(n,fn=center,extra=''){
      const b=button(n.title,()=>fn(n),'map-link');b.title=n.path;
      b.append(el('small',extra||((n.read?'已读':'未读')+' · '+n.adj.size+' 篇关联')));return b;
    }
    function list(title,items){
      detail.replaceChildren(button('‹ 返回笔记信息',describe),el('h3',title));
      for(const n of items.slice(0,100))detail.append(link(n));
      if(items.length>100)detail.append(el('p','列出前 100 篇，可输入关键词进一步筛选。'));
      aside.scrollTop=0;
    }
    function groupKey(n){return group.selectedIndex?(n.tags[0]?'#'+n.tags[0]:'未标记'):n.folder}
    function groupIndex(n){const i=legend.indexOf(groupKey(n));return i<0?legend.length-1:i}
    function point(name,onClick){
      const n=svg('g',{'data-point':id++,role:'button',tabindex:'0','aria-label':name},graph);
      svg('title',{},n,name);n.addEventListener('click',onClick);return n;
    }
    function text(x,y,value,parent=graph,style={}){
      svg('text',{x,y,fill:'var(--ink)','font-size':14,'text-anchor':'middle',...style},parent,value);
    }
    function dot(n,x,y,show=true){
      const g=point(n.title+' · 被引用 '+n.in+' 次 · '+(n.read?'已读':'未读'),()=>center(n));
      const r=n===root?12:Math.min(10,4.5+Math.sqrt(n.adj.size)),color=palette[groupIndex(n)];
      if(n===root)svg('circle',{cx:x,cy:y,r:r+6,fill:'none',stroke:color,'stroke-width':1.5},g);
      svg('circle',{cx:x,cy:y,r,fill:n.read||n===root?color:'var(--paper)',stroke:color,'stroke-width':2.5},g);
      if(show)text(x,y+r+20,short(n.title),g,{'font-weight':n===root?650:450});
    }
    function clusters(){
      const sets=legend.map(()=>[]);
      for(const n of sample)sets[groupIndex(n)].push(n);
      const positions=new Map(),count=sets.length;
      const cols=count>6?4:count>4?3:count>1?2:1,lines=Math.ceil(count/cols),w=940/cols,h=540/lines;
      sets.forEach((nodes,i)=>{
        const cx=(i%cols+.5)*w+10,cy=(Math.floor(i/cols)+.5)*h+28;
        const radius=Math.min(w,h)*.39;
        if(!nodes.length)return;
        for(const r of [.54,1])svg('ellipse',{cx,cy,rx:radius*r*1.23,ry:radius*r,fill:'none',stroke:palette[i],'stroke-opacity':.25,'stroke-dasharray':'2 5'},graph);
        nodes.forEach((n,j)=>{
          const a=j*2.4+i,d=Math.sqrt(j/Math.max(1,nodes.length-1))*radius;
          positions.set(n,[cx+d*1.23*Math.cos(a),cy+d*Math.sin(a),j===0||nodes.length<10||j<3&&count<=4]);
        });
      });
      const edges=svg('g',{fill:'none',stroke:'var(--quiet)','stroke-opacity':.22},graph);
      let limit=900;
      for(const [n,[x,y]] of positions)for(const p of n.targets){
        const hit=positions.get(all.get(p));if(!hit||--limit<0)continue;
        const [u,v]=hit,em=n===root||all.get(p)===root;
        svg('path',{d:'M'+x+' '+y+' Q'+((x+u)/2+18)+' '+((y+v)/2-25)+' '+u+' '+v,
          ...(em?{stroke:'var(--accent)','stroke-opacity':.72,'stroke-width':1.8}:{})},edges);
      }
      for(const [n,[x,y,show]] of positions)dot(n,x,y,show);
    }
    function tree(sideways){
      const allowed=new Set(rows),shown=new Set([sample[0]]),levels=[[{n:sample[0]}]];
      for(let d=1;d<=4;d++){
        const found=[];
        for(const parent of levels[d-1]){
          for(const n of [...parent.n.adj].filter(n=>allowed.has(n)).sort(byRank)){
            if(shown.has(n)||found.length>=(sideways?12:8))continue;
            shown.add(n);found.push({n,parent});
          }
        }
        if(!found.length)break;
        levels.push(found);
      }
      levels.forEach((level,d)=>level.forEach((v,i)=>{
        const a=levels.length===1?.5:d/(levels.length-1),b=(i+.5)/level.length;
        const x=v.x=sideways?88+a*784:45+b*870,y=v.y=sideways?10+b*555:48+465*a;
        if(v.parent){
          const u=v.parent.x,t=v.parent.y,m=(u+x)/2,l=(t+y)/2;
          const curve=sideways?[m,t,m,y]:[u,l,x,l];
          svg('path',{d:'M'+u+' '+t+' C'+curve.join(' ')+' '+x+' '+y,fill:'none',stroke:palette[groupIndex(v.n)],'stroke-width':1.8,'stroke-opacity':.6},graph);
        }
      }));
      for(const layer of levels)for(const {x,y,n} of layer){
        const g=point(n.title,()=>center(n)),w=sideways?152:100,c=palette[groupIndex(n)];
        svg('rect',{x:x-w/2,y:y-17,width:w,height:34,rx:6,fill:'var(--paper)',stroke:c,'stroke-width':n===root?2.5:1.1},g);
        text(x,y+5,short(n.title,sideways?10:6),g);
      }
      sample=[...shown];
      return '按双向关联展开 · '+levels.length+' 层 · 点击节点重新展开';
    }
    function river(){
      const ordered=rows.slice().sort((a,b)=>a.time-b.time),first=ordered[0].time,last=ordered.at(-1).time;
      const count=Math.min(12,ordered.length),byOrder=last-first<86400000;
      const slices=Array.from({length:count},()=>legend.map(()=>[]));
      ordered.forEach((n,i)=>{
        const unit=byOrder?i/ordered.length:(n.time-first)/(last-first);
        slices[Math.min(count-1,Math.floor(unit*count))][groupIndex(n)].push(n);
      });
      const totals=slices.map(a=>a.reduce((s,b)=>s+b.length,0)),step=858/count,scale=406/Math.max(...totals);
      const floor=totals.map(v=>272+v*scale/2);
      for(let i=0;i<legend.length;i++){
        const before=floor.slice(),top=[],bottom=[],items=[];
        slices.forEach((slice,j)=>{
          const x=51+j*step;
          floor[j]-=slice[i].length*scale;
          top.push(x+','+floor[j],(x+step)+','+floor[j]);bottom.push(x+','+before[j],(x+step)+','+before[j]);
          for(const n of slice[i])items.push(n);
        });
        const label=legend[i]+' · '+items.length+' 篇',g=point(label,()=>list(label,items));
        svg('polygon',{points:[...top,...bottom.reverse()].join(' '),fill:palette[i],opacity:.84,stroke:'var(--paper)'},g);
      }
      slices.forEach((_,i)=>{
        const x=51+step*(i+.5),date=new Date(first+(last-first)*i/count);
        text(x,526,byOrder?String(1+Math.ceil(ordered.length*i/count)):date.toLocaleDateString('sv-SE').slice(2),graph,{'font-size':12});
        text(x,551,totals[i]+' 篇',graph,{fill:'var(--quiet)','font-size':12});
      });
      return byOrder?'创建时间集中在一天内，横轴按创建顺序分段，数字为起始序号':'横轴按创建时间等分 · 点击色带查看此组笔记';
    }

    function sankey(){
      const matrix=legend.map(()=>legend.map(()=>0)),allowed=new Set(rows);
      const left=legend.map(()=>0),right=left.slice();let total=0;
      for(const n of rows)for(const t of n.targets){
        const m=all.get(t);if(!allowed.has(m))continue;
        const i=groupIndex(n),j=groupIndex(m);
        matrix[i][j]++;left[i]++;right[j]++;total++;
      }
      if(!total){text(480,270,'筛选范围内没有可展示的链接');return '请选择更多笔记'}
      const k=(485-18*legend.length)/total;
      function draw(values,x){
        let y=50;
        return values.map((v,i)=>{
          const top=y,h=k*v;y+=h+18;
          if(v){
            svg('rect',{x,y:top,width:10,height:h,fill:palette[i]},graph);
            text(x===190?175:790,top+h/2+5,short(legend[i],8)+' · '+v,graph,{'text-anchor':x===190?'end':'start'});
          }
          return top;
        });
      }
      const a=draw(left,190),b=draw(right,760);
      text(162,25,'来源');text(810,25,'引用目标');
      matrix.forEach((row,i)=>row.forEach((count,j)=>{
        if(!count)return;
        const h=count*k,y=a[i]+h/2,z=b[j]+h/2;a[i]+=h;b[j]+=h;
        const name=legend[i]+' → '+legend[j]+' · '+count+' 次';
        const g=point(name,()=>list(name,rows.filter(n=>groupIndex(n)===i&&n.targets.some(t=>allowed.has(all.get(t))&&groupIndex(all.get(t))===j))));
        svg('path',{d:'M200 '+y+' C480 '+y+' 480 '+z+' 760 '+z,fill:'none',stroke:palette[i],'stroke-width':Math.max(.5,h),opacity:.48},g);
      }));
      return total+' 次有向引用 · 宽度表示链接数 · 点击带状连线查看来源';
    }
    function matrix(){
      const step=420/sample.length,w=Math.min(54,step);
      for(const [i,n] of sample.entries()){
        const a=128+i*w,b=304+i*w;
        text(290,a+w*.5+5,short(n.title,12),graph,{'text-anchor':'end'});
        text(b+w*.5,115,short(n.title,7),graph,{transform:'rotate(-48 '+(b+w*.5)+' 115)','text-anchor':'start'});
        for(const [j,m] of sample.entries()){
          const hit=n.targets.includes(m.path),props={x:304+j*w,y:a,width:w-2,height:w-2,rx:2};
          if(!hit)svg('rect',{...props,fill:i===j?'var(--edge)':'var(--rail)'},graph);
          else svg('rect',{...props,fill:palette[groupIndex(n)]},point(n.title+' → '+m.title,()=>center(m)));
        }
      }
      return '行引用列 · 点击有色方格定位被引用的笔记';
    }
    function paths(end){
      const result=[],blocked=new Map(),start=root;
      function shortest(){
        const queue=[start],parents=new Map([[start,null]]);
        for(const n of queue){
          for(const t of n.adj){
            if(parents.has(t)||blocked.get(n)?.has(t))continue;
            parents.set(t,n);
            if(t===end){
              const route=[];
              for(let p=end;p;p=parents.get(p))route.unshift(p);
              return route;
            }
            queue.push(t);
          }
        }
      }
      for(let i=0;i<3;i++){
        const r=shortest();if(!r)break;result.push(r);
        for(let j=1;j<r.length;j++){
          const n=r[j-1];if(!blocked.has(n))blocked.set(n,new Set());blocked.get(n).add(r[j]);
        }
      }
      routes=result;trail=[end];describe();
    }
    function describe(){
      detail.replaceChildren(el('small',root.read?'已读笔记':'未读笔记'),el('h3',root.title),el('p',root.path),
        button('打开原文',()=>go(root),'primary'));
      const facts=el('p','被引用 '+root.in+' 次 · '+root.targets.length+' 个出链');
      const dest=el('input');dest.placeholder='输入目标，查找路径';dest.setAttribute('aria-label',dest.placeholder);
      const matches=el('div');
      dest.oninput=()=>{
        matches.replaceChildren();const term=dest.value.trim().toLowerCase();
        if(!term)return;
        for(const n of ranked){
          if(n!==root&&(n.path+' '+n.title).toLowerCase().includes(term))matches.append(link(n,paths,n.path));
          if(matches.children.length===6)break;
        }
      };
      detail.append(facts,el('h4','关联路径'),dest,matches);
      if(trail.length){
        detail.append(el('p','到「'+trail[0].title+'」的独立路径 '+routes.length+' 条'));
        for(const r of routes){
          const b=button(r.slice(0,12).map(n=>n.title).join(' → ')+(r.length>12?' …':''),()=>list('路径 · '+r.length+' 篇',r),'map-link');
          detail.append(b);
        }
      }
      if(scope.value==='相似笔记'&&/\.md$/i.test(root.path)&&candidates.length){
        const compare=button('对比正文 · '+candidates.length+' 篇',()=>compareText(compare));
        compare.title='按标题、标签和关联择取至多 32 篇，在本机抽样正文';
        detail.append(compare);
      }
      const others=rows.filter(n=>n!==root);
      detail.append(el('h4',scope.value==='相似笔记'?'共同词组与引用':'探索笔记 · '+rows.length));
      for(const n of others.slice(0,40))detail.append(link(n));
      aside.scrollTop=0;
    }
    async function compareText(compare){
      compare.disabled=true;
      const origin=root,pool=candidates.slice(),results=[];
      const alive=()=>compare.isConnected&&reader.vault===vault;
      function phrases(s){
        // At most 12k characters per note. Mark equality only on complete raw strings.
        const raw=s.length<=12000?s:[s.slice(0,4000),s.slice(s.length/2-2000,s.length/2+2000),s.slice(-4000)].join('\n');
        const text=Array.from(raw.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,''));
        const bits=new Set();
        for(let i=2;i<text.length;i++)bits.add(text[i-2]+text[i-1]+text[i]);
        return bits;
      }
      let body;
      try{body=await api('compare',{path:origin.path})}
      catch(e){if(alive()){compare.disabled=false;out.textContent=e.message}return}
      const a=phrases(body);let skipped=0;
      for(const n of pool){
        if(!alive())return;
        compare.textContent='对比中 '+(results.length+skipped+1)+' / '+pool.length;
        try{
          const s=await api('compare',{path:n.path}),b=phrases(s);
          let count=0;
          for(const word of b)if(a.has(word))count++;
          const exact=body===s;
          results.push({n,exact,score:exact?1:2*count/Math.max(1,a.size+b.size)});
        }catch{skipped++}
      }
      if(!alive())return;
      detail.replaceChildren(button('‹ 返回笔记信息',describe),el('h3',origin.title),
        el('p','比较归一化后的三字词组。长文抽样开头、中间和结尾。超过 30 万字或读取失败跳过 '+skipped+' 篇。'));
      results.sort((a,b)=>Number(b.exact)-Number(a.exact)||b.score-a.score);
      for(const {n,exact,score} of results)detail.append(link(n,go,exact?'全文一致':'词组相似度 '+Math.round(100*score)+'%'));
      aside.scrollTop=0;
    }
    function similar(n){
      const grams=s=>{
        const v=s.slice(0,120).toLowerCase(),a=[];
        if(v.length===1)a.push(v);
        for(let i=1;i<v.length;i++)a.push(v.slice(i-1,i+1));
        return a;
      };
      const title=new Set(grams(n.title)),tags=new Set(n.tags);
      return m=>{
        let score=0;
        for(const tag of m.tags)if(tags.has(tag))score+=3;
        for(const word of new Set(grams(m.title)))if(title.has(word))score+=2;
        for(const t of m.adj)if(n.adj.has(t))score++;
        return score;
      };
    }
    function render(restore){
      clearTimeout(timer);
      const term=q.value.trim().toLowerCase(),type=scope.selectedIndex,view=mode.selectedIndex;
      rows=ranked.filter(n=>{
        if(type===1&&n.read||type===2&&n.component===largest&&largest.length>1||type===3&&!n.adj.size)return false;
        return !term||(n.title+' '+n.path+' '+n.tags.join(' ')).toLowerCase().includes(term);
      });
      if(type===3)rows=rows.slice(0,50);
      candidates=[];
      if(type===4){
        const score=similar(root);
        const scored=rows.map(n=>({n,s:score(n)})).sort((a,b)=>b.s-a.s);
        for(const {n} of scored)if(n!==root&&/\.md$/i.test(n.path)){
          candidates.push(n);if(candidates.length===32)break;
        }
        rows=[root,...scored.filter(x=>x.s&&x.n!==root).map(x=>x.n)];
      }
      if(rows.includes(root))rows=[root,...rows.filter(n=>n!==root)];
      else if(rows.length){root=rows[0];routes=[];trail=[]}
      graph?.remove();legendBar.replaceChildren();describe();tool=null;
      const totals=new Map();
      for(const n of rows)totals.set(groupKey(n),(totals.get(groupKey(n))||0)+1);
      legend=[...totals.keys()].sort((a,b)=>totals.get(b)-totals.get(a));
      if(legend.length>9)legend=[...legend.slice(0,8),'其他分组'];
      legend.forEach((name,i)=>{
        const b=button(short(name,10),()=>list(name,rows.filter(n=>groupIndex(n)===i)));b.title=name;
        const chip=el('i');chip.style.backgroundColor=palette[i];b.prepend(chip);legendBar.append(b);
      });
      graph=svg('svg',{viewBox:'0 0 960 580',role:'group','aria-label':labels[view],tabindex:'0'},frame);
      sample=rows.slice(0,view===5?18:110);
      if(!rows.length){text(480,276,'没有匹配的笔记');caption.textContent='试试其他关键词或筛选范围。';out.textContent='0 篇';return}
      const hint=[()=>{clusters();return '空心为未读 · 点选节点切换中心 · 拖动平移，滚轮缩放'},()=>tree(true),()=>tree(false),river,sankey,matrix][view]();
      caption.textContent=hint;
      const count=view===3||view===4?rows.length:sample.length;
      out.textContent=count+' / '+rows.length+' 篇入图 · 全库 '+components.length+' 个连通分群';
      tool=viewer(frame,caption,hint);
      if(restore===true)tool.restore(vault.shelf.mapView?.camera);
    }
    function save(){
      vault.shelf.mapView={path:root.path,mode:mode.value,scope:scope.value,group:group.value,q:q.value.slice(0,150),camera:tool?.position()};
      reader.save({shelf:vault.shelf});out.textContent='视角已保存在本机';
    }
    function recall(){
      const saved=vault.shelf.mapView;
      if(!saved){out.textContent='还没有保存的视角';return}
      for(const [key,node] of Object.entries({mode,scope,group}))if([...node.options].some(o=>o.value===saved[key]))node.value=saved[key];
      q.value=saved.q||'';root=all.get(saved.path)||root;routes=[];trail=[];render(true);
    }
    function exportPage(){
      if(!tool)return;
      const chart=graph.cloneNode(true),keys=el('div');
      for(const entry of legendBar.children){
        const row=el('span');row.append(entry.firstElementChild.cloneNode(),entry.textContent,'　');keys.append(row);
      }
      chart.setAttribute('viewBox','0 0 960 580');
      const content='<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
        '<meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; style-src &#39;unsafe-inline&#39;; script-src &#39;unsafe-inline&#39;; base-uri &#39;none&#39;; form-action &#39;none&#39;">'+
        '<title>页间 · '+mode.value+'</title><style>:root{--paper:#fff;--ink:#1c3530;--rail:#eef4f2;--edge:#cedcd6;--quiet:#60746b;--accent:#237769}body{font:15px system-ui;color:var(--ink);text-align:center}svg{display:block;width:100%;height:75vh;touch-action:none;user-select:none}button{border:0;background:var(--rail);padding:10px;margin:4px}g[data-point]{cursor:pointer}.marked,:focus-visible{outline:2px solid var(--accent)}i{display:inline-block;width:10px;height:10px;margin-right:6px}</style>'+
        '<h2>知识探索 · '+mode.value+'</h2>'+keys.outerHTML+'<main>'+chart.outerHTML+controls.outerHTML+'</main><p>拖动平移 · 滚轮缩放 · 点选查看</p>'+
        '<script>('+viewer.toString()+')(document.querySelector("main"),document.querySelector("p"),"拖动平移 · 滚轮缩放 · 点选查看")</script></html>';
      publish(out,{title:'知识探索-'+mode.value,ext:'html',content});
    }
    const full=button('展开',()=>{full.textContent=dlg.classList.toggle('map-wide')?'收起':'展开'});
    foot.append(button('保存视角',save),button('恢复',recall),full,button('导出 HTML',exportPage));
    for(const node of [mode,scope,group])node.onchange=()=>{routes=[];trail=[];render()};
    q.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>render(),170)};
    dlg.addEventListener('close',()=>clearTimeout(timer));
    render();
  }
  return {open};
})();
