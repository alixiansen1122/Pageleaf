'use strict';
(() => {
  const $=id=>document.getElementById(id);
  const collator=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'});
  const nameOf=path=>path.split('/').pop();
  const attr=(node,key,value)=>node.setAttribute(key,String(value));
  const on=(id,fn)=>$(id).addEventListener('click',fn);
  const make=(tag,cls='',text=null)=>{
    const out=document.createElement(tag);
    if(cls)out.className=cls;
    if(text!==null)out.textContent=text;
    return out;
  };
  function rng(seed){
    let x=seed>>>0;
    return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296};
  }
  function hash(text){
    let value=1291;
    for(const char of text)value=(Math.imul(value,31)+char.codePointAt(0))>>>0;
    return value;
  }
  const palettes=[
    ['#234b43','#c9d9b5','#f5eac8'],['#283f57','#8fb2bf','#f0d595'],
    ['#d69f6a','#693933','#372823'],['#763e39','#ce906e','#fae7c4'],
    ['#d4d5c1','#426959','#182e2c'],['#434059','#aba3c7','#eed9bd'],
    ['#768e95','#d3e1d5','#192b38'],['#d8bea0','#714532','#392825']
  ];
  // Small editions of line art. Title text and paths from the vault never enter SVG markup.
  function illustration(seed) {
    const noise=rng(seed),art=make('span','jacket-art');
    const parts=[];
    const shape=(d,alpha=1,filled=false)=>parts.push('<path d="'+d+'" opacity="'+alpha+'"'+(filled?' fill="currentColor" stroke="none"':'')+'/>');
    const ring=(x,y,r,alpha=1,filled=false)=>parts.push('<circle cx="'+x+'" cy="'+y+'" r="'+r+'" opacity="'+alpha+'"'+(filled?' fill="currentColor" stroke="none"':'')+'/>');
    switch(seed%6) {
      case 0: {
        const offset=Math.round(noise()*28);
        ring(132-offset,40,24,.82,true);
        for(let i=0;i<18;i++){
          const j=i*4;
          shape('M-2 '+(55+j)+' Q40 '+(26+j)+' 88 '+(59+j)+'T202 '+(50+j/2),.82);
        }
        break;
      }
      case 1: {
        for(let i=0;i<9;i++)ring(100,70,14+i*8,.8);
        shape('M0 110 200 12M40 0 155 130M114 0 89 128',.6);
        ring(79,44,7,1,true);ring(134,45,3,1,true);ring(152,93,10,1,true);
        break;
      }
      case 2:
        for(let i=0;i<14;i++){
          const t=i*7;
          shape('M'+t+' 150V'+(46+t/3)+'Q'+t+' '+(-12+t/3)+' '+(75+t)+' '+(-12+t/3)+'H206',.9);
        }
        ring(152,88,24,1,true);
        break;
      case 3:
        for(let i=0;i<26;i++){
          const y=14+i*4;
          shape('M-4 '+(y+14)+'C '+(56+i*2)+' '+(y-99)+' '+(136-i*2)+' '+(y+77)+' 206 '+(y-11),.82);
        }
        break;
      case 4:
        for(let i=0;i<11;i++){
          const j=i*8;
          shape('M'+(106-j)+' 122V'+(61-j/3)+'L'+(154-j/2)+' '+(6+j/2)+'L'+(206-j/2)+' '+(55+j)+'V126',.78);
        }
        break;
      default:
        for(let i=0;i<74;i++)ring(Math.round(noise()*200),Math.round(noise()*128),i%5?1:1.5,.72,true);
        shape('M39 55 86 15 129 35 166 27 121 87 39 55 129 35',.9);
        for(const [x,y] of [[39,55],[86,15],[129,35],[166,27],[121,87]]){
          ring(x,y,3.5,1,true);ring(x,y,7,.72);
        }
    }
    art.innerHTML='<svg viewBox="0 0 200 124" aria-hidden="true" preserveAspectRatio="xMidYMid slice" fill="none" stroke="currentColor" stroke-width="1.2">'+parts.join('')+'</svg>';
    return art;
  }

  window.createShelf=ui=>{
    const {icon,toast}=ui;
    let section='books',dir='',selected=null,visible=[],amount=0;
    let currentBooks=[],order='read',view='grid',index=new Map(),dirIndex=new Map();
    let historyRanks=new Map(),bookContext=null,activeList=[];
    const shelfBody=$('shelfBody'),books=$('books'),viewport=$('booksViewport');
    const displayExt=path=>path.includes('.')?path.split('.').pop().toUpperCase().slice(0,9):'';
    const isActive=()=>!$('home').hidden;
    const state=()=>ui.vault?.shelf||{};
    const remember=()=>{
      if(!ui.vault)return;
      ui.vault.shelf={...state(),view,order};
      ui.save({shelf:ui.vault.shelf});
    };
    // Recreate a single hierarchy per scan. Do not duplicate the content of the notes.
    function rebuild(){
      const vault=ui.vault;
      index=new Map();dirIndex=new Map();activeList=[];historyRanks=new Map();
      if(!vault){bookContext=null;return}
      const root={path:'',label:vault.name,folders:new Map(),direct:[],entries:[]};
      dirIndex.set('',root);
      for(const note of vault.files){
        index.set(note.path,note);
        const parts=note.path.split('/');parts.pop();
        let parent=root;parent.entries.push(note);
        for(const label of parts){
          const path=parent.path?parent.path+'/'+label:label;
          if(!parent.folders.has(path)){
            const child={path,label,entries:[],direct:[],folders:new Map()};
            parent.folders.set(path,child);dirIndex.set(path,child);
          }
          parent=parent.folders.get(path);parent.entries.push(note);
        }
        parent.direct.push(note);
      }
      for(const node of dirIndex.values())node.entries.sort((a,b)=>collator.compare(a.path,b.path));
      if(!dirIndex.has(dir))dir='';
      if(!dirIndex.has(bookContext))bookContext=null;
      syncChapter();
    }
    function reconcile(){
      const v=ui.vault;
      dir='';section='books';bookContext=null;selected=null;
      $('bookFilter').value='';
      const saved=state();
      order=['read','name','modified','progress','frequency','created','manual'].includes(saved.order)?saved.order:'read';
      view=['list','grid','masonry','wood'].includes(saved.view)?saved.view:'grid';
      $('bookOrder').value=order;
      if(v)v.covers={...(v.covers||{})};
      rebuild();libraries();refresh();
    }
    function libraries(){
      const list=$('recentList');list.replaceChildren();
      $('recentSection').hidden=!ui.recent.length;
      for(const item of ui.recent){
        const btn=make('button');
        btn.title=item.root;
        const same=item.root===ui.vault?.root;
        btn.append(icon(same?'folderOpen':'folder'),make('span','ellipsis',item.name));attr(btn,'aria-current',same);
        btn.onclick=()=>same?selectSection('books'):ui.openVault(item.root,true);
        list.append(btn);
      }
    }
    function pct(path) {
      const n=ui.vault.positions[path];
      return Number.isFinite(n)?Math.min(1,Math.max(0,n)):0;
    }
    function book(desc) {
      const folder=!!desc.entries,entries=folder?desc.entries:[desc];
      let latest=0,rank=Infinity,recent=null,total=0,visits=0,created=0;
      for(const note of entries) {
        const i=historyRanks.get(note.path);
        if(i!=null&&i<rank){rank=i;recent=note}
        latest=Math.max(latest,Number(note.modified)||0);total+=pct(note.path);
        created=Math.max(created,Number(note.created)||0);
        visits+=Number(ui.vault.study?.activity?.[note.path]?.visits)||0;
      }
      const percent=Math.round(100*total/entries.length);
      const info=ui.vault.shelf.catalog?.[desc.path];
      const stateLabel=info?.status|| (percent===100?'已读完':percent>0?percent+'%':recent?'已打开':'未读');
      return {path:desc.path,title:folder?desc.label:desc.title,entries,latest,rank,folder,visits,created,
        active:recent||entries[0],percent,stateLabel,kind:folder?entries.length+' 章':displayExt(desc.path)};
    }
    function cover(item) {
      const jacket=make('span','jacket'),seed=hash(item.path);
      const own=ui.vault.shelf.catalog?.[item.path];
      const [base,art,ink]=palettes[own?.palette>=0?own.palette:(seed>>4)&7];
      jacket.style.setProperty('--base',base);jacket.style.setProperty('--art',art);jacket.style.setProperty('--type',ink);
      jacket.style.setProperty('--aspect',String(.61+(seed%21)/100));
      const text=make('span','jacket-name',own?.caption||item.title);
      text.classList.toggle('long',item.title.length>9);
      jacket.append(text,illustration(seed+(own?.pattern||0)),make('span','jacket-detail',item.folder?'目 录  ·  '+item.entries.length:item.kind+'    /    PAGELEAF'));
      const {covers,autoCovers}=ui.vault;
      const url=covers?.[item.path]||autoCovers?.[item.path]||autoCovers?.[item.path+'/'];
      if(typeof url==='string'&&url) {
        const image=make('img','custom-cover');
        image.alt='';image.loading='lazy';image.decoding='async';
        image.addEventListener('error',()=>image.remove(),{once:true});
        image.src=/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(url)?url:'https://assets.pageleaf.invalid/'+url.split('/').map(encodeURIComponent).join('/');
        jacket.append(image);
      }
      attr(jacket,'aria-hidden',true);return jacket;
    }
    window.refreshShelf=()=>refresh(true);
    window.coverDesign=(item,caption,palette,pattern)=>{
      const seed=hash(item.path),[base,art,ink]=palettes[palette>=0?palette:(seed>>4)&7];
      const jacket=make('span','jacket');
      for(const [k,val] of Object.entries({base,art,type:ink,aspect:'.72'}))jacket.style.setProperty('--'+k,val);
      jacket.append(make('span','jacket-name',caption||item.title),illustration(seed+pattern),make('span','jacket-detail','PAGELEAF'));
      return jacket;
    };
    function chapterOpen(item,note) {
      $('bookDialog').close();
      bookContext=item.folder?item.path:null;
      ui.go(note.path);
    }
    function detail(item){
      selected=item;
      $('bookPreview').replaceChildren(cover(item));
      $('bookTitle').textContent=item.title;
      $('editEdition').onclick=()=>window.collection.edit(item,()=>{
        refresh(true);$('bookDialog').close();
      });
      $('bookMeta').textContent=item.kind+'  ·  '+item.stateLabel;
      $('resetCover').hidden=!Object.hasOwn(ui.vault.covers,item.path);
      $('readBook').textContent=Number.isFinite(item.rank)?'继续阅读':'开始阅读';
      $('readBook').onclick=()=>chapterOpen(item,item.active);
      $('browseBook').hidden=!item.folder||item.path===dir;
      $('browseBook').onclick=()=>{$('bookDialog').close();selectSection('books',item.path)};
      const list=$('chapterList');list.replaceChildren();
      $('chapterHeading').textContent=item.folder?'章节':'文件位置';
      if(!item.folder)list.append(make('p','file-label',item.path));
      else {
        let cursor=0;
        const more=make('button','text-btn','载入更多章节');
        const append=()=>{
          const end=Math.min(cursor+160,item.entries.length);more.remove();
          for(;cursor<end;cursor++){
            const n=item.entries[cursor],btn=make('button','chapter');
            btn.title=n.path;
            const num=make('span','chapter-no',String(cursor+1).padStart(2,'0'));
            const title=make('span','ellipsis',n.title);
            const progress=make('span','chapter-pct',pct(n.path)>0?Math.round(100*pct(n.path))+'%':'');
            btn.append(num,title,progress);
            btn.onclick=()=>chapterOpen(item,n);
            if(n.path===item.active.path&&Number.isFinite(item.rank))attr(btn,'aria-current',true);
            list.append(btn);
          }
          if(cursor<item.entries.length)list.append(more);
        };
        more.onclick=append;append();
      }
      ui.present('bookDialog');list.scrollTop=0;
    }
    async function editCover(reset) {
      const item=selected,v=ui.vault;
      if(!item||!v)return;
      const button=$(reset?'resetCover':'chooseCover');button.disabled=true;
      try{
        const data=reset?'':await window.api('cover');
        if(ui.vault!==v||!reset&&!data)return;
        const covers={...v.covers};
        if(reset)delete covers[item.path];
        else Object.defineProperty(covers,item.path,{value:data,enumerable:true,configurable:true,writable:true});
        await window.api('save',{coverPath:item.path,coverValue:data});
        if(ui.vault!==v)return;
        v.covers=covers;
        if(item===selected){
          $('bookPreview').replaceChildren(cover(item));$('resetCover').hidden=reset;
        }
        refresh(true);
      }catch(e){toast(e.message)}
      finally{button.disabled=false}
    }
    function row(item){
      const node=make('div','book-item'),button=make('button','read-cover');
      button.title=item.folder?'查看章节 · '+item.path:item.path;
      button.dataset.book=item.path;
      const info=make('span','jacket-caption'),title=make('strong','ellipsis',item.title);
      const label=make('span','book-details');
      label.append(make('span','kind',item.kind),make('span','edition',item.stateLabel));
      const track=make('span','book-progress');track.style.setProperty('--percent',item.percent+'%');
      info.append(title,label,track);
      const jacket=cover(item);
      if(view==='wood'){
        const name=make('span','spine-title',item.title);
        jacket.append(name);jacket.style.height=184+(item.title.length*17)%54+'px';
        attr(button,'aria-label',item.title);
      }
      button.append(jacket,info);
      button.onclick=()=>item.folder?detail(item):chapterOpen(item,item.active);
      button.addEventListener('contextmenu',e=>{e.preventDefault();detail(item)});
      const details=make('button','icon sm book-more');details.append(icon('more'));
      details.title='书册详情与封面';attr(details,'aria-label',item.title+' · 详情与封面');details.onclick=()=>detail(item);
      node.append(button,details);return node;
    }
    function append(limit=84){
      const frag=document.createDocumentFragment();
      const end=Math.min(visible.length,amount+limit);
      for(;amount<end;amount++)frag.append(row(visible[amount]));
      books.append(frag);$('moreBooks').hidden=amount>=visible.length;
    }
    function draw(keep=false) {
      const q=$('bookFilter').value.trim().toLocaleLowerCase();
      visible=q?currentBooks.filter(it=>(it.title+'\n'+it.path).toLocaleLowerCase().includes(q)):currentBooks;
      const top=viewport.scrollTop,cap=keep?Math.max(84,amount):84;
      books.replaceChildren();amount=0;
      books.dataset.view=view;
      $('viewChoices').querySelectorAll('button').forEach(b=>attr(b,'aria-pressed',b.dataset.view===view));
      $('shelfCount').textContent=visible.length.toLocaleString();
      const message=$('shelfMessage');message.hidden=visible.length>0;
      if(!message.hidden)message.textContent=q?'没有匹配的书名':section==='saved'?'阅读时按 Ctrl+D 收藏。':section==='recent'?'读过的内容会出现在这里。':'此目录没有可阅读的文件。';
      const resume=$('continueReading'),v=ui.vault,latest=index.get(v.lastPath);
      resume.hidden=v.shelf.hideContinue||!latest||!v.history.includes(v.lastPath)||section!=='books'||!!dir||!!q;
      if(!resume.hidden) {
        resume.replaceChildren(icon('book'),make('span','','继续阅读'),make('strong','ellipsis',latest.title),icon('forward'));
        resume.onclick=()=>ui.go(latest.path);
      }
      append(cap);viewport.scrollTop=keep?top:0;
    }
    function refresh(keep=false) {
      const v=ui.vault;
      $('collectionEntry').hidden=!v;
      $('welcome').hidden=!!v;shelfBody.hidden=!v;$('shelfSections').hidden=!v;$('shelfWork').hidden=!v||!!v.shelf.hideWork;
      $('sampleLink').classList.toggle('muted-sample',!!v?.shelf.hideDemo);
      $('shelfIndex').hidden=!v?.indexing;
      if(!v?.indexing)$('shelfIndex').textContent='正在索引…';
      $('shelfActions').hidden=!v;$('localTag').hidden=!!v;$('sampleLink').hidden=!v;
      $('shelfUp').hidden=!dir;
      if(!v){
        $('shelfHeading').textContent='我的书架';$('shelfCount').textContent='';
        books.replaceChildren();$('continueReading').replaceChildren();$('bookPreview').replaceChildren();
        $('chapterList').replaceChildren();$('bookTitle').textContent='';$('bookMeta').textContent='';
        currentBooks=visible=[];return;
      }
      $('shelfHeading').textContent=section==='books'?nameOf(dir)||v.name:section==='saved'?'我的收藏':'最近阅读';
      $('shelfHeading').title=dir||v.name;
      $('shelfSections').querySelectorAll('button').forEach(btn=>attr(btn,'aria-pressed',btn.dataset.section===section));
      const tree=dirIndex.get(dir)||dirIndex.get('');
      $('bookFromDir').hidden=section!=='books'||!tree.entries.length;
      $('bookFromDir').onclick=()=>detail(book(tree));
      historyRanks=new Map(v.history.map((path,i)=>[path,i]));
      const notes=section==='books'?[...tree.folders.values(),...tree.direct]:(section==='saved'?v.bookmarks:v.history).map(p=>index.get(p)).filter(Boolean);
      currentBooks=notes.map(book);
      currentBooks.sort((a,b)=>{
        const cmp=order==='manual'?(v.shelf.catalog?.[a.path]?.rank??99999)-(v.shelf.catalog?.[b.path]?.rank??99999):order==='read'?a.rank-b.rank:order==='progress'?b.percent-a.percent:order==='modified'?b.latest-a.latest:
          order==='created'?b.created-a.created:order==='frequency'?b.visits-a.visits:0;
        return cmp||Number(b.folder)-Number(a.folder)||collator.compare(a.title,b.title);
      });
      draw(keep);
    }
    function selectSection(key,folder=''){
      section=key;dir=folder;$('bookFilter').value='';refresh();
    }
    function show(){
      if(!ui.vault)return;
      libraries();refresh(true);
    }
    function syncChapter(){
      const path=ui.current?.path;
      if(!path||!index.has(path)){
        activeList=[];$('prevChapter').disabled=true;$('nextChapter').disabled=true;return;
      }
      if(bookContext&&!path.startsWith(bookContext+'/'))bookContext=null;
      const context=dirIndex.get(bookContext??path.split('/').slice(0,-1).join('/'));
      activeList=bookContext!==null?context.entries:context.direct;
      const idx=activeList.findIndex(n=>n.path===path);
      for(const [name,delta] of [['prevChapter',-1],['nextChapter',1]]) {
        const btn=$(name),adjacent=activeList[idx+delta];
        btn.disabled=!adjacent;
        btn.title=(delta>0?'下一章':'上一章')+(adjacent?' · '+adjacent.title:'');
        btn.onclick=()=>{if(adjacent)ui.go(adjacent.path)};
      }
    }
    on('shelfSections',e=>{const b=e.target.closest('button');if(b)selectSection(b.dataset.section)});
    on('shelfUp',()=>selectSection('books',dir.split('/').slice(0,-1).join('/')));
    on('viewChoices',e=>{
      const b=e.target.closest('button');if(!b)return;
      view=b.dataset.view;remember();draw();
    });
    $('bookOrder').add(new Option('自定顺序','manual'));
    $('bookOrder').onchange=e=>{order=e.target.value;remember();refresh()};
    $('bookFilter').oninput=()=>draw();
    on('moreBooks',()=>append());
    on('chooseCover',()=>editCover(false));on('resetCover',()=>editCover(true));
    on('sampleLink',()=>ui.openVault(':demo:'));
    on('sampleCover',()=>ui.openVault(':demo:'));
    const noise=rng(9821);
    for(let i=0;i<84;i++) {
      const dot=document.createElementNS('http://www.w3.org/2000/svg','circle');
      attr(dot,'cx',Math.round(40+noise()*260));attr(dot,'cy',Math.round(118+noise()*241));
      attr(dot,'r',i%6?.75:1.4);$('stars').append(dot);
    }
    return {directory:()=>dir,reconcile,show,rebuild,syncChapter,isActive,refresh,
      chapter(value){if(value!==undefined)bookContext=value;return bookContext}};
  };
})();

