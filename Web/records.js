'use strict';
window.records=()=>{
  const {el,panel,button,publish}=library;
  const {dlg,main,aside,out,foot,actions}=panel('records','阅读档案',true);
  window.dispatchEvent(new Event('flushPosition'));
  const v=reader.vault,study=v.study,days=study.days;
  const now=new Date(),day=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  const today=day(now);
  const labels=['今天','本周','本月','今年','全部'];
  let period=2;
  const periodButtons=labels.map((label,i)=>button(label,()=>{period=i;draw()}));
  const goal=el('input');goal.id='goalMinutes';goal.type='number';goal.min=1;goal.max=720;goal.value=v.shelf.goal||30;
  const goalRow=el('label','每天阅读　');goalRow.append(goal,'　分钟');
  aside.append(...periodButtons,el('hr'),goalRow);
  goal.onchange=()=>{
    goal.value=Math.min(720,Math.max(1,Math.round(+goal.value)||30));
    v.shelf.goal=+goal.value;reader.save({shelf:v.shelf});draw();
  };
  const time=ms=>Math.floor(ms/3600000)+' 小时 '+Math.floor(ms%3600000/60000)+' 分钟';
  function draw(){
    periodButtons.forEach((b,i)=>b.classList.toggle('selected',i===period));
    const monday=new Date(now);monday.setDate(now.getDate()-(now.getDay()+6)%7);
    const from=[today,day(monday),today.slice(0,7)+'-01',today.slice(0,4)+'-01-01',''][period];
    const rows=Object.entries(days).filter(([date])=>date>=from&&date<=today).sort(([a],[b])=>a.localeCompare(b));
    const sum=key=>rows.reduce((a,[,v])=>a+(v[key]||0),0);
    const streakDay=new Date();let streak=0;
    while(days[day(streakDay)]?.ms>0){streak++;streakDay.setDate(streakDay.getDate()-1)}
    main.replaceChildren();
    main.append(el('small',v.name+'　/　'+labels[period]),el('h1',time(sum('ms'))),
      el('p','阅读 '+rows.filter(([,d])=>d.ms>0).length+' 天　·　复习 '+sum('reviewed')+' 次　·　连续 '+streak+' 天'));
    const graph=el('div',null,'record-bars'),bucket=new Map();
    for(const [date,info] of rows){
      const k=date.slice(0,period===4?4:period===3?7:10);
      bucket.set(k,(bucket.get(k)||0)+info.ms);
    }
    const max=Math.max(1,...bucket.values());
    for(const [key,ms] of bucket){
      const line=el('div'),bar=el('b');bar.style.width=Math.max(.4,ms/max*100)+'%';
      line.append(el('span',key),bar,el('small',Math.round(ms/60000)+' 分'));graph.append(line);
    }
    const activity=Object.entries(study.activity).sort((a,b)=>b[1].ms-a[1].ms);
    const markCount=study.marks.filter(m=>day(new Date(m.created))>=from).length;
    main.append(el('h3',markCount+' 条划线　·　达到每日目标 '+rows.filter(([,d])=>d.ms>=goal.value*60000).length+' 天'),graph);
    const visit=new Map();
    for(const t of study.trail)if(day(new Date(t.start))>=from)visit.set(t.path,(visit.get(t.path)||0)+t.ms);
    main.append(el('h3','本期阅读排行 · 最近 1,200 次打开记录'));
    function link(p,txt){
      const b=button(txt,()=>{window.workPages.close();reader.go(p)},'atlas-item');b.title=p;main.append(b);
    }
    for(const [p,ms] of [...visit].sort((a,b)=>b[1]-a[1]).slice(0,10))link(p,p+'　·　'+Math.round(ms/60000)+' 分钟');
    const old=study.trail.filter(t=>day(new Date(t.start)).slice(-5)===today.slice(-5)&&day(new Date(t.start))<today);
    if(old.length){main.append(el('h3','历史上的今天'));for(const t of old.slice(0,5))link(t.path,t.path)}
    out.textContent='本库累计 '+activity.length+' 篇　·　'+study.marks.length+' 条划线';
  }
  function csv(){
    const cell=value=>'"'+String(value).replace(/^[=+\-@\t\r]/,"'$&").replaceAll('"','""')+'"';
    const rows=Object.entries(study.activity).map(([p,row])=>[p,row.visits,Math.round(row.ms/1000),Math.round(row.progress*100),day(new Date(row.last))].map(cell).join(','));
    publish(out,{title:'阅读明细',ext:'csv',content:['文件,次数,秒数,进度百分比,最后阅读',...rows].join('\r\n')});
  }
  function poster(){
    const c=el('canvas');c.width=1200;c.height=1500;
    const ctx=c.getContext('2d');ctx.fillStyle='#163e37';ctx.fillRect(0,0,1200,1500);
    const line=(text,y,size,color='#fff9ef')=>{ctx.font=size+'px "Microsoft YaHei"';ctx.fillStyle=color;ctx.fillText(text,105,y,990)};
    line('页 间     /     P A G E L E A F',150,30,'#dfc495');
    line(now.getFullYear()+'  阅读年记',370,90);
    const data=Object.entries(days).filter(([d])=>d.startsWith(String(now.getFullYear())));
    line(time(data.reduce((a,[,d])=>a+d.ms,0)),600,80);
    line('阅读 '+data.filter(([,d])=>d.ms>0).length+' 天',750,46);
    line('留下 '+study.marks.filter(m=>new Date(m.created).getFullYear()===now.getFullYear()).length+' 条摘录',830,46);
    for(let i=0;i<14;i++){
      ctx.strokeStyle='#c2bb935c';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(0,1100+i*14);
      ctx.bezierCurveTo(480,910+i*16,830,1450+i*5,1200,1060+i*14);ctx.stroke();
    }
    line(today,1390,30,'#dfc495');
    publish(out,{title:'阅读年记',ext:'png',content:c.toDataURL().split(',')[1]});
  }
  function backup(){
    const content=JSON.stringify({format:'pageleaf-archive-1',library:v.name,study,bookmarks:v.bookmarks,positions:v.positions,history:v.history},null,2);
    publish(out,{title:'阅读档案备份',ext:'json',content});
  }
  async function restore(){
    try{
      const data=await api('importJSON',{kind:'records'});
      if(!data)return;
      if(data.format!=='pageleaf-archive-1'||!Array.isArray(data.study?.marks)||!Array.isArray(data.bookmarks))throw Error('无法识别此备份。');
      const known=new Set(v.files.map(n=>n.path)),used=new Set(study.marks.map(m=>m.id));
      const added=data.study.marks.filter(m=>m&&known.has(m.path)&&typeof m.id==='string'&&typeof m.quote==='string'&&typeof m.prefix==='string'&&typeof m.suffix==='string'&&!used.has(m.id));
      const bookmarks=data.bookmarks.filter(p=>known.has(p)&&!v.bookmarks.includes(p));
      const positions=Object.fromEntries(Object.entries(data.positions||{}).filter(([k,n])=>(known.has(k)||known.has(k.replace(/^:format:/,'')))&&!(k in v.positions)&&Number.isFinite(n)));
      main.replaceChildren(el('h2','从备份合并到当前笔记库'),el('p','来源　'+String(data.library)),
        el('p','新增 '+added.length+' 条摘录、'+bookmarks.length+' 个收藏、'+Object.keys(positions).length+' 项进度。保留已有记录，阅读时长按较大值合并。仅恢复库内匹配的文件。'));
      const apply=button('确认合并',async()=>{
        apply.disabled=true;
        try{
          if(v!==reader.vault)return;
          await window.study.mergeArchive(data.study,added,known);
          await api('save',{restoreBookmarks:bookmarks,positions,restoreHistory:(data.history||[]).filter(p=>known.has(p))});
          Object.assign(v.positions,positions);draw();out.textContent='已合并，未改动原文。';
        }catch(e){out.textContent=e.message;apply.disabled=false}
      },'primary');
      main.append(apply,button('取消',draw));
    }catch(e){out.textContent=e.message}
  }
  actions(button('年度海报',poster),button('导出 CSV',csv));
  foot.append(button('从备份合并',restore),button('备份 JSON',backup,'primary'));
  draw();
};
