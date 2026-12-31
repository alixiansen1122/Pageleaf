'use strict';
window.discovery=(()=>{
  const {el,button}=library,$=id=>document.getElementById(id),box=$('searchBox'),input=$('searchInput');
  const filters=el('div',null,'scope-line'),area=el('select'),vault=el('select'),preview=el('div',null,'hit-details');
  const stop=button('停止',()=>{cancel++;stop.hidden=true;$('searchHint').textContent='已停止附件搜索'});
  const sources={'':'标题与正文',title:'仅标题',body:'仅正文',property:'笔记属性',comment:'批注与摘录',near:'相近标题',words:'中文分词',attachments:'PDF 和 Office'};
  for(const [k,text] of Object.entries(sources))area.add(new Option(text,k));
  area.id='scopeField';area.setAttribute('aria-label','检索字段');vault.setAttribute('aria-label','检索最近的库');
  let rows=[],cancel=0,hover=0;
  const words=q=>q.replace(/"/g,'').split(/\s+/).filter(t=>!/^(and|or|not)$/i.test(t)).map(t=>t.replace(/^\w+:/,'')).filter(Boolean);
  const save=button('加入阅读清单',()=>{
    const v=reader.vault,s=v.shelf,all=rows.filter(f=>!f.root||f.root===v.root);
    if(!all.length)return;
    s.catalog??={};
    const label='检索 · '+input.value.replace(/[,，]/g,' ').slice(0,45);
    for(const f of all){
      const item=s.catalog[f.path]??={};
      item.list=[...new Set([...(item.list||'').split(/[,，]/).filter(Boolean),label])].join('，');
    }
    reader.save({shelf:s});$('searchHint').textContent='已将 '+all.length+' 篇加入藏书馆的阅读清单';
  });
  filters.append(area,vault,save,stop);stop.hidden=true;
  $('searchHint').before(filters);$('results').after(preview);
  function clear(){
    ++cancel;++hover;stop.hidden=true;save.disabled=true;preview.replaceChildren();rows=[];
  }
  function reset(){
    clear();area.value='';vault.replaceChildren(new Option('当前库',''));
    if(document.body.dataset.private!=='true')for(const f of reader.recent)if(f.root!==reader.vault.root){
      const o=new Option('缓存 · '+f.name,f.root);o.title=f.root;vault.add(o);
    }
    vault.hidden=vault.length<2;save.disabled=true;mode();
  }
  function mode(){
    const attach=area.value==='attachments';vault.disabled=attach;
    $('searchAll').disabled=attach||!!vault.value;
    if($('searchAll').disabled)$('searchAll').checked=false;
    vault.title='选择最近库将搜索上次索引快照，文件内容可能已变化';
  }
  area.onchange=vault.onchange=()=>{mode();input.dispatchEvent(new Event('input'));input.focus()};
  box.addEventListener('close',clear);
  function update(items){
    rows=items;save.disabled=!input.value.trim()||!items.some(f=>!f.root||f.root===reader.vault.root);
    if(!rows.length)preview.replaceChildren();
  }
  function highlight(node,text,q){
    const phrases=words(q).slice(0,16);
    const src=String(text),raw=src.toLowerCase();let pos=0;
    while(pos<src.length){
      const m=phrases.map((s,i)=>({s,i,start:raw.indexOf(s.toLowerCase(),pos)})).filter(r=>r.start>=0).sort((a,b)=>a.start-b.start||b.s.length-a.s.length)[0];
      if(!m){node.append(src.slice(pos));break}
      const mark=el('mark',src.slice(m.start,m.start+m.s.length));mark.dataset.tone=m.i%3;
      node.append(src.slice(pos,m.start),mark);pos=m.start+m.s.length;
    }
  }
  function detail(item){
    const seq=++hover;preview.replaceChildren();if(!item||!input.value.trim())return;
    preview.append(el('small',item.path));
    if(item.root||!item.path.endsWith('.md'))return;
    setTimeout(async()=>{
      if(seq!==hover||!box.open)return;
      try{
        const text=await api('compare',{path:item.path});if(seq!==hover||!box.open)return;
        const q=input.value,first=words(q)[0]||'',pos=Math.max(0,text.toLowerCase().indexOf(first.toLowerCase())-60);
        const p=el('p');highlight(p,text.slice(pos,pos+230),q);preview.append(p);
      }catch{}
    },150);
  }
  async function scan(q,token,show){
    const hit=[],v=reader.vault,docs=v.files.filter(f=>/\.(pdf|docx|pptx|xlsx|odt|epub)$/i.test(f.path));
    let skipped=0;stop.hidden=false;
    const running=()=>box.open&&v===reader.vault&&token===cancel;
    const match=(f,text,page)=>{
      const i=text.toLowerCase().indexOf(q.toLowerCase());if(i<0)return false;
      hit.push({...f,snippet:(page?'第 '+page+' 页 · ':'')+text.slice(Math.max(0,i-28),i+94),anchor:page?'page='+page:''});
      show(hit.slice(),q);return true;
    };
    for(const [index,f] of docs.entries()){
      if(!running()||hit.length>=80)break;
      $('searchHint').textContent='正在逐份查找 '+(index+1)+' / '+docs.length+'　'+f.title;
      try{
        const doc=await api('note',{path:f.path});if(!running())break;
        const node=el('template');node.innerHTML=doc.html;
        const body=node.content,raw=body.querySelector('template')?.content.textContent;
        if(!/\.pdf$/i.test(f.path)){
          const text=body.textContent+' '+(raw||'');match(f,text);continue;
        }
        const pdf=await import('./lib/pdf.min.mjs'),base=new URL('lib/',document.baseURI).href;
        pdf.GlobalWorkerOptions.workerSrc=base+'pdf.worker.min.mjs';
        if(!running())break;
        const job=pdf.getDocument({url:JSON.parse(raw).url,isEvalSupported:false,enableXfa:false,disableAutoFetch:true,disableStream:true,cMapUrl:base+'cmaps/',cMapPacked:true});
        try{
          const book=await job.promise;
          for(let n=1;n<=book.numPages&&running();n++){
            const page=await book.getPage(n);if(!running()){page.cleanup();break}
            const t=await page.getTextContent();page.cleanup();
            if(!running()||match(f,t.items.map(x=>x.str||'').join(''),n))break;
          }
        }finally{await job.destroy()}
      }catch{skipped++}
    }
    if(running()){stop.hidden=true;show(hit,q);$('searchHint').textContent+=' · 跳过 '+skipped+' 份，最多显示 80 份'}
  }
  async function search(q,show){
    const token=++cancel;stop.hidden=true;
    if(area.value==='attachments'){await scan(q,token,show);return null}
    const key=area.value;
    if(key==='words')q=Array.from(new Intl.Segmenter('zh',{granularity:'word'}).segment(q)).filter(s=>s.isWordLike).map(s=>'"'+s.segment+'"').join(' AND ');
    else if(key)q=key+':"'+q.replaceAll('"','')+'"';
    const root=vault.value;
    if(!root)return api('search',{query:q,across:$('searchAll').checked});
    return (await api('priorSearch',{root,query:q})).map(item=>({...item,root,prior:true}));
  }
  return {reset,update,detail,search,highlight,clear,plain:()=>!area.value&&!vault.value};
})();
