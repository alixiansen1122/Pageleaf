'use strict';
window.learn=(()=>{
  const {el,button,panel,publish}=library,$=id=>document.getElementById(id);
  const clock=$('studyClock');
  let remaining=0,end=0,id=0;
  function tick(){
    if(end)remaining=Math.max(0,Math.ceil((end-Date.now())/1000));
    clock.hidden=!remaining;
    clock.textContent=(end?'':'已暂停 ')+Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0');
    if(end&&!remaining){stop();reader.toast('本轮专注已结束，休息一下吧。')}
    if($('focusToggle'))$('focusToggle').textContent=end?'暂停':remaining?'继续':'开始专注';
  }
  function stop(){clearInterval(id);end=remaining=0;clock.hidden=true}
  window.addEventListener('readerClose',stop);
  window.addEventListener('readerVault',stop);
  clock.onclick=()=>open();
  function schedule(root,marks,v){
    const cards=marks.filter(m=>m.card).map(m=>m.card);
    const now=new Date(),due=cards.filter(c=>c.due<=now).length;
    const count=Object.values(v.study.days).filter(d=>d.ms>=(v.shelf.goal||30)*60000).length;
    root.append(el('h3','学习记录'),el('p',count+' 天达成目标 · '+marks.length+' 条摘录'));
    const days=Array.from({length:7},(_,i)=>{
      const date=new Date();date.setHours(0,0,0,0);date.setDate(now.getDate()+i);
      const until=new Date(date);until.setDate(date.getDate()+1);
      return {date,n:cards.filter(c=>(!i||c.due>=date)&&c.due<until).length};
    });
    const chart=el('div',null,'due-week'),max=Math.max(1,...days.map(d=>d.n));
    days.forEach(({date,n},i)=>{
      const row=el('div'),bar=el('b');bar.style.height=(2+38*n/max)+'px';
      row.append(el('small',n),bar,el('small',i?date.getDate():'今'));chart.append(row);
    });
    root.append(el('h3','未来七天到期'),chart,button('开始复习 · '+due+' 张到期',()=>study.open('review')),button('学习计划',()=>practice.open()));
    const reviews=cards.flatMap(c=>Array.isArray(c.reviews)?c.reviews:[]).filter(r=>r?.at>=now-30*86400000);
    if(reviews.length){
      const missed=reviews.filter(r=>r.rating==='again').length;
      root.append(el('p','近 30 天评分 '+reviews.length+' 次，其中 '+missed+' 次需重学。每张卡保留最近 100 次评分。'));
    }
    const timer=el('div',null,'focus-row'),minutes=el('input');
    minutes.type='number';minutes.min=1;minutes.max=180;minutes.value=25;minutes.setAttribute('aria-label','专注分钟数');
    const start=button('开始专注',()=>{
      clearInterval(id);
      if(end){tick();end=0}
      else{
        if(!remaining)remaining=Math.min(180,Math.max(1,Math.round(+minutes.value)||25))*60;
        end=Date.now()+remaining*1000;id=setInterval(tick,500);
      }
      tick();
    });
    start.id='focusToggle';timer.append(minutes,'分',start,button('重置',()=>{stop();tick()}));
    root.append(el('h3','专注计时'),timer);tick();
  }
  function poster(rows,v){
    const c=el('canvas');c.width=1080;
    const g=c.getContext('2d'),lines=[];let y=154;
    function line(value,size,tone,gap){
      g.font=size+'px "Microsoft YaHei"';
      let s='';
      function push(){
        y+=Math.ceil(size*1.65);
        if(y>7900)throw Error('摘录过长，请分批导出图片。');
        lines.push({s,y,font:g.font,tone});s='';
      }
      for(const ch of value){if(ch==='\n'){push();continue}if(g.measureText(s+ch).width>904)push();s+=ch}
      push();y+=gap;
    }
    for(const m of rows){
      line(m.quote,35,'#253730',12);
      if(m.comment)line(m.comment,28,'#297461',14);
      line('—  '+m.path+(m.group?'   /   '+m.group:''),23,'#6a776c',52);
    }
    c.height=y+64;g.fillStyle='#f7f4eb';g.fillRect(0,0,c.width,c.height);
    g.fillStyle='#247460';g.fillRect(88,74,36,5);g.font='26px "Microsoft YaHei"';
    g.fillText(v.name+'　/　摘录集',144,86,838);
    for(const l of lines){g.fillStyle=l.tone;g.font=l.font;g.fillText(l.s,88,l.y)}
    return c.toDataURL('image/png').split(',')[1];
  }
  function open(){
    const v=reader.vault;if(!v)return;
    const {main,aside,actions,out,foot}=panel('learning','摘录集',true);
    const marks=v.study.marks,chosen=new Set(),groups=el('select'),find=el('input'),list=el('div');
    const groupOf=m=>typeof m.group==='string'?m.group:'';
    const category=el('input'),row=el('div',null,'group-row');
    category.placeholder='分类，如 天文 / 恒星';category.maxLength=96;category.id='markGroup';
    find.type='search';find.placeholder='搜索原文、批注与路径';
    find.setAttribute('aria-label',find.placeholder);category.setAttribute('aria-label',category.placeholder);
    groups.setAttribute('aria-label','摘录分类');
    function options(){
      const before=groups.value,values=new Set();
      for(const m of marks){
        const parts=groupOf(m).split('/');
        for(let i=1;i<=parts.length;i++)if(parts[i-1])values.add(parts.slice(0,i).join('/'));
      }
      groups.replaceChildren(new Option('全部分类',''),new Option('待整理','/'));
      for(const g of [...values].sort())groups.add(new Option(g,g));
      if(values.has(before)||before==='/')groups.value=before;
    }
    function selected(){return marks.filter(m=>chosen.has(m.id))}
    function info(){out.textContent='已选 '+chosen.size+' 条，来自 '+new Set(selected().map(m=>m.path)).size+' 篇'}
    function draw(){
      const q=find.value.toLowerCase().trim(),g=groups.value;
      const filtered=marks.filter(m=>(!g||(g==='/'?!groupOf(m):groupOf(m)===g||groupOf(m).startsWith(g+'/')))&&
        [m.path,m.quote,m.comment,groupOf(m),m.tags].some(s=>typeof s==='string'&&s.toLowerCase().includes(q)));
      list.replaceChildren();
      if(!filtered.length)list.append(el('p',marks.length?'没有匹配的摘录。':'选中正文添加划线，便可在这里整理、制卡和导出。'));
      function append(offset){
        for(const m of filtered.slice(offset,offset+50)){
          const check=el('input'),label=el('label'),text=el('div');
          check.type='checkbox';check.checked=chosen.has(m.id);
          check.onchange=()=>{if(check.checked)chosen.add(m.id);else chosen.delete(m.id);info()};
          text.append(el('small',[groupOf(m)||'待整理',study.colors[m.color],m.path].join('　·　')),el('blockquote',m.quote));
          if(m.comment)text.append(el('p',m.comment));
          label.append(check,text);label.dataset.color=m.color;list.append(label);
        }
        if(offset+50<filtered.length){
          const b=button('更多摘录',()=>{b.remove();append(offset+50)});list.append(b);
        }
      }
      append(0);info();all.onclick=()=>{for(const m of filtered)chosen.add(m.id);draw()};
    }
    const all=button('选中筛选结果'),clear=button('清空选择',()=>{chosen.clear();draw()});
    actions(groups,find,all,clear);find.oninput=groups.onchange=draw;
    row.append(category,button('设置分类',()=>{
      if(!chosen.size){out.textContent='请先选择摘录。';return}
      const g=category.value.split('/').map(x=>x.trim()).filter(Boolean).join('/');
      study.categorize(chosen,g);groups.value='';options();draw();out.textContent=g?'已归入 '+g:'已移到待整理';
    }));
    list.className='quote-list';main.append(row,list);
    schedule(aside,marks,v);aside.append(button('摘录关联',()=>practice.connections()),el('h3','颜色含义'));
    for(const key of Object.keys(study.defaults)){
      const field=el('input'),box=el('label',null,'tone-row');
      field.value=study.colors[key];field.maxLength=14;field.setAttribute('aria-label',study.defaults[key]);box.dataset.color=key;
      field.onchange=()=>{
        field.value=study.colors[key]=field.value.trim()||study.defaults[key];
        v.shelf.tones={...study.colors};reader.save({shelf:v.shelf});draw();
      };
      box.append(el('i'),field);aside.append(box);
    }
    function exportAs(ext){
      const rows=selected();if(!rows.length){out.textContent='请先选择摘录。';return}
      const title=v.name+'-摘录集';let content;
      if(ext==='pdf')return practice.pdf(rows,title,out);
      if(ext==='png'){
        try{content=poster(rows,v)}catch(e){out.textContent=e.message;return}
      }else if(ext==='tsv'){
        const field=s=>String(s).replace(/[\t\n\r]+/g,' ').replace(/^[=+@-]/,"'$&");
        content='#separator:tab\n#html:false\n#tags column:3\n'+rows.map(m=>[
          m.card?.front||m.comment||m.path,m.card?.back||m.quote,groupOf(m).replaceAll('/','::').replace(/\s+/g,'_')||'Pageleaf'
        ].map(field).join('\t')).join('\n');
      }else content=rows.map(m=>'## '+m.path+'\n\n> '+m.quote.replace(/\n/g,'\n> ')+'\n\n'+(m.comment||'')+'\n\n'+groupOf(m)).join('\n\n---\n\n');
      publish(out,{ext,title,content});
    }
    for(const [ext,name] of [['md','Markdown'],['png','长图'],['pdf','PDF'],['tsv','Anki TSV']])foot.append(button(name,()=>exportAs(ext)));
    options();draw();
  }
  return {open};
})();
