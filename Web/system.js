'use strict';
(()=>{
 const box=document.getElementById('systemOptions');
 const $=id=>document.getElementById(id);
 box.innerHTML='<div class="sy-row"><span>隐私阅读<small>仅在内存中索引，不保留本次笔记、摘录和进度。</small></span><button id="syPrivacy">进入</button></div>'+
 '<div hidden id="syCaution"><p></p><button id="syConfirm">确认切换</button><button id="syCancel">取消</button></div>'+
 '<details><summary>正文样式 CSS</summary><p>仅影响正文，可调整字体、段距、颜色。禁止加载外部资源。</p><textarea rows="5" maxlength="20000" spellcheck="false" id="customCss" aria-label="自定义正文 CSS" placeholder="h2 { letter-spacing: .08em; }"></textarea><button id="syApply">应用样式</button><button id="syReset">清空</button><small id="syCssState" role="status"></small></details>'+
 '<details><summary id="syRelease">关于页间 · 3.0.0</summary><p id="syInfo"></p><p>仅手动操作时连接 GitHub，验证最新发行清单的数字签名。文件校验在本机完成。</p><button id="syCheck">检查更新</button><button id="syVerify">校验下载文件</button><small id="syStatus" role="status"></small><button id="syVisit" hidden>查看新版</button></details>';
 let session={}, releaseUrl='';
 const sheet=new CSSStyleSheet();
 document.adoptedStyleSheets=[...document.adoptedStyleSheets,sheet];
 function apply(raw){
   if(/@|url\s*\(|image-set\s*\(|\\|<|>/i.test(raw))throw new Error('请只使用本地排版规则。');
   const parsed=new CSSStyleSheet();parsed.replaceSync(raw);
   const lines=[];
   for(const rule of parsed.cssRules){
     if(!(rule instanceof CSSStyleRule)||rule.cssRules?.length|| !/^[a-zA-Z0-9 .,#*_-]+$/.test(rule.selectorText))throw new Error('只支持正文内的简单选择器。');
     const styles=[];
     for(const key of rule.style){
       if(!/^(color|background-color|font[\w-]*|letter-spacing|word-spacing|line-height|text-[a-z-]+|margin[\w-]*|padding[\w-]*|border[\w-]*|hyphens|line-break|overflow-wrap|word-break)$/.test(key))continue;
       const val=rule.style.getPropertyValue(key);
       if(!/url\s*\(|image-set\s*\(/i.test(val))styles.push(key+':'+val+' !important');
     }
     if(styles.length)for(const sel of rule.selectorText.split(','))lines.push('#content '+sel.trim()+'{'+styles.join(';')+'}');
   }
   if(raw.trim()&&!lines.length)throw new Error('没有识别出可应用的正文样式。');
   sheet.replaceSync(lines.join('\n'));
 }
 async function saveCSS(){
   try{const css=$('customCss').value;apply(css);await api('save',{css});$('syCssState').textContent=css?'样式已应用':'已恢复默认样式';}
   catch(e){$('syCssState').textContent=e.message}
 }
 $('syApply').onclick=saveCSS;
 $('syReset').onclick=()=>{$('customCss').value=''; saveCSS()};
 $('syCheck').onclick=()=>check(false);
 $('syVerify').onclick=()=>check(true);
 $('syVisit').onclick=()=>api('external',{url:releaseUrl});
 async function check(verify){
   $('syVisit').hidden=true;
   $('syStatus').textContent='正在校验…';
   try{
     const r=await api(verify?'verify':'updates');
     if(!r){$('syStatus').textContent='';return}
     if(verify){$('syStatus').textContent=r.match?'文件与已签名的 '+r.version+' 版清单一致。':'文件名或内容与最新正式版不一致。';return}
     $('syStatus').textContent=r.newer?'发现新版本 '+r.version:'最新正式版 '+r.version+'，签名有效。';
     if(r.newer){releaseUrl=r.url;$('syVisit').hidden=false}
   }catch(e){$('syStatus').textContent=e.message}
 }
 $('syPrivacy').onclick=()=>{
   $('syCaution').hidden=false;
   $('syCaution').querySelector('p').textContent=session.isPrivate?'将丢弃本次隐私阅读记录，返回普通书架。若需保留摘录，请先导出。':'将关闭当前书架。先前保存的索引和记录会保留，需移除时请使用下方清除功能。';
 };
 $('syCancel').onclick=()=>{$('syCaution').hidden=true};
 $('syConfirm').onclick=async()=>{
   $('syConfirm').disabled=true;
   try{
     window.dispatchEvent(new Event('flushPosition'));
     window.dispatchEvent(new CustomEvent('readerClose',{detail:{clear:false}}));
     await api('privacy',{enabled:!session.isPrivate});
     location.reload();
   }catch(e){$('syCaution').querySelector('p').textContent=e.message;$('syConfirm').disabled=false}
 };
 api('session').then(info=>{
    session=info;
    $('customCss').value=info.css||'';
    try{apply(info.css||'')}catch{}
    $('syInfo').textContent=info.portable?'便携模式 · 数据位于程序目录 PageleafData。':'标准模式 · 数据位于 %LOCALAPPDATA%\\Pageleaf。';
    if(info.isPrivate){
      $('syPrivacy').textContent='退出';document.body.dataset.private='true';
      if($('localTag'))$('localTag').textContent='隐私阅读';
    }
 });
 window.addEventListener('readerClose',e=>{if(e.detail?.clear){sheet.replaceSync('');$('customCss').value='';session.isPrivate=false;delete document.body.dataset.private;$('syPrivacy').textContent='进入';$('localTag').textContent='本地只读'}});
})();
