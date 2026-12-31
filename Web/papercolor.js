'use strict';
window.paperColor=(()=>{
  const $=id=>document.getElementById(id),{el,button}=library;
  const sections={paper:['正文','#paper,#stackPane,.prior-column'],rail:['侧栏','#left,#right,#librarySide,.desk-panel'],chrome:['窗口','#caption,.topbar,#home,#desk']};
  const valid=c=>typeof c==='string'&&/^#[\da-f]{6}$/i.test(c);
  function themeColor(key){
    const base=getComputedStyle(document.documentElement).getPropertyValue(key==='rail'?'--rail':'--paper').trim();
    return base.replace(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i,'#$1$1$2$2$3$3').toUpperCase();
  }
  const rgb=c=>c.slice(1).match(/../g).map(s=>parseInt(s,16));
  const hex=values=>'#'+values.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('').toUpperCase();
  function hsv(c){
    const [r,g,b]=rgb(c).map(n=>n/255),max=Math.max(r,g,b),d=max-Math.min(r,g,b);
    const h=!d?0:max===r?(g-b)/d:max===g?2+(b-r)/d:4+(r-g)/d;
    return [(60*h+360)%360,max?d/max:0,max];
  }
  function color([h,s,v]){
    return hex([5,3,1].map(n=>{const k=(n+h/60)%6;return 255*v*(1-s*Math.max(0,Math.min(k,4-k,1)))}));
  }
  function luminance(c){
    return rgb(c).reduce((sum,x,i)=>{
      const n=x/255;return sum+[.2126,.7152,.0722][i]*(n<.04045?n/12.92:((n+.055)/1.055)**2.4);
    },0);
  }
  function values(c){
    const lum=luminance(c),light=lum>.179;
    const mix=(v,p)=>hex(rgb(c).map((n,i)=>n*(1-p)+rgb(v)[i]*p));
    const ink=light?'#000000':'#FFFFFF';
    function contrast(v){const other=luminance(v);return (Math.max(lum,other)+.05)/(Math.min(lum,other)+.05)}
    function readable(v,min){
      let out=v;for(let i=1;i<=20&&contrast(out)<min;i++)out=hex(rgb(v).map((n,k)=>n+(rgb(ink)[k]-n)*i/20));
      return out;
    }
    const accent=readable(light?'#086150':'#82E9CF',4.5);
    return {paper:c,rail:c,blur:c,bar:c,'cap-fill':c,body:readable(mix(ink,.82),4.5),ink:readable(mix(ink,.91),4.5),
      quiet:readable(mix(ink,.59),4.5),faint:readable(mix(ink,.46),3),edge:mix(ink,.23),line:mix(ink,.14),select:mix(ink,.10),
      accent,active:accent,inset:mix(ink,.045),hover:mix(ink,.08),mark:mix('#FFAC38',.48)};
  }
  const palette=new Map();
  function paletteFor(c){
    if(!palette.has(c)){
      if(palette.size>=32)palette.delete(palette.keys().next().value);
      palette.set(c,values(c));
    }
    return palette.get(c);
  }
  let preview=null;
  function apply(prefs=reader.prefs){
    const colors=preview||prefs.surfaces||{};
    for(const [key,[,selector]] of Object.entries(sections)){
      const c=colors[key],custom=valid(c),vars=custom?paletteFor(c):null;
      for(const n of document.querySelectorAll(selector)){
        if(custom?n.dataset.tinted===c:!n.dataset.surface)continue;
        if(custom)n.dataset.tinted=c;else delete n.dataset.tinted;
        if(custom)n.style.colorScheme=luminance(c)>.179?'light':'dark';
        else if(n.dataset.surface)n.style.removeProperty('color-scheme');
        if(custom)for(const [k,val] of Object.entries(vars))n.style.setProperty('--'+k,val);
        else if(n.dataset.surface){
          for(const k of Object.keys(paletteFor('#FFFFFF')))n.style.removeProperty('--'+k);
        }
        if(custom)n.dataset.surface=key;else delete n.dataset.surface;
      }
    }
    const tinted=Object.keys(sections).some(k=>valid(colors[k]));
    for(const b of document.querySelectorAll('.choices.themes [data-value]'))
      b.setAttribute('aria-pressed',!tinted&&prefs.theme===b.dataset.value);
    for(const b of document.querySelectorAll('.color-entry')){
      b.setAttribute('aria-pressed',tinted);
      const c=colors.paper;
      const value=valid(c)?c:themeColor('paper');
      b.querySelector('i').style.background=value;b.querySelector('code').textContent=value.toUpperCase();
    }
  }
  function open(){
    reader.hideStyle();
    if($('paperColors'))return;
    const settings=$('settingsBox'),fromSettings=settings.open;
    if(fromSettings)settings.close();
    const dialog=el('dialog');dialog.id='paperColors';dialog.setAttribute('aria-label','自定义背景色');
    const draft={...reader.prefs.surfaces},favorites=(reader.prefs.swatches||[]).filter(valid).slice(0,10);
    let target='paper',hue,sat,val,done=false;
    const heading=el('header'),close=button('×',()=>dialog.close());close.setAttribute('aria-label','取消');
    const side=button('⇆',()=>dialog.classList.toggle('on-left'));
    side.title='将调色器移到另一侧';side.setAttribute('aria-label',side.title);
    heading.append(el('strong','自定义背景色'),side,close);
    const tabs=el('nav'),buttons={},pad=el('div',null,'color-field'),point=el('i'),controls=el('div',null,'color-scales');
    const field=el('input'),chip=el('i'),sample=el('div',null,'color-sample'),rgbRow=el('div',null,'color-rgb');
    field.id='paperHex';field.spellcheck=false;field.maxLength=7;field.setAttribute('aria-label','十六进制色值');
    const history=el('div',null,'swatch-row'),codes=el('div',null,'color-codes'),actions=el('footer'),tie=el('input');
    tie.type='checkbox';const label=el('label');label.append(tie,' 同步到全部区域');
    const range=['色相','饱和度','明度'].map((name,i)=>{
      const row=el('label'),input=el('input'),number=el('output');
      input.type='range';input.min=0;input.max=i?100:359;input.setAttribute('aria-label',name);input.id='shade'+i;
      input.oninput=()=>{if(!i)hue=+input.value;else if(i===1)sat=+input.value/100;else val=+input.value/100;render(true)};
      row.append(el('span',name),input,number);controls.append(row);return input;
    });
    const channels=['R','G','B'].map((id,i)=>{
      const row=el('label',id),input=el('input');
      input.type='number';input.min=0;input.max=255;input.required=true;input.id='paper'+id;
      input.setAttribute('aria-label',['红色','绿色','蓝色'][i]+'分量，0 至 255');
      input.oninput=()=>{
        if(channels.some(n=>!n.validity.valid)){confirm.disabled=favorite.disabled=true;return}
        set(hex(channels.map(n=>n.valueAsNumber)),true);
      };
      row.append(input);rgbRow.append(row);return input;
    });
    function chosen(){
      return valid(draft[target])?draft[target]:themeColor(target);
    }
    function render(edit=false,exact){
      const c=exact||color([hue,sat,val]);
      if(edit){draft[target]=c;if(tie.checked)for(const k of Object.keys(sections))draft[k]=c}
      preview=draft;apply();
      for(const [k,b] of Object.entries(buttons))b.setAttribute('aria-pressed',target===k);
      point.style.left=sat*100+'%';point.style.top=(1-val)*100+'%';
      pad.style.backgroundColor='hsl('+hue+' 100% 50%)';
      range[1].style.background='linear-gradient(90deg,'+color([hue,0,val])+','+color([hue,1,val])+')';
      range[2].style.background='linear-gradient(90deg,#000,'+color([hue,sat,1])+')';
      [hue,sat*100,val*100].forEach((v,i)=>{range[i].value=Math.round(v);range[i].nextElementSibling.textContent=Math.round(v)+(i?'%':'°')});
      const vars=paletteFor(c);sample.style.background=c;sample.style.color=vars.body;
      chip.style.background=c;field.value=c;field.setCustomValidity('');rgb(c).forEach((v,i)=>{if(channels[i].valueAsNumber!==v)channels[i].value=v});
      confirm.disabled=favorite.disabled=false;
    }
    function set(c,edit){
      [hue,sat,val]=hsv(valid(c)?c:'#FFFFFF');render(edit,valid(c)?c.toUpperCase():'#FFFFFF');
    }
    for(const [k,[name]] of Object.entries(sections)){
      const b=button(name,()=>{target=k;set(chosen(),false)});tabs.append(b);buttons[k]=b;
    }
    field.oninput=()=>{
      let c=field.value.trim().replace(/^#/,'');
      if(/^[a-f\d]{6}$/i.test(c))set('#'+c,true);
      else{field.setCustomValidity('请输入六位十六进制颜色');confirm.disabled=favorite.disabled=true}
    };
    pad.append(point);
    function pick(e){
      const r=pad.getBoundingClientRect(),clamp=n=>Math.max(0,Math.min(1,n));
      sat=clamp((e.clientX-r.x)/r.width);val=1-clamp((e.clientY-r.y)/r.height);render(true);
    }
    pad.onpointerdown=e=>{e.preventDefault();pad.setPointerCapture(e.pointerId);pick(e)};
    pad.onpointermove=e=>{if(pad.hasPointerCapture(e.pointerId))pick(e)};
    tie.onchange=()=>{if(tie.checked)render(true)};
    const favorite=button('收藏',()=>{
      if(!valid(field.value))return;
      if(!favorites.includes(field.value))favorites.unshift(field.value);
      favorites.length=Math.min(10,favorites.length);draw();
    });
    function draw(){
      history.replaceChildren();
      for(const c of favorites){
        const b=button('',()=>set(c,true));b.style.background=c;b.title=c+' · 右键移除';b.setAttribute('aria-label',c);
        b.oncontextmenu=e=>{e.preventDefault();favorites.splice(favorites.indexOf(c),1);draw()};history.append(b);
      }
      history.hidden=!favorites.length;
    }
    const confirm=button('应用',()=>{
      done=true;preview=null;
      reader.updateStyle({surfaces:{...draft},swatches:favorites});dialog.close();
    },'primary');
    const reset=button('跟随主题',()=>{if(tie.checked)for(const k in draft)delete draft[k];else delete draft[target];set(chosen(),false)});
    sample.append(el('strong','山间夜读'),el('span','夜色渐深，星光落在林间。'));
    actions.append(reset,button('取消',()=>dialog.close()),confirm);codes.append(chip,field,favorite);
    dialog.append(heading,tabs,pad,controls,codes,rgbRow,history,sample,label,actions);
    dialog.addEventListener('close',()=>{preview=null;dialog.remove();if(!done)apply();if(fromSettings)reader.present('settingsBox')},{once:true});
    dialog.onkeydown=e=>{
      if(e.key==='Enter'&&e.target.matches('#paperHex,.color-rgb input')){e.preventDefault();confirm.click()}
    };
    document.body.append(dialog);set(chosen(),false);draw();dialog.showModal();
  }
  for(const group of document.querySelectorAll('.choices.themes')){
    const b=button('',open,'color-entry');b.append(el('i'),el('span','自定义背景色'),el('code'),el('span','›'));
    group.before(b);
  }
  window.addEventListener('readerNote',()=>apply());
  return {open,apply};
})();
