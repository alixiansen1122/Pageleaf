'use strict';
window.atlas=async()=>{
  const {panel,button,el}=window.library,v=reader.vault;
  if(!v||v.indexing)return reader.toast('请等待索引完成。');
  const {dlg,aside,main,out,actions}=panel('atlas','知识地图',true);
  const choose=el('select'),q=el('input');
  q.placeholder='筛选笔记与目录';q.type='search';
  for(const label of ['文件夹','标签','创建时间轴','最近修改','阅读轨迹','枢纽笔记','孤立笔记','同名笔记','失效内链'])choose.add(new Option(label,label));
  choose.setAttribute('aria-label','分组方式');q.setAttribute('aria-label',q.placeholder);actions(choose,q);out.textContent='正在读取关联…';
  let data;
  try{data=await api('graph')}catch(e){out.textContent=e.message;return}
  if(!dlg.isConnected||reader.vault!==v)return;
  const files=new Map(v.files.map(f=>[f.path,f]));
  const nodes=new Map(data.map(n=>[n.path,{...n,...files.get(n.path),refs:0}]));
  const names=new Map();
  for(const node of nodes.values()){
    const title=node.title.toLowerCase();
    names.set(title,(names.get(title)||0)+1);
    for(const to of node.targets)if(nodes.has(to))nodes.get(to).refs++;
  }
  function inspect(n){
    const row=button(n.title,()=>{window.workPages.close();reader.go(n.path)},'atlas-item');
    row.title=n.path;
    row.append(el('small',n.path+'　·　被引用 '+n.refs+'　·　出链 '+n.targets.length));
    return row;
  }
  function refresh(){
    const groups=new Map(),key=q.value.trim().toLowerCase();
    const add=(group,n)=>{if(!groups.has(group))groups.set(group,[]);groups.get(group).push(n)};
    const date=t=>new Date(t).toLocaleDateString('sv-SE');
    let rows=[...nodes.values()];
    if(choose.value==='阅读轨迹')rows=(v.study.trail||[]).map(t=>({...nodes.get(t.path),visited:t.start})).filter(n=>n.path);
    if(choose.value==='枢纽笔记')rows.sort((a,b)=>b.refs-a.refs);
    if(choose.value==='创建时间轴')rows.sort((a,b)=>b.created-a.created);
    if(choose.value==='最近修改')rows.sort((a,b)=>b.modified-a.modified);
    for(const n of rows){
      if(key&&!(n.path+n.tags.join(' ')).toLowerCase().includes(key))continue;
      switch(choose.value){
        case '文件夹':add(n.path.split('/').slice(0,-1).join('/')||'根目录',n);break;
        case '标签':for(const t of n.tags.length?n.tags:['无标签'])add('#'+t,n);break;
        case '创建时间轴':add(date(n.created),n);break;
        case '最近修改':add(date(n.modified),n);break;
        case '阅读轨迹':add(date(n.visited),n);break;
        case '枢纽笔记':if(n.refs)add('按引用量排列',n);break;
        case '孤立笔记':if(!n.refs&&!n.targets.length)add('未与其他笔记相连',n);break;
        case '同名笔记':if(names.get(n.title.toLowerCase())>1)add(n.title,n);break;
        case '失效内链':for(const target of n.missing||[])add(target,n);break;
      }
    }
    main.replaceChildren();aside.replaceChildren();
    function display(name,arr,b){
      aside.querySelectorAll('button').forEach(x=>x.classList.toggle('selected',x===b));
      main.replaceChildren(el('h2',name));main.scrollTop=0;
      let index=0;
      function more(){
        const end=Math.min(index+120,arr.length);
        while(index<end)main.append(inspect(arr[index++]));
        if(index<arr.length){const next=button('继续加载',()=>{next.remove();more()});main.append(next)}
      }
      more();out.textContent=arr.length+' 篇　·　共 '+groups.size+' 组';
    }
    if(!groups.size){main.append(el('p','暂无匹配内容'));out.textContent='0 篇';return}
    let i=0;
    const entries=[...groups];
    const append=()=>{
      const end=Math.min(i+200,entries.length);
      for(;i<end;i++){
        const [name,arr]=entries[i],b=button(name+'　'+arr.length,()=>display(name,arr,b));
        aside.append(b);if(!i)display(name,arr,b);
      }
      if(i<entries.length){const next=button('更多分组',()=>{next.remove();append()});aside.append(next)}
    };
    append();
  }
  choose.onchange=q.oninput=refresh;refresh();
};
