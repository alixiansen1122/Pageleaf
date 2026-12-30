'use strict';
window.explore=(()=>{
  const {el,button,panel}=library,box=document.getElementById('preview');
  const trail=el('nav'),body=box.querySelector('.prose');
  box.append(trail);
  let stack=[],serial=0,timer;
  const reset=()=>{serial++;clearTimeout(timer);stack=[];trail.replaceChildren()};
  function dismiss(){box.hidden=true;reset();body.replaceChildren()}
  function preview(note){
    stack.push(note);if(stack.length>8)stack.shift();
    const back=button('上一级',()=>{stack.pop();show(stack.pop())});
    back.disabled=stack.length<2;
    trail.replaceChildren(back,button('打开原文',()=>{dismiss();reader.go(note.path)}));
    for(const f of (note.backlinks||[]).slice(0,2)){
      const b=button('↖ '+f.title,()=>peek(f.path));b.title='反向链接 · '+f.path;
      trail.append(b);
    }
  }
  function show(note){
    serial++;preview(note);box.querySelector('strong').textContent=note.title;
    const tmp=el('div');tmp.innerHTML=note.html;
    tmp.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
    body.replaceChildren(...Array.from(tmp.children).filter(n=>!n.matches('h1,.frontmatter')).slice(0,6));
    body.scrollTop=0;window.enhance(body);
    const rect=box.getBoundingClientRect();
    if(rect.bottom>innerHeight-8)box.style.top=Math.max(8,innerHeight-rect.height-8)+'px';
  }
  async function peek(path){
    if(!/\.md$/i.test(path)||stack.at(-1)?.path===path)return;
    const token=++serial;
    try{const note=await api('note',{path});if(token===serial&&!box.hidden)show(note)}
    catch(e){if(token===serial)reader.toast(e.message)}
  }
  body.addEventListener('pointerover',e=>{
    const a=e.target.closest('a[data-path]');if(!a||a.contains(e.relatedTarget))return;
    clearTimeout(timer);timer=setTimeout(()=>{if(a.matches(':hover'))peek(a.dataset.path)},420);
  });
  body.addEventListener('pointerout',e=>{if(e.target.closest('a'))clearTimeout(timer)});
  body.addEventListener('click',e=>{
    e.preventDefault();const a=e.target.closest('a[data-path]');if(!a)return;
    dismiss();reader.go(a.dataset.path,a.dataset.anchor);
  });
  box.addEventListener('pointerleave',()=>{if(!box.matches(':focus-within'))dismiss()});
  box.addEventListener('focusout',()=>setTimeout(()=>{if(!box.matches(':hover,:focus-within'))dismiss()},100));
  function decorate(root){
    const v=reader.vault,seen=new Set(v.history||[]);
    for(const a of root.querySelectorAll('a[data-path]')){
      const p=a.dataset.path;
      if(p!==reader.current?.path&&/\.md$/i.test(p)&&!seen.has(p)&&!v.study?.activity?.[p]){
        a.classList.add('unvisited');a.title=(a.title||p)+' · 未读';
      }
    }
  }
  // A bounded LCS preserves insertions and deletions. Long documents use line position.
  function diff(a,b){
    const n=a.length,m=b.length,rows=[];
    if(n>600||m>600){
      for(let i=0;i<Math.max(m,n);i++)rows.push([a[i],b[i]]);
      return rows;
    }
    const table=Array.from({length:n+1},()=>new Uint16Array(m+1));
    for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)
      table[i][j]=a[i]===b[j]?1+table[i+1][j+1]:Math.max(table[i+1][j],table[i][j+1]);
    let i=0,j=0;
    while(i<n||j<m){
      if(i<n&&j<m&&a[i]===b[j])rows.push([a[i++],b[j++]]);
      else if(j===m||i<n&&table[i+1][j]>=table[i][j+1])rows.push([a[i++],undefined]);
      else rows.push([undefined,b[j++]]);
    }
    // Show each replacement on one row instead of two disjoint runs of blank cells.
    const aligned=[];
    for(let k=0;k<rows.length;){
      const [x,y]=rows[k];
      if(x===y){aligned.push(rows[k++]);continue}
      const left=[],right=[];
      while(k<rows.length&&rows[k][0]!==rows[k][1]){
        const [l,r]=rows[k++];
        if(l!==undefined)left.push(l);
        if(r!==undefined)right.push(r);
      }
      for(let t=0;t<Math.max(left.length,right.length);t++)aligned.push([left[t],right[t]]);
    }
    return aligned;
  }
  async function open(){
    const v=reader.vault,origin=reader.current?.path;
    if(!origin||!v)return;
    const {dlg,aside,main,actions,out,foot}=panel('explore','知识漫游与对照',true);
    const byPath=new Map(v.files.filter(f=>/\.md$/i.test(f.path)).map(f=>[f.path,f.title]));
    const source=byPath.has(origin)?origin:byPath.keys().next().value;
    if(byPath.size<2){main.textContent='至少需要两篇 Markdown 笔记。';return}
    const seen=new Set([source,...(v.history||[]),...Object.keys(v.study?.activity||{})]);
    const search=el('input'),mode=el('select'),only=el('input'),label=el('label','只看差异 ');
    search.type='search';search.placeholder='搜索标题或路径';search.setAttribute('aria-label',search.placeholder);
    for(const name of ['相关笔记','未读笔记','阅读足迹','全部笔记'])mode.add(new Option(name,name));
    only.type='checkbox';label.append(only);actions(mode,search,label);
    const heading=el('div',null,'pair-head'),grid=el('div',null,'compare-lines');
    main.append(heading,grid);out.textContent='正在查找关联…';
    let seq=0,selected='',render=()=>{};
    only.onchange=()=>render();
    async function compare(path){
      const token=++seq;selected=path;
      for(const b of aside.children)b.setAttribute('aria-pressed',b.dataset.path===path);
      heading.replaceChildren(el('strong',byPath.get(source)),el('strong',byPath.get(path)));
      grid.replaceChildren();render=()=>{};
      try{
        const [a,b]=(await Promise.all([source,path].map(path=>api('compare',{path})))).map(t=>t.split(/\r?\n/));
        if(token!==seq||!dlg.isConnected)return;
        const rows=diff(a,b),changed=rows.filter(([l,r])=>l!==r);
        render=()=>{
          grid.replaceChildren();main.scrollTop=0;
          const view=only.checked?changed:rows;
          out.textContent=changed.length+' 行差异 · '+(Math.max(a.length,b.length)>600?'按行号比较':'按上下文对齐');
          function chunk(start){
            const part=document.createDocumentFragment();
            for(const [l,r] of view.slice(start,start+450)){
              const row=el('div',null,l===r?'':'changed');
              row.append(el('span',l),el('span',r));part.append(row);
            }
            if(view.length>start+450){
              const next=button('继续显示',()=>{next.remove();chunk(start+450)});part.append(next);
            }
            grid.append(part);
          }
          chunk(0);if(!view.length)grid.textContent='两篇原文相同。';
        };render();
      }catch(e){if(token===seq)out.textContent=e.message}
    }
    foot.append(button('打开右侧笔记',()=>{if(selected){workPages.close();reader.go(selected)}}));
    try{
      const rows=await api('graph');if(!dlg.isConnected)return;
      const data=new Map(rows.map(r=>[r.path,r])),from=data.get(source);
      const targets=new Set(from?.targets),tags=new Set(from?.tags);
      const score=[];
      for(const [path,title] of byPath){
        if(path===source)continue;
        const f=data.get(path),reasons=[];let weight=0;
        if(targets.has(path)){weight+=10;reasons.push('出链')}
        if(f?.targets.includes(source)){weight+=10;reasons.push('反向链接')}
        const count=f?.targets.filter(p=>targets.has(p)).length||0;
        if(count){weight+=Math.min(count,6);reasons.push(count+' 个共同引用')}
        const common=f?.tags.filter(t=>tags.has(t))||[];
        if(common.length){weight+=Math.min(6,common.length*2);reasons.push('#'+common[0])}
        score.push({path,title,reasons,weight});
      }
      score.sort((x,y)=>y.weight-x.weight||x.title.localeCompare(y.title));
      const index=new Map(score.map(i=>[i.path,i]));
      if(!score[0].weight)mode.selectedIndex=3;
      function list(){
        const query=search.value.trim().toLowerCase();
        const pool=mode.selectedIndex===2?(v.history||[]).map(p=>index.get(p)).filter(Boolean):score;
        aside.replaceChildren();let shown=0;
        for(const f of pool){
          if(mode.selectedIndex===1&&seen.has(f.path)||!query&&!mode.selectedIndex&&!f.weight)continue;
          if(!(f.title+' '+f.path).toLowerCase().includes(query))continue;
          const row=button(f.title,()=>compare(f.path));
          row.title=row.dataset.path=f.path;row.setAttribute('aria-pressed',selected===f.path);
          row.append(el('small',[seen.has(f.path)?'已读':'未读',...f.reasons].join(' · ')));
          aside.append(row);if(++shown===120)break;
        }
        if(!shown)aside.textContent='这里还没有符合条件的笔记。';
        else if(!aside.querySelector('[aria-pressed=true]'))compare(aside.firstChild.dataset.path);
      }
      search.oninput=mode.onchange=list;list();
    }catch(e){out.textContent=e.message}
  }
  return {preview,reset,open,decorate};
})();
