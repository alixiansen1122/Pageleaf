'use strict';
window.printStyle=(()=>{
  const {el,button,panel}=library,$=id=>document.getElementById(id);
  const defaults={indent:false,cap:false,rules:false,fiber:false,spine:false,head:false,autoSpace:true,vertical:false,
    spacing:0,left:0,right:0,gutter:0,latin:'',number:'',code:''};
  const basic=['theme','font','customFont','size','line','margin','width','paragraph','layout'];
  const themes=[
    ['书斋','warm','serif',19,2,'scroll',{indent:true,rules:true,spacing:.035}],
    ['期刊','light','serif',17,1.8,'double',{cap:true,head:true,rules:true,gutter:60,spine:true}],
    ['学术','academic','sans',16,1.65,'scroll',{latin:'Cambria',number:'Cambria',code:'Consolas',rules:true}],
    ['墨夜','midnight','sans',18,1.95,'scroll',{indent:true,spacing:.02}],
    ['宣纸','warm','kai',21,2.15,'scroll',{fiber:true,rules:true,indent:true,spacing:.07}],
    ['极简','light','sans',18,1.9,'scroll',{}]
  ];
  function clean(data={}){
    const v={...defaults};
    for(const [k,t] of Object.entries(defaults)){
      const x=data?.[k];if(typeof x!==typeof t)continue;
      v[k]=typeof x==='number'?Math.min(k==='spacing'?.25:128,Math.max(k==='spacing'?-.03:0,x)):typeof x==='string'?x.slice(0,96):x;
    }
    return v;
  }
  const dynamic=el('style');document.head.append(dynamic);
  const header=el('span',null,'paper-heading');$('paper').prepend(header);
  const families=new Map();
  function apply(data){
    const d=clean(data),paper=$('paper');
    for(const k of Object.keys(defaults))if(typeof defaults[k]==='boolean')paper.classList.toggle('ty-'+k,d[k]);
    paper.style.setProperty('--tracking',d.spacing+'em');
    const fonts=[],faces=[];
    for(const [k,range] of [['number','U+0030-0039'],['latin','U+0041-005A,U+0061-007A,U+00C0-024F']]){
      if(!d[k])continue;
      const family='Pageleaf'+k;
      faces.push('@font-face{font-family:'+family+';src:local('+JSON.stringify(d[k])+');unicode-range:'+range+'}');
      fonts.push(family);
    }
    dynamic.textContent=faces.join('\n');
    paper.style.setProperty('--print-font',[...fonts,'var(--font)'].join(','));
    paper.style.setProperty('--print-code',d.code?JSON.stringify(d.code)+',var(--mono)':'var(--mono)');
  }
  function capture(){
    return {...Object.fromEntries(basic.map(k=>[k,reader.prefs[k]])),print:clean(reader.prefs.print)};
  }
  function open(){
    if(!reader.current)return;
    reader.hideStyle();reader.fonts();
    const {dlg,aside,main,foot,out,actions}=panel('typeBook','中文排版');
    let draft=capture();
    const name=el('input');name.placeholder='给这套排版命名';name.maxLength=30;
    const sample=el('article',null,'type-sample');
    const row=(label,...fields)=>{const r=el('label',null,'type-row');r.append(el('span',label),...fields);return r};
    function preview(){
      const d=draft.print;
      sample.replaceChildren(el('h3','山间的晨雾'),el('p','林间有一条旧路。早上 6 点，沿着溪水向北走，穿过薄雾就能望见山顶的观测站。'),el('small','Field notes　/　2026'));
      sample.style.setProperty('font',draft.size+'px/'+draft.line+' '+(draft.font==='custom'?JSON.stringify(draft.customFont):'var(--'+(draft.font==='sans'?'ui':draft.font)+')'));
      sample.style.letterSpacing=d.spacing+'em';
      sample.querySelector('p').style.textIndent=d.indent&&!d.cap?'2em':'0';
      sample.classList.toggle('cap',d.cap);sample.classList.toggle('fiber',d.fiber);
      sample.dataset.tone=draft.theme;
    }
    function build(){
      aside.replaceChildren(el('h3','内置方案'));
      for(const [title,theme,font,size,line,layout,print] of themes)aside.append(button(title,()=>{
        draft={...draft,theme,font,size,line,layout,paragraph:1,width:theme==='academic'?860:720,print:clean(print)};
        name.value=title;build();
      }));
      aside.append(el('h3','我的方案'));
      for(const [key,saved] of Object.entries(reader.prefs.editions)){
        const item=el('div',null,'leaf-row');
        item.append(button(key,()=>{draft=structuredClone(saved);name.value=key;build()}),button('删除',()=>{
          delete reader.prefs.editions[key];reader.save({settings:reader.prefs});build();
        }));aside.append(item);
      }
      const d=draft.print,fields=el('div',null,'type-grid');
      main.replaceChildren(sample,fields);
      for(const [key,label] of Object.entries({indent:'段首空两字',cap:'首字下沉',rules:'章节装饰线',autoSpace:'中西文间距',fiber:'纸张纹理',spine:'双页书脊',head:'页眉与页码',vertical:'竖排正文（滚动）'})){
        const i=el('input');i.type='checkbox';i.checked=d[key];i.onchange=()=>{d[key]=i.checked;if(key==='vertical'&&i.checked)draft.layout='scroll';preview()};
        fields.append(row(label,i));
      }
      for(const [key,label] of [['spacing','字距 em'],['left','双页左边距'],['right','双页右边距'],['gutter','中缝宽度']]){
        const i=el('input'),n=el('output');i.type='range';i.min=key==='spacing'?-.03:0;i.max=key==='spacing'?.25:128;i.step=key==='spacing'?.01:4;i.value=d[key];
        i.oninput=()=>{d[key]=+i.value;n.textContent=+i.value||'默认';preview()};i.oninput();fields.append(row(label,i,n));
      }
      for(const [key,label] of [['customFont','中文'],['latin','西文'],['number','数字'],['code','代码']]){
        const i=el('input');i.setAttribute('list','availableFonts');i.placeholder='跟随原字体';i.maxLength=96;
        i.value=key==='customFont'?draft.font==='custom'?draft.customFont:'':d[key];
        i.oninput=()=>{if(key==='customFont'){draft.font=i.value?'custom':'sans';draft.customFont=i.value}else d[key]=i.value;preview()};
        fields.append(row(label,i));
      }
      const file=el('input');file.type='file';file.accept='.ttf,.otf,.woff,.woff2';
      file.onchange=async()=>{
        const source=file.files[0];if(!source)return;
        try{
          if(source.size>32*1024*1024)throw Error('字体上限为 32 MiB。');
          const label='本次阅读 · '+source.name.slice(0,54);
          const face=await new FontFace(label,await source.arrayBuffer()).load();
          if(families.has(label))document.fonts.delete(families.get(label));
          document.fonts.add(face);families.set(label,face);draft.font='custom';draft.customFont=label;
          build();out.textContent='仅本窗口加载。长期使用请安装到系统。';
        }catch{out.textContent='无法加载该字体，请检查格式及大小。'}
      };
      main.append(row('临时加载中文字体',file),el('small','竖排适用于滚动模式的 Markdown。双页边距和中缝为 0 时跟随默认设置。'));
      preview();
    }
    actions(name,button('保存方案',()=>{
      if(!name.value.trim()){name.focus();out.textContent='请输入方案名';return}
      reader.prefs.editions={...reader.prefs.editions,[name.value.trim()]:structuredClone(draft)};
      reader.save({settings:reader.prefs});build();out.textContent='已保存到本机';
    }));
    foot.append(button('应用排版',()=>{reader.updateStyle(draft);dlg.close()},'primary'));
    build();dlg.showModal();
  }
  $('typeStudio').onclick=open;
  window.addEventListener('readerNote',()=>header.textContent=reader.current?.title||'');
  return {open,apply,clean};
})();
