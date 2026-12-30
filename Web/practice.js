'use strict';
window.leafCommands.push(['practice','学习计划','review','FSRS 记忆曲线 牌组 每日复习']);
window.practice=(()=>{
  const {el,button,panel}=library,day=86400000;
  // FSRS 4.5 equations and the original 17-parameter defaults.
  // https://open-spaced-repetition.github.io/ts-fsrs/guide/model/fsrs-4dot5
  // https://github.com/open-spaced-repetition/fsrs4anki/wiki/The-Algorithm/bc401d9ed5093c66358738f4b8834f8d24ab211b
  const w=[0.4,0.6,2.4,5.8,4.93,0.94,0.86,0.01,1.49,0.14,0.94,2.18,0.05,0.34,1.26,0.29,2.61];
  const grades=['again','hard','good','easy'];
  const limit=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  const recall=(elapsed,S)=>(1+19*Math.max(0,elapsed)/(81*S))**-.5;
  function transition(prev,grade,t){
    const g=grades.indexOf(grade)+1;
    if(!prev)return {difficulty:limit(w[4]-(g-3)*w[5],1,10),stability:w[g-1],at:t};
    const {difficulty:d,stability:s,at}=prev,r=recall((t-at)/day,s);
    const difficulty=limit(w[7]*w[4]+(1-w[7])*(d-w[6]*(g-3)),1,10);
    const lapse=w[11]*d**(-w[12])*((s+1)**w[13]-1)*Math.exp(w[14]*(1-r));
    const gain=Math.exp(w[8])*(11-d)*s**(-w[9])*Math.expm1(w[10]*(1-r))*(g===2?w[15]:g===4?w[16]:1);
    const stability=limit(g===1?Math.min(lapse,s):s*(1+gain),.01,36500);
    return {difficulty,stability,at:t};
  }
  // Older cards retain their due time. Rebuild their memory on demand from recorded grades.
  function memory(card){
    const x=card.fsrs;
    if(x&&Number.isFinite(x.stability)&&x.stability>=.01&&x.stability<=36500&&
      Number.isFinite(x.difficulty)&&x.difficulty>=1&&x.difficulty<=10&&Number.isFinite(x.at))return x;
    let prior=null;
    if(Array.isArray(card.reviews))for(const r of card.reviews.slice(-100)){
      if(r&&Number.isSafeInteger(r.at)&&grades.includes(r.rating))prior=transition(prior,r.rating,r.at);
    }
    if(!prior&&Number.isFinite(card.last)&&Number.isFinite(card.due)&&card.attempts>0)
      return {difficulty:w[4],stability:limit((card.due-card.last)/day,.01,36500),at:card.last};
    return prior;
  }
  const retention=v=>limit(+v.shelf.retention||90,75,97);
  const goal=v=>limit(+v.shelf.reviewGoal||12,1,1000);
  function schedule(card,rating,now,v){
    const fsrs=transition(memory(card),rating,now);
    const days=limit(Math.round(81*fsrs.stability/19*((retention(v)/100)**-2-1)),1,36500);
    const due=new Date(now);due.setDate(due.getDate()+days);
    return rating==='again'?{fsrs,due:now+600000,label:'10 分钟'}:{fsrs,due:+due,label:days+' 天'};
  }
  function tags(m){return typeof m.tags==='string'?m.tags.split(/[\s,，#]+/).filter(Boolean):[]}
  function labels(m){
    const names=tags(m).map(t=>'标签 · '+t);
    if(typeof m.group==='string'&&m.group)names.push('分类 · '+m.group);
    const path=m.path.split('/');path.pop();
    let dir='';
    for(const name of path){dir+=(dir?'/':'')+name;names.push('文件夹 · '+dir)}
    if(!dir)names.push('文件夹 · 根目录');
    return names;
  }
  let deck='';
  window.addEventListener('readerClose',()=>{deck=''});
  function filter(cards,change){
    const select=el('select',null,'st-select practice-deck');
    select.id='practiceDeck';select.setAttribute('aria-label','按分类、文件夹或标签筛选卡片');
    const all=new Map();
    for(const m of cards)for(const name of new Set(labels(m)))all.set(name,(all.get(name)||0)+1);
    select.add(new Option('全部牌组 · '+cards.length,''));
    for(const key of [...all.keys()].sort())select.add(new Option(key+' · '+all.get(key),key));
    if(!all.has(deck))deck='';
    select.value=deck;
    select.onchange=()=>{deck=select.value;change()};
    return {select,cards:deck?cards.filter(m=>labels(m).includes(deck)):cards};
  }
  const local=s=>{
    try{
      const u=new URL(s);return u.origin==='https://assets.pageleaf.invalid'&&!u.username&&!u.password&&!u.hash&&!u.search;
    }catch{return false}
  };
  function maskImage(mask,flipped=false){
    if(!mask||!local(mask.src))return;
    const figure=el('div',null,'practice-image'),img=el('img'),maskBox=el('span');
    img.src=mask.src;img.alt='本库插图';img.draggable=false;
    img.onerror=()=>figure.replaceChildren(el('small','本地插图不可用，请检查原文。'));
    function set(a){
      const [x,y,w,h]=a||[];
      if(![x,y,w,h].every(Number.isFinite))return;
      Object.assign(maskBox.style,{left:x*100+'%',top:y*100+'%',width:w*100+'%',height:h*100+'%'});
    }
    set(mask.rect);figure.append(img,maskBox);figure.classList.toggle('practice-reveal',flipped);
    figure.setMask=set;return figure;
  }
  function editor(card,panel,front,back,mark){
    const menu=el('div',null,'practice-editor');
    const mode=el('select',null,'st-select');
    for(const [k,label] of Object.entries({basic:'问答',reverse:'双向轮换',cloze:'文字挖空',image:'图片遮挡'}))mode.add(new Option(label,k));
    mode.value=card.kind||'basic';mode.setAttribute('aria-label','卡片类型');mode.id='practiceType';
    const hints=el('small'),sample=el('div');
    menu.append(mode,hints);
    const groups=el('input',null,'st-field'),fields=el('input',null,'st-field');
    groups.placeholder='牌组分类，如 天文/星座';groups.maxLength=96;groups.value=mark.group||'';
    fields.placeholder='标签，以空格分隔';fields.maxLength=200;fields.value=tags(mark).join(' ');
    for(const f of [groups,fields])f.setAttribute('aria-label',f.placeholder);
    panel.prepend(menu,sample);panel.append(groups,fields);
    const images=new Map();
    if(card.mask&&local(card.mask.src))images.set(card.mask.src,'已有插图');
    if(reader.current?.path===mark.path)for(const i of document.querySelectorAll('#content img')){
      if(local(i.src)&&!images.has(i.src))images.set(i.src,i.alt||'插图 '+(images.size+1));
    }
    let mask=card.mask&&local(card.mask.src)?structuredClone(card.mask):null;
    function imageEditor(){
      if(!images.size){sample.append(el('p','请先打开含有本地插图的原文，再编辑卡片。'));return}
      const choose=el('select',null,'st-select practice-deck'),holder=el('div');
      choose.setAttribute('aria-label','本地插图');
      for(const [src,name] of images)choose.add(new Option(name.slice(0,58),src));
      choose.onchange=()=>{
        if(mask?.src!==choose.value)mask={src:choose.value,rect:[.3,.3,.4,.4]};
        const fig=maskImage(mask);holder.replaceChildren(fig);
        let origin;
        function coords(e){
          const r=fig.getBoundingClientRect();
          return [limit((e.clientX-r.left)/r.width,0,1),limit((e.clientY-r.top)/r.height,0,1)];
        }
        fig.onpointerdown=e=>{
          e.preventDefault();origin=coords(e);fig.setPointerCapture(e.pointerId);
        };
        fig.onpointermove=e=>{
          if(!origin||!fig.hasPointerCapture(e.pointerId))return;
          const [x,y]=coords(e),[a,b]=origin,w=Math.abs(x-a),h=Math.abs(y-b);
          if(w<.015||h<.015)return;
          mask.rect=[Math.min(x,a),Math.min(y,b),w,h];fig.setMask(mask.rect);
        };
        fig.onlostpointercapture=()=>{origin=null};
      };
      sample.append(choose,holder);choose.onchange();
    }
    function sync(){
      sample.replaceChildren();
      hints.textContent=({basic:'正面提问，背面作答。',reverse:'记住后下次交换正反面。',cloze:'先选中背面的一段文字，再点挖空。',image:'在下图拖动框选需要遮住的区域。'})[mode.value];
      if(mode.value==='image')imageEditor();
      if(mode.value==='cloze'){
        const make=button('挖空选中部分',()=>{
          const a=back.selectionStart,b=back.selectionEnd;
          if(a===b){hints.textContent='请先在背面选中答案片段。';back.focus();return}
          front.value=back.value.slice(0,a)+' ______ '+back.value.slice(b);
          hints.textContent='已生成正面，背面保留完整答案。';
        },'st-btn');
        const auto=button('用选区前后文',()=>{
          front.value='…'+mark.prefix.slice(-52)+' ______ '+mark.suffix.slice(0,52)+'…';
          back.value=mark.quote;
        },'st-btn');
        sample.append(make,auto);
      }
    }
    sync();mode.onchange=sync;
    return {
      valid:()=>mode.value!=='image'||!!mask?.rect,
      apply(m){
        Object.assign(m.card,{kind:mode.value||'basic',mask:mode.value==='image'?mask:undefined});
        m.group=groups.value.trim();m.tags=fields.value.trim();
      }
    };
  }
  function face(card,revealed){
    const swapped=card.kind==='reverse'&&card.reversed;
    const question=swapped?card.back:card.front,answer=swapped?card.front:card.back;
    const text=el('div',question,'st-front');
    if(card.kind==='image'){
      const img=maskImage(card.mask,revealed);
      if(img)text.append(img);
    }
    return {text,answer};
  }

  function open(){
    const v=reader.vault;if(!v)return;
    const {main,aside,out,foot,actions}=panel('practicePlan','学习计划',true);
    const cards=v.study.marks.filter(m=>m.card),now=Date.now();
    const localDay=new Date(now);
    const key=[localDay.getFullYear(),String(localDay.getMonth()+1).padStart(2,'0'),String(localDay.getDate()).padStart(2,'0')].join('-');
    function field(label,val,min,max){
      const f=el('input');f.type='number';f.value=val;f.min=min;f.max=max;
      const box=el('label',label);box.append(f);aside.append(box);return f;
    }
    const target=field('每日复习次数',goal(v),1,1000),desired=field('目标记忆率（%）',retention(v),75,97);
    const save=button('保存计划',async()=>{
      v.shelf.reviewGoal=limit(Math.round(+target.value)||12,1,1000);
      v.shelf.retention=limit(Math.round(+desired.value)||90,75,97);
      target.value=goal(v);desired.value=retention(v);
      try{await api('save',{shelf:v.shelf});out.textContent='已保存，新的间隔在下次评分后生效。';draw()}catch(e){out.textContent=e.message}
    },'primary');
    aside.append(save,el('p','FSRS 4.5 按每张卡片的评分与间隔安排下次复习。较高的目标记忆率通常会增加复习频次。'));
    const selected=filter(cards,open);actions(selected.select,button('开始复习',()=>study.open('review')));
    const count=v.study.days[key]?.reviewed||0;
    function draw(){
      const memoryCards=selected.cards.map(m=>memory(m.card)).filter(Boolean);
      const data=memoryCards.length?memoryCards:[{at:now,stability:w[2]}];
      const due=selected.cards.filter(m=>m.card.due<=now).length;
      main.replaceChildren(el('small','本库今日进度'),el('h2',count+' / '+goal(v)+' 次'));
      const meter=el('progress');meter.max=goal(v);meter.value=count;
      meter.setAttribute('aria-label','今日复习进度');
      main.append(meter,el('p','当前牌组待复习 '+due+' 张，已有 '+memoryCards.length+' 张记录评分。'));
      main.append(el('h3',memoryCards.length?'预计记忆率 · 未来 30 天':'示例曲线 · 首次评分为「记得」'));
      const canvas=el('canvas');canvas.width=1200;canvas.height=390;
      const g=canvas.getContext('2d'),theme=getComputedStyle(document.documentElement);
      const color=k=>theme.getPropertyValue('--'+k).trim(),x=d=>94+d*35.4,y=p=>330-p*284;
      const mean=d=>data.reduce((sum,z)=>sum+recall((now-z.at)/day+d,z.stability),0)/data.length;
      g.font='22px "Microsoft YaHei"';g.lineWidth=2;g.strokeStyle=color('line');g.fillStyle=color('quiet');
      for(const n of [0,25,50,75,100]){
        const at=y(n/100);g.fillText(n+'%',8,at+6);g.beginPath();g.moveTo(x(0),at);g.lineTo(x(30),at);g.stroke();
      }
      for(const n of [0,7,14,21,30])g.fillText(n?n+' 天':'今天',x(n)-24,377);
      g.setLineDash([8,7]);g.strokeStyle=color('quiet');g.beginPath();g.moveTo(x(0),y(retention(v)/100));g.lineTo(x(30),y(retention(v)/100));g.stroke();
      g.setLineDash([]);g.strokeStyle=color('accent');g.lineWidth=5;g.beginPath();
      for(let i=0;i<=30;i++)g.lineTo(x(i),y(mean(i)));g.stroke();
      const summary='今天 '+Math.round(mean(0)*100)+'%　7 天后 '+Math.round(mean(7)*100)+'%　30 天后 '+Math.round(mean(30)*100)+'%';
      canvas.setAttribute('role','img');canvas.setAttribute('aria-label',summary);
      main.append(canvas,el('p',summary),el('small','虚线为目标记忆率。曲线为没有再次复习时的模型估计，实际记忆情况因人而异。'));
      const saved=v.study.marks.filter(m=>m.style==='bookmark');
      if(saved.length){
        main.append(el('h3','段落书签 · '+saved.length));
        for(const m of saved.slice(0,40))main.append(button(m.path+'　'+m.quote.slice(0,32),()=>{workPages.close();study.jump(m.path,m)},'atlas-item'));
      }
    }
    foot.append(button('查看摘录',()=>learn.open()));draw();
  }
  function connections(){
    const marks=reader.vault.study.marks;
    const {main,aside,actions,foot,out}=panel('quoteNetwork','摘录关联',true);
    actions(button('返回摘录集',()=>learn.open()));
    if(!marks.length){main.textContent='先划线或保存段落书签，再探索摘录之间的关系。';return}
    const find=el('input');find.type='search';find.placeholder='搜索摘录或路径';find.setAttribute('aria-label',find.placeholder);
    const list=el('div');
    aside.append(find,list);
    let active=marks[0];
    function paths(){
      const q=find.value.trim().toLowerCase();list.replaceChildren();
      const matches=marks.filter(m=>[m.path,m.quote,m.group,m.comment,m.tags].some(s=>typeof s==='string'&&s.toLowerCase().includes(q)));
      function page(i){
        for(const m of matches.slice(i,i+40)){
          const b=button(m.quote.slice(0,26),()=>{active=m;draw()});b.title=m.path;list.append(b);
        }
        if(matches.length>i+40){
          const more=button('更多摘录',()=>{more.remove();page(i+40)});list.append(more);
        }
      }
      page(0);
    }
    function draw(){
      const m=active,localTags=new Set(tags(m)),neighbors=[];
      for(const other of marks){
        if(m===other)continue;
        const reasons=[];
        if(m.path===other.path)reasons.push('同篇');
        if(m.group&&m.group===other.group)reasons.push('同分类');
        for(const t of new Set(tags(other)))if(localTags.has(t))reasons.push('#'+t);
        if(reasons.length)neighbors.push({other,reasons});
      }
      neighbors.sort((a,b)=>b.reasons.length-a.reasons.length);
      main.replaceChildren(el('small',m.path),el('blockquote',m.quote));
      if(m.comment)main.append(el('p',m.comment));
      main.append(el('h3','相连摘录 · '+neighbors.length));
      if(!neighbors.length)main.append(el('p','在其他摘录中使用相同的分类或复习标签，即可建立跨篇关联。'));
      const branch=el('div',null,'quote-branch');main.append(branch);
      function page(i){
        for(const {other,reasons} of neighbors.slice(i,i+30)){
          const b=button(other.quote.slice(0,138),()=>{active=other;draw();main.scrollTop=0});
          b.prepend(el('small',reasons.join(' · ')+'　/　'+other.path));branch.append(b);
        }
        if(neighbors.length>i+30){
          const more=button('继续显示',()=>{more.remove();page(i+30)});branch.append(more);
        }
      }
      page(0);out.textContent='按来源、分类和复习标签关联。选择一条摘录继续浏览。';
    }
    find.oninput=paths;paths();draw();
    foot.append(button('定位原文',()=>{workPages.close();study.jump(active.path,active)},'primary'));
  }
  async function pdf(rows,title,out){
    const book=el('article',null,'excerpt-print');
    book.append(el('small','页间　/　阅读摘录'),el('h1',title),el('p',new Set(rows.map(m=>m.path)).size+' 篇　·　'+rows.length+' 条摘录　·　'+new Date().toLocaleDateString()));
    let last;
    for(const m of rows){
      if(last!==m.path){last=m.path;book.append(el('h2',m.path))}
      const part=el('section');part.append(el('blockquote',m.quote));
      if(m.comment)part.append(el('p',m.comment));
      part.append(el('small',[m.group,...tags(m).map(t=>'#'+t),m.page?'第 '+m.page+' 页':'',new Date(m.created).toLocaleDateString()].filter(Boolean).join('　·　')));
      book.append(part);
    }
    document.body.append(book);document.body.classList.add('printing-excerpts');
    try{await library.publish(out,{title,ext:'pdf'})}
    finally{book.remove();document.body.classList.remove('printing-excerpts')}
  }
  return {open,schedule,goal,filter,editor,face,pdf,connections};
})();
