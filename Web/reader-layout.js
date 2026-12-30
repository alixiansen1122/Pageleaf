'use strict';
(() => {
  const $=id=>document.getElementById(id);
  const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
  const media=/\.(pdf|mp[34]|mp[e]?g|wav|flac|m4[av]|aac|ogg|webm|mov|avi|canvas|excalidraw(?:\.md)?|base|xlsx?|csv|epub|png|webp|jpe?g|bmp|gif|avif|svg)$/i;
  const stackable=path=>/\.md$/i.test(path)&&!media.test(path);
  const spread=$('content'),port=$('scroller'),paper=$('paper');
  window.createReading=ui=>{
    let pages=1,step=0,sheets=1,columnCount=1,mode='scroll',motion,scanFrame=0;
    let auto=false,frame=0,startTime=0,tracker=0,turnLock=0;
    const paged=()=>mode!=='scroll';
    const vertical=()=>!paged()&&paper.classList.contains('ty-vertical')&&!spread.querySelector('.pl-format');
    const offset=()=>vertical()?-spread.scrollLeft:paged()?spread.scrollLeft:port.scrollTop;
    const maximum=()=>vertical()?Math.max(0,spread.scrollWidth-spread.clientWidth):paged()?Math.max(0,(pages-1)*step):Math.max(0,port.scrollHeight-port.clientHeight);
    const page=()=>paged()&&step?clamp(Math.round(spread.scrollLeft/step),0,pages-1):0;
    const progress=()=>maximum()?clamp(offset()/maximum(),0,1):0;
    const available=()=>ui.current&&!ui.shelfVisible();
    function controls(){
      $('pageControls').hidden=!ui.current;
      const current=page();
      const idx=current*sheets+1;
      $('pageNumber').textContent=!paged()?'':(sheets===2&&idx<columnCount?idx+'–'+(idx+1):idx)+' / '+columnCount;
      $('prevPage').disabled=paged()?current===0:offset()<1;
      $('nextPage').disabled=paged()?current>=pages-1:offset()>=maximum()-1;
      $('autoRead').disabled=!ui.current;
      $('startAuto').disabled=!ui.current;
    }
    function sync(){
      const p=ui.prefs;
      const disabled=ui.current&&(media.test(ui.current.path)||spread.querySelector('.pl-format'));
      mode=disabled?'scroll':p.layout;
      $('fixedLayout').hidden=!disabled||p.layout==='scroll';
      paper.dataset.mode=mode;
      const cols=mode==='double'?2:1;
      const availableWidth=Math.max(100,port.clientWidth);
      const side=Math.min(p.margin,Math.floor(availableWidth*.12));
      const height=Math.max(160,port.clientHeight-2*Math.min(p.margin,Math.floor(port.clientHeight*.12)));
      const left=cols===2&&p.print.left?Math.min(availableWidth*.16,p.print.left):side;
      const right=cols===2&&p.print.right?Math.min(availableWidth*.16,p.print.right):side;
      const gap=cols===2&&p.print.gutter?p.print.gutter:Math.min(72,Math.max(24,side));
      const width=Math.max(100,Math.min(availableWidth-left-right,p.width*cols+gap*(cols-1)));
      paper.style.setProperty('--page-bias',(left-right)/2+'px');
      // Integer CSS column widths keep page offsets stable under Windows scaling.
      const aligned=Math.floor((width+gap)/cols)*cols-gap;
      paper.style.setProperty('--paper-gap',gap+'px');
      paper.style.setProperty('--paper-page',aligned+'px');
      paper.style.setProperty('--paper-height',height+'px');
      paper.style.setProperty('--paper-cols',cols);
      sheets=cols;
      if(!paged()){
        step=0;pages=1;columnCount=1;spread.classList.remove('pad-spread');if(!vertical())spread.scrollLeft=0;
      }else{
        port.scrollTop=0;port.scrollLeft=0;
        spread.classList.remove('pad-spread');
        step=spread.clientWidth+gap;
        columnCount=Math.max(1,Math.round((spread.scrollWidth+gap)/step*cols));
        if(cols===2&&columnCount>2&&columnCount%2)spread.classList.add('pad-spread');
        pages=Math.ceil(columnCount/cols);
      }
      controls();
    }
    function remeasure(){
      if(scanFrame||!paged())return;
      scanFrame=requestAnimationFrame(()=>{
        scanFrame=0;if(!ui.current||!paged())return;
        const at=page();sync();
        position(at*step);
        ui.afterMeasure();
      });
    }
    function position(value){
      if(vertical()){spread.scrollLeft=-value;return}
      if(!paged()){port.scrollTop=value;return}
      spread.scrollLeft=clamp(Math.round(value/(step||1)),0,pages-1)*step;
      controls();
    }
    function reveal(rect) {
      if(vertical()){position(-spread.scrollLeft+spread.getBoundingClientRect().right-rect.right-16);return true}
      if(!paged())return false;
      const offset=rect.left-spread.getBoundingClientRect().left+spread.scrollLeft;
      const at=Math.floor((offset+1)/Math.max(1,step));
      position(at*step);return true;
    }
    function turn(delta,animated=true){
      if(!ui.current)return false;
      ui.interrupt();
      const pageDir=delta>0?1:-1;
      const fn=vertical()?spread.clientWidth*.89:paged()?step:port.clientHeight*.89;
      const x=paged()?page()*step:offset();
      const to=clamp(x+delta*fn,0,maximum());
      if(Math.abs(x-to)<.5)return false;
      motion?.cancel();position(to);
      const effect=ui.prefs.reduceMotion||matchMedia('(prefers-reduced-motion: reduce)').matches?'none':ui.prefs.turn;
      if(animated&&effect!=='none'&&!matchMedia('(prefers-reduced-motion:reduce)').matches){
        const shift=paged()?'translateX('+(pageDir*18)+'px)':'translateY('+(pageDir*22)+'px)';
        if(effect==='leaf'){
          motion=spread.animate([{transform:'perspective(1500px) rotateY('+(pageDir*19)+'deg)',transformOrigin:pageDir>0?'left':'right',filter:'brightness(.88)',opacity:.38},{transform:'perspective(1500px) rotateY(0)',opacity:1,filter:'brightness(1)'}],{duration:325,easing:'cubic-bezier(.2,.65,.2,1)'});
        }else motion=spread.animate([{opacity:effect==='fade'?.18:.6,transform:effect==='slide'?shift:'none'},{opacity:1,transform:'none'}],{duration:200,easing:'cubic-bezier(.22,.67,.3,1)'});
      }
      ui.scrolled();return true;
    }
    function speed(){
      const value=ui.prefs.speed;
      return paged()?Math.round(56-value*5):value*8+4;
    }
    function updateAuto() {
      const text=auto?'暂停阅读':paged()?'自动翻页':'自动滚动';
      const graphic=auto?'pause':'play';
      $('autoRead').replaceChildren(ui.icon(graphic));
      $('startAuto').replaceChildren(ui.icon(graphic),document.createTextNode(text));
      $('autoRead').title=text+' (Ctrl+J)';
      $('autoRead').setAttribute('aria-pressed',String(auto));
      $('speedHint').textContent=speed()+(paged()?' 秒 / 页':' 像素 / 秒');
      paper.classList.toggle('auto-running',auto);
    }
    function stop(){
      if(!auto)return;
      auto=false;cancelAnimationFrame(frame);updateAuto();
    }
    function run(time){
      if(!auto||!available()||document.hidden||document.querySelector('dialog[open]'))return stop();
      if(!startTime)startTime=time;
      const seconds=(time-startTime)/1000;
      let end=false;
      if(paged()){
        if(seconds>=speed()){end=!turn(1);startTime=time}
      }else{
        tracker+=Math.min(.1,seconds)*speed();startTime=time;
        position(tracker);end=tracker>=maximum();
      }
      if(end){stop();ui.toast('已到本章末尾');return}
      frame=requestAnimationFrame(run);
    }
    function toggleAuto(){
      if(auto)return stop();
      if(!available())return;
      if(!maximum()||progress()>=.9999){ui.toast('已到本章末尾');return}
      tracker=offset();startTime=0;ui.interrupt();auto=true;
      ui.hideStyle();updateAuto();frame=requestAnimationFrame(run);
    }
    function key(e){
      if(e.ctrlKey||e.metaKey||e.altKey||!available()||e.target.closest?.('input,textarea,select,[contenteditable=true],dialog'))return false;
      if(e.key==='Escape'&&auto){stop();return true}
      if(!paged()&&!vertical())return false;
      if(e.key===' '&&e.target.closest?.('button,a,summary'))return false;
      let delta=0;
      if(['ArrowLeft','ArrowUp','PageUp'].includes(e.key))delta=-1;
      if(['ArrowRight','ArrowDown','PageDown'].includes(e.key))delta=1;
      if(e.key===' ')delta=e.shiftKey?-1:1;
      if(e.key==='Home')delta=-pages;
      if(e.key==='End')delta=pages;
      if(!delta)return false;
      if(vertical()){
        if(e.key==='Home'||e.key==='End')delta*=100000;
        if(e.key==='ArrowLeft'||e.key==='ArrowRight')delta*=-1;
      }
      stop();turn(delta);return true;
    }
    $('autoRead').onclick=$('startAuto').onclick=toggleAuto;
    $('prevPage').onclick=()=>{stop();turn(-1)};
    $('nextPage').onclick=()=>{stop();turn(1)};
    port.addEventListener('wheel',e=>{
      stop();
      if(vertical()&&!e.ctrlKey&&Math.abs(e.deltaY)>Math.abs(e.deltaX)&&!e.target.closest('pre,table')){
        e.preventDefault();ui.interrupt();position(offset()+e.deltaY);return;
      }
      if(!paged()||e.ctrlKey||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;
      const nested=e.target.closest('pre,table,.embed,.callout,blockquote');
      if(nested&&(e.shiftKey||(e.deltaY<0?nested.scrollTop>0:nested.scrollTop+nested.clientHeight<nested.scrollHeight-1)))return;
      e.preventDefault();
      const now=performance.now();
      if(Math.abs(e.deltaY)<1||now<turnLock)return;
      turnLock=now+220;turn(Math.sign(e.deltaY));
    },{passive:false});
    let touchX,touchY;
    port.addEventListener('touchstart',e=>{touchX=e.touches[0].clientX;touchY=e.touches[0].clientY;stop()},{passive:true});
    port.addEventListener('touchend',e=>{
      const dx=e.changedTouches[0].clientX-touchX,dy=e.changedTouches[0].clientY-touchY;
      if(paged()&&Math.abs(dx)>65&&Math.abs(dx)>1.5*Math.abs(dy))turn(dx<0?1:-1);
    },{passive:true});
    port.addEventListener('pointerdown',stop);
    window.addEventListener('blur',stop);
    spread.addEventListener('scroll',()=>{if(paged()||vertical())ui.scrolled()},{passive:true});
    spread.addEventListener('load',remeasure,true);
    spread.addEventListener('toggle',remeasure,true);
    new ResizeObserver(()=>{
      if(!ui.current)return;
      const ratio=progress();sync();if(paged())position(ratio*maximum());ui.afterMeasure();
    }).observe(port);
    return {sync,stop,progress,paged,vertical,page,maximum,key,controls,position,reveal,toggleAuto,updateAuto,
      currentStart:()=>spread.getBoundingClientRect().left,
      isBefore:(node)=>node.getBoundingClientRect().left-spread.getBoundingClientRect().left<spread.clientWidth};
  };

  window.createStack=ui=>{
    const stack=[],pane=$('stackPane'),body=$('stackArticle'),tabs=$('trailTabs');
    let enabled=false;
    const lane=document.createElement('div');lane.id='historyLane';pane.before(lane);lane.hidden=true;
    const stash=()=>{
      if(stack.length&&!pane.hidden)stack[stack.length-1].y=body.scrollTop;
      for(const col of lane.children)if(stack[+col.dataset.at])stack[+col.dataset.at].y=col.lastChild.scrollTop;
    };
    function drawLane(){
      lane.replaceChildren();lane.hidden=stack.length<2;
      $('workspace').classList.toggle('wide-trail',!lane.hidden);
      if(lane.hidden)return;
      // Keep older columns in the breadcrumb trail without retaining their DOM.
      const from=Math.max(0,stack.length-4);
      stack.slice(from,-1).forEach((item,offset)=>{
        const index=from+offset;
        const col=document.createElement('section'),label=document.createElement('button'),text=document.createElement('div');
        col.dataset.at=index;col.className='prior-column';label.textContent=item.note.title;label.onclick=()=>activate(index);
        text.className='prose';text.innerHTML=item.note.html;
        text.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
        col.append(label,text);lane.append(col);
        const load=()=>{
          if(text.dataset.loaded)return;text.dataset.loaded='1';window.enhance(text);
          text.scrollTop=item.y??Math.max(0,text.scrollHeight-text.clientHeight)*item.ratio;
        };
        col.onmouseenter=load;col.onfocusin=load;
        if(index>=stack.length-4)load();
        text.onclick=e=>{
          const a=e.target.closest('a,.ambiguous,.unresolved');if(!a)return;
          e.preventDefault();stash();stack.splice(index+1);ui.openLink(a,true);
        };
      });
      requestAnimationFrame(()=>{lane.scrollLeft=lane.scrollWidth});
    }
    function paint(){
      drawLane();pane.hidden=!stack.length;tabs.hidden=!stack.length;
      $('reader').classList.toggle('stacked',!!stack.length);
      $('stackToggle').setAttribute('aria-pressed',enabled);
      tabs.replaceChildren();body.replaceChildren();
      if(!stack.length){ui.layout();return}
      const top=stack[stack.length-1];
      pane.querySelector('strong').textContent=top.note.title;
      body.innerHTML=top.note.html;
      if(!body.querySelector('h1')){
        const heading=document.createElement('h1');heading.textContent=top.note.title;body.prepend(heading);
      }
      body.querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));
      window.enhance(body);
      stack.forEach((item,index)=>{
        const btn=document.createElement('button');btn.title=item.note.path;
        btn.textContent=item.note.title;btn.onclick=()=>activate(index);tabs.append(btn,ui.icon('right'));
      });
      const active=document.createElement('strong');active.textContent=ui.current?.title||'';tabs.append(active);
      const close=document.createElement('button');close.title='关闭堆叠阅读';close.append(ui.icon('x'));close.onclick=disable;
      tabs.append(close);tabs.scrollLeft=tabs.scrollWidth;
      ui.layout();body.scrollTop=top.y??(Math.max(0,body.scrollHeight-body.clientHeight)*top.ratio);
    }
    function disable(){enabled=false;stack.length=0;paint()}
    function activate(index){
      const item=stack[index];if(!item)return;
      const ratio=index===stack.length-1&&body.scrollHeight>body.clientHeight?body.scrollTop/(body.scrollHeight-body.clientHeight):item.ratio;
      stack.splice(index);paint();ui.navigate(item.note.path,{stack:true,position:{ratio}});
    }
    function before(next,options,ratio){
      if(options.refresh)return;
      if(options.stack&&!enabled)enabled=true;
      if(!enabled)return;
      if(!options.stack&&!options.link){stack.length=0;paint();return}
      if(!options.stack&&options.link&&ui.current?.path!==next.path&&ui.current&&stackable(ui.current.path)){
        stash();
        stack.push({note:ui.current,ratio});
        // All previous columns remain reachable until the trail is closed.
      }
      if(stack.length&&stack[stack.length-1].note.path===next.path)stack.pop();
    }
    function after(){if(enabled)paint()}
    function toggle(){
      if(enabled){disable();return}
      enabled=true;paint();ui.toast('点击正文中的双链，在旁边打开关联笔记。');
    }
    $('stackToggle').onclick=toggle;
    $('activatePane').onclick=()=>activate(stack.length-1);
    $('dismissPane').onclick=()=>{stack.pop();paint()};
    body.addEventListener('click',e=>{
      const a=e.target.closest('a,.ambiguous,.unresolved');if(!a)return;
      e.preventDefault();stash();ui.openLink(a,true);
    });
    body.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.closest('.ambiguous'))e.target.click()});
    return {before,after,disable,toggle,stackable,isEnabled:()=>enabled,hasPane:()=>stack.length>0,
      capture(){stash();return {enabled,items:stack.slice()}},
      restore(saved){enabled=!!saved?.enabled;stack.length=0;if(enabled)stack.push(...saved.items);else paint()}
    };
  };
})();

