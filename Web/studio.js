'use strict';
// Data-only extension packages. No imported code, URLs, selectors, markup or file paths.
window.createStudio=ui=>{
  const {panel,el,button,publish}=library,$=id=>document.getElementById(id);
  const presets={
    classic:['原生现代','清晰边界与系统配色',null],
    pro:['专业','紧凑导航与小字号信息栏',null],
    zen:['静读','收起两侧工具，聚焦正文',null],
    library:['藏书','暖纸与宋体书页',null],
    antique:['古典书房','宣纸、楷体和竖排',null]
  };
  const fields={accent:'链接色',paper:'纸色',body:'正文',rail:'侧栏',ink:'标题'};
  const base=()=>Object.fromEntries(Object.keys(fields).map(k=>[k,getComputedStyle(document.documentElement).getPropertyValue('--'+k).trim()]));
  function clean(pack){
    if(!pack||pack.format!=='pageleaf-pack-1'||typeof pack.name!=='string')throw Error('请选择页间主题或扩展包 JSON。');
    const colors={};
    for(const key in fields){
      if(pack.colors?.[key]!=null&&!/^#[0-9a-f]{6}$/i.test(pack.colors[key]))throw Error('颜色须为六位十六进制色值。');
      if(pack.colors?.[key])colors[key]=pack.colors[key];
    }
    const commands=[];
    for(const item of (Array.isArray(pack.commands)?pack.commands:[]).slice(0,15)){
      if(typeof item?.label!=='string'||!['search','theme','open'].includes(item.type)||typeof item.value!=='string')continue;
      commands.push({type:item.type,label:item.label.slice(0,32),value:item.value.slice(0,160)});
    }
    return {name:pack.name.slice(0,36),format:'pageleaf-pack-1',colors,commands};
  }
  let current=null,lastTheme='';
  function apply(){
    const root=document.documentElement,p=ui.prefs;
    if(lastTheme&&lastTheme!==p.theme&&p.pack?.enabled)p.pack.enabled=false;
    lastTheme=p.theme;
    current=null;
    if(p.pack?.data)try{current=clean(p.pack.data)}catch{}
    root.dataset.style=Object.hasOwn(presets,p.style)?p.style:'classic';
    for(const k of [...Object.keys(fields),'active']){
      const color=current?.colors[k==='active'?'accent':k];
      if(p.pack?.enabled&&color)root.style.setProperty('--'+k,color);
      else root.style.removeProperty('--'+k);
    }
    $('customActions').hidden=!current?.commands?.length;
  }
  function run(item){
    $('studio')?.close();$('customMenu')?.close();
    if(item.type==='search'&&ui.vault){
      $('vaultSearch').click();$('searchInput').value=item.value;$('searchInput').dispatchEvent(new Event('input'));
    }else if(item.type==='theme'){
      document.querySelector('#settingsBox [data-value="'+CSS.escape(item.value)+'"]')?.click();
    }else if(item.type==='open'&&ui.vault){
      const f=ui.vault.files.find(n=>n.path===item.value);if(f)desktop.open(f.path);else ui.toast('当前库没有这篇笔记。');
    }
  }
  function commands(){
    const {dlg,main,aside}=panel('customMenu','扩展命令');
    aside.remove();
    for(const item of current?.commands||[])main.append(button(item.label,()=>run(item),'atlas-item'));
    dlg.showModal();
  }
  function studio(){
    $('settingsBox').close();
    const {dlg,main,aside,out,actions,foot}=panel('studio','外观与扩展');
    const input=el('input');input.value=current?.name||'我的纸张';input.maxLength=36;
    let edits=current||{format:'pageleaf-pack-1',name:'我的纸张',colors:base(),commands:[]};
    const colors=new Map();
    function redraw(){
      const sample=el('article',null,'studio-preview'),row=el('div',null,'leaf-row');
      const palette={...base(),...edits.colors};
      sample.append(el('small','PAGELEAF　/　排版样张'),el('h2','山口暮色'),el('p','太阳从山口落下，湖面慢慢收拢了余光。远处的树梢上，已经可以看见第一颗星。'),el('a','沿着山径继续阅读　→'));
      function update(){
        sample.style.background=palette.paper;sample.style.color=palette.body;
        sample.querySelector('h2').style.color=palette.ink;sample.querySelector('a').style.color=palette.accent;
        sample.style.borderLeft='22px solid '+palette.rail;
      }
      colors.clear();
      for(const [key,label] of Object.entries(fields)){
        const f=el('input');f.type='color';f.value=palette[key];f.setAttribute('aria-label',label);colors.set(key,f);
        f.oninput=()=>{palette[key]=f.value;update()};
        const l=el('label',label);l.append(f);row.append(l);
      }
      main.replaceChildren(el('h2','主题包'),input,row,sample,el('h3','只读扩展命令'));
      for(const c of edits.commands)main.append(el('p',c.label+'　·　'+c.type+'　'+c.value));
      main.append(el('small','可通过本地 JSON 包添加搜索、切换主题与打开库内笔记的快捷操作。不会执行脚本。'));
      update();
    }
    function save(){ui.save({settings:ui.prefs});apply();ui.layout()}
    function pack(){
      return clean({...edits,name:input.value,colors:Object.fromEntries([...colors].map(([key,c])=>[key,c.value]))});
    }
    for(const [key,[label,desc]] of Object.entries(presets)){
      const b=button(label,()=>{
        Object.assign(ui.prefs,{style:key,left:key!=='zen',right:key!=='zen'});
        ui.prefs.pack=null;
        ui.prefs.print=printStyle.clean(key==='antique'?{fiber:true,vertical:true,spacing:.065,rules:true}:key==='library'?{indent:true,head:true}:{});
        ui.prefs.layout='scroll';
        const kind=['library','antique'].includes(key)?'warm':'light';
        document.querySelector('#settingsBox [data-value='+kind+']').click();
        document.querySelector('#stylePanel [data-value='+(key==='library'?'serif':key==='antique'?'kai':'sans')+']').click();
        save();dlg.close();
      });
      b.append(el('small',desc));b.classList.toggle('selected',ui.prefs.style===key);
      aside.append(b);
    }
    actions(button('导入 JSON 包',async()=>{
      try{const data=await api('importJSON',{kind:'theme'});if(!data)return;edits=clean(data);input.value=edits.name;redraw();out.textContent='请预览后再应用。'}
      catch(e){out.textContent=e.message}
    }),button('导出主题',()=>publish(out,{title:input.value,ext:'json',content:JSON.stringify(pack(),null,2)})));
    foot.append(button('移除扩展包',()=>{ui.prefs.pack=null;save();dlg.close()}),
      button('应用到本机',()=>{ui.prefs.pack={data:pack(),enabled:true};save();dlg.close()},'primary'));
    redraw();dlg.showModal();
  }
  $('showStudio').onclick=studio;
  return {apply,commands,studio};
};
