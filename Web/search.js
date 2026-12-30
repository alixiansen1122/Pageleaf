'use strict';
window.searchTools=(()=>{
  const $=id=>document.getElementById(id),list=$('queryList'),box=$('searchInput');
  const cache=new Map();
  function refresh(){
    list.replaceChildren(new Option('搜索历史与收藏',''));
    const data=reader.vault.shelf;
    for(const q of data.savedQueries||[])list.add(new Option('收藏 · '+q,q));
    for(const q of data.queries||[])if(!(data.savedQueries||[]).includes(q))list.add(new Option(q,q));
    list.disabled=list.length<2;
  }
  function remember(q,save=false){
    if(!q||!reader.vault)return;
    const key=save?'savedQueries':'queries',s=reader.vault.shelf;
    s[key]=[q,...(s[key]||[]).filter(k=>k!==q)].slice(0,save?30:15);
    reader.save({shelf:s});refresh();
  }
  $('searchHelp').onclick=()=>{$('searchSyntax').hidden=!$('searchSyntax').hidden};
  list.onchange=()=>{if(list.value){box.value=list.value;box.dispatchEvent(new Event('input'));box.focus()}};
  $('saveQuery').onclick=()=>{remember(box.value.trim(),true);list.value=box.value.trim()};
  $('clearQueries').onclick=()=>{
    const s=reader.vault.shelf;
    if(list.value){s.savedQueries=(s.savedQueries||[]).filter(q=>q!==list.value);s.queries=(s.queries||[]).filter(q=>q!==list.value)}
    else s.queries=[];
    reader.save({shelf:s});refresh();
  };
  window.addEventListener('readerClose',()=>{cache.clear();list.replaceChildren();box.value=''});
  async function expand(items,q,cancelled){
    const existing=new Set(items.map(i=>i.path)),key=q.toLowerCase();
    let counter=0;
    for(const file of reader.vault.files){
      if(cancelled()||items.length>=80)return;
      if(existing.has(file.path))continue;
      if(!cache.has(file.title)){
        const words=pinyinPro.pinyin(file.title,{toneType:'none',type:'array'});
        cache.set(file.title,[words.join('').toLowerCase(),words.map(w=>w[0]).join('').toLowerCase()]);
        if(++counter%250===0)await new Promise(resolve=>setTimeout(resolve,0));
      }
      if(cache.get(file.title).some(s=>s.includes(key)))items.push({...file,snippet:'拼音匹配　'+file.path});
    }
  }
  return {refresh,remember,expand};
})();
