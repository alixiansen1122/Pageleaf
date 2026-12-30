using System.IO;
using System.Diagnostics;
using System.Text.Json;
using System.Windows;
using Microsoft.Web.WebView2.Core;
using Pageleaf;

class DesktopTest
{
    private static ReaderWindow w=null!;
    private static string output="";
    private static string? samples;
    private static int result=1;
    private static readonly Stopwatch elapsed=new();
    [STAThread] static int Main(string[] args)
    {
        output=Path.GetFullPath(args[0]);
        if(args.Length>1)samples=Path.GetFullPath(args[1]);
        Directory.CreateDirectory(output);
        var app=new Application {ShutdownMode=ShutdownMode.OnExplicitShutdown};
        app.Startup+=async(_,_)=>{
            try{await Run();result=0;}
            catch(Exception e){
                Console.WriteLine("FAIL "+e);
                if(w?.Web?.CoreWebView2!=null){
                    Console.WriteLine("errors: "+string.Join(" ; ",w.Errors));
                    Console.WriteLine(await Js("document.body.innerText.slice(-450)"));
                    await Shot("failure");
                }
            }finally{w?.Close();app.Shutdown();}
        };
        app.Run();
        return result;
    }
    static Task<string> Js(string source)=>w.Web.CoreWebView2.ExecuteScriptAsync(source);
    static async Task Until(string check,string msg){
        for(int i=0;i<135;i++){
            if(await Js("!!("+check+")")=="true"){Console.WriteLine($"OK {elapsed.ElapsedMilliseconds} ms · "+msg);return;}
            await Task.Delay(70);
        }
        throw new Exception("Timeout "+msg+" → "+check);
    }
    static async Task Shot(string file){
        if(Environment.GetEnvironmentVariable("PAGELEAF_QUICK")=="1" && file!="failure")return;
        await Task.Delay(260);
        using var stream=File.Create(Path.Combine(output,file+".png"));
        await w.Web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
    }
    static Task Click(string selector)=>Js("document.querySelector("+JsonSerializer.Serialize(selector)+").click()");
    static async Task StartReader(string root){
        w=new ReaderWindow(root){ShowInTaskbar=false,ShowActivated=false,Width=1366,Height=850,WindowStartupLocation=WindowStartupLocation.Manual,Top=-4000,Left=-4000};
        w.Show();
        await w.Started.Task.WaitAsync(TimeSpan.FromSeconds(35));
        await Js("window.$t = s=>document.querySelector(s); window.typeTest=(s,q)=>{const n=$t(s);n.value=q;n.dispatchEvent(new Event('input',{bubbles:true}))};");
    }
    static async Task TabsAndWindows(){
        await Js("$t('#content a[data-path$=\"织女星.md\"]').dispatchEvent(new MouseEvent('click',{bubbles:true,ctrlKey:true}))");
        await Until("document.querySelectorAll('.page-tab').length===2 && reader.current?.title==='织女星'","link in new tab");
        await Js("window.desktop.open('观测手记.md')");
        await Until("reader.current?.title==='观测手记'","third tab");
        await Click("#pageTabs .page-choose");
        await Until("reader.current?.title==='夏季大三角' && $t('#back').disabled","independent navigation");
        await Shot("tabs");
        await Js("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',ctrlKey:true,bubbles:true}))");
        await Until("reader.current?.title==='织女星'","next tab");
        await Click(".page-tab.current .page-dismiss");
        await Until("document.querySelectorAll('.page-tab').length===2","close tab");
        await Js("document.dispatchEvent(new KeyboardEvent('keydown',{key:'T',ctrlKey:true,shiftKey:true,bubbles:true}))");
        await Until("reader.current?.title==='织女星'","undo closed tab");
        await Click("#pageTabs .page-choose");
        await Until("reader.current?.title==='夏季大三角'","switch back");
        await Js("$t('.page-tab.current').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}))");
        await Click("#tabMenu button:nth-of-type(5)");
        await Until("document.querySelectorAll('.page-tab').length===1","close other tabs");
        await Js("$t('#left .splitter').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))");
        await Until("reader.prefs.leftWidth>0","resize sidebar");
        await Click("#resetPanes");
        await Js("window.desktop.newWindow('观测手记.md')");
        for(int i=0;i<100 && Application.Current.Windows.Count==1;i++)await Task.Delay(50);
        var original=w;
        w=Application.Current.Windows.OfType<ReaderWindow>().Single(x=>x!=original);
        await w.Started.Task.WaitAsync(TimeSpan.FromSeconds(25));
        await Until("window.reader?.current?.title==='观测手记'","new window opens requested note");
        await Click("#bookMark");await Task.Delay(180);
        var second=w;w=original;
        await Until("reader.vault.bookmarks.includes('观测手记.md')","bookmark received from second window");
        await second.Web.CoreWebView2.ExecuteScriptAsync("document.querySelector('#bookMark').click()");
        await Until("!reader.vault.bookmarks.includes('观测手记.md')","bookmark removal synchronized");
        second.Close();
    }
    static async Task Editions(){
        await Click("#appearance");await Click("#typeStudio");
        await Until("$t('#typeBook .type-sample')","typesetting panel");
        await Click("#typeBook aside button");
        await Click("#typeBook header button:first-of-type");
        await Click("#typeBook footer .primary");
        await Until("reader.prefs.editions['书斋'] && $t('#paper').classList.contains('ty-indent')","save and apply print preset");
        await Shot("print");
        await Js("reader.updateStyle({print:{...reader.prefs.print,vertical:true}})");
        await Until("getComputedStyle($t('#content')).writingMode==='vertical-rl' && $t('#content').scrollWidth>$t('#content').clientWidth","vertical typesetting");
        await Click("#nextPage");
        await Until("reader.progress()>0 && $t('#content').scrollLeft<0","vertical reading progress");
        await Until("!$t('#prevPage').disabled","previous vertical page available");
        await Click("#prevPage");
        await Until("reader.progress()<0.01","return to beginning of vertical text");
        await Click("#resetStyle");
        await Click("#goHome");await Click("#books .book-more");
        await Click("#editEdition");
        await Js("typeTest('#meta-group','天文');$t('#meta-status').value='在读'");
        await Click("#entryEditor footer .primary");
        await Until("!$t('#bookDialog').open","local cover and grouping");
        await Click("#collectionEntry");
        await Until("$t('#collection .collection-row')","collection catalog");
        await Js("$t('#collection select').value='书架分组';$t('#collection select').dispatchEvent(new Event('change'))");
        await Until("$t('#collection aside').innerText.includes('天文')","custom group");
        await Task.Delay(250);
        await Shot("collection");
        await Click("#collection footer button:nth-of-type(2)");
        await Js("typeTest('#autoName','观星/入门');typeTest('#autoValue','夏季')");
        await Click("#rulesDialog .primary");
        await Until("$t('#collection main').textContent.includes('夏季大三角')","automatic bookshelf rules");
        await Click("#collection footer button:last-child");
        await Until("$t('#collection main').innerText.includes('重复文件')","duplicate scan");
        await Click("#deskBack");await Click("#continueReading");
        await Until("$t('#home').hidden && reader.current.title==='夏季大三角'","resume from collection");
    }
    static async Task Interface(){
        await Js("""
            window.keyTest=(key,ctrlKey=false,node=document)=>node.dispatchEvent(new KeyboardEvent('keydown',{key,ctrlKey,bubbles:true,cancelable:true}));
            window.contextTest=s=>$t(s).dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:220,clientY:224}));
            keyTest('p',true)
            """);
        await Until("$t('#palette').open && $t('#commandList').children.length>20","Ctrl+P command palette");
        await Js("keyTest('ArrowDown',false,$t('#commandQuery'))");
        await Until("$t('#commandList button:nth-child(2)').getAttribute('aria-selected')==='true'","command keyboard navigation");
        await Shot("palette");
        await Js("typeTest('#commandQuery','地图');keyTest('Enter',false,$t('#commandQuery'))");
        await Until("$t('#desk').dataset.page==='atlas' && $t('#atlas .atlas-item') && $t('#reader').inert && !$t('dialog[open]')","map workspace");
        await Click("#deskNav [data-page=records]");
        await Until("$t('#records') && !$t('#atlas')","switch work page");
        await Click("#deskNav [data-page=notes]");
        await Until("$t('#studySearch') && !$t('#records')","work page annotations");
        await Js("keyTest('Escape')");
        await Until("$t('#desk').hidden && !$t('#reader').inert && reader.current.title==='夏季大三角'","return to reader");
        await Js("keyTest('k',true)");
        await Until("$t('#searchBox').open && !$t('#palette').open","Ctrl+K remains note search");
        await Js("$t('#searchBox').close();keyTest('k',true);typeTest('#searchInput','光年')");
        await Until("$t('#results button[data-path=\"观测手记.md\"]')","search after immediate reopen");
        await Js("$t('#searchBox').close();contextTest('.topbar')");
        await Click("#tabMenu button");
        await Until("$t('#toolbarEditor').open && $t('#toolbarChoices input:checked')","custom toolbar");
        await Js("""
            (()=>{
              const transfer=new DataTransfer(),from=$t('#toolbarChoices [data-tool=notes]'),to=$t('#toolbarChoices [data-tool=stackToggle]');
              for(const [target,type] of [[from,'dragstart'],[to,'dragover'],[to,'drop'],[from,'dragend']])
                target.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:transfer}));
            })()
            """);
        await Until("$t('#toolbarChoices').firstChild.dataset.tool==='notes'","tool drag and drop");
        await Click("#restoreBar");
        await Click("#toolbarChoices [data-tool=atlas] input");
        await Click("#toolbarChoices [data-tool=openFind] input");
        await Click("#toolbarChoices [data-tool=bookMark] button:first-of-type");
        await Shot("toolbar");
        await Click("#applyBar");
        await Until("$t('#readingTools').firstElementChild.id==='bookMark' && $t('#openFind').hidden && !$t('#readingTools [data-tool=atlas]').hidden","reorder, show and hide tools");
        await Click("#readingTools [data-tool=atlas]");
        await Until("$t('#atlas .atlas-item')","custom shortcut");
        await Click("#deskBack");
        await Js("contextTest('#content img')");
        await Click("#tabMenu button");
        await Until("$t('#pictureView').open && $t('#picture').naturalWidth>0","image preview");
        await Js("window.originalWidth=$t('#picture').width");
        await Click("#pictureLarger");
        await Until("$t('#picture').width>originalWidth","zoom picture");
        await Js("$t('#pictureView').close();contextTest('#content a[data-path]')");
        await Until("$t('#tabMenu').textContent.includes('复制双链')","link context");
        await Shot("context");
        await Js("""
            window.savedBridge=window.api;
            window.api=(m,p)=>{if(m==='copyText'){window.clipTest=p.text;return Promise.resolve(true)}return savedBridge(m,p)};
            Array.from($t('#tabMenu').children).find(b=>b.innerText.includes('复制双链')).click();
            """);
        await Until("window.clipTest?.startsWith('[[') && clipTest.endsWith(']]')","copy wiki link without changing system clipboard");
        await Js("window.api=savedBridge;contextTest('#tree .folder-item')");
        await Until("$t('#tabMenu').textContent.includes('编成书')","directory context");
        await Js("keyTest('Escape');contextTest('#tree .doc-item')");
        await Until("$t('#tabMenu').textContent.includes('相对路径')","file context");
        await Js("keyTest('Escape');contextTest('#content h1')");
        await Until("$t('#tabMenu').textContent.includes('阅读样式')","text context");
        await Js("""
            keyTest('Escape');
            const s=getSelection(),range=document.createRange();
            range.selectNodeContents($t('#content h1'));s.removeAllRanges();s.addRange(range);
            contextTest('#content h1');
            """);
        await Until("$t('#tabMenu').textContent.includes('在库中搜索')","selection context");
        await Js("getSelection().removeAllRanges();keyTest('Escape')");
        await Click("#editToolbar");
        await Js("document.querySelectorAll('#toolbarChoices input:not(:checked)').forEach(n=>n.click())");
        await Click("#applyBar");
        w.Width=745;
        await Until("innerWidth<780 && $t('#reader').classList.contains('fly-left') && $t('.topbar').scrollWidth<=$t('.topbar').clientWidth","narrow reading layout");
        await Click("#readerTools");
        await Until("$t('#extraTools').childElementCount>0 && !$t('#extraTools').hidden","toolbar overflow");
        await Click("#readerTools");
        await Click("#goHome");
        await Until("!$t('#home').hidden && $t('.shelf-toolbar').scrollWidth<=$t('.shelf-toolbar').clientWidth+1","narrow shelf");
        await Shot("narrow");
        await Click("#shelfWork [data-command=notes]");
        await Until("$t('#studySearch') && $t('#deskNav').getBoundingClientRect().right<=innerWidth","narrow work page");
        await Click("#deskBack");
        await Click("#continueReading");
        w.Width=1366;
        await Until("innerWidth>1230 && $t('#home').hidden && !$t('#reader').classList.contains('fly-left')","restore wide layout");
        await Click("#editToolbar");await Click("#restoreBar");await Click("#applyBar");
        await Until("reader.prefs.toolbar.length===5 && !$t('#openFind').hidden","restore default toolbar");
        await Click("#quietTools");
        await Js("$t('#scroller').focus();document.dispatchEvent(new Event('pointermove',{bubbles:true}))");
        await Until("document.body.classList.contains('reading-quiet')","auto hide controls");
        await Js("document.dispatchEvent(new Event('pointermove',{bubbles:true}))");
        await Until("!document.body.classList.contains('reading-quiet')","wake toolbar");
        await Click("#quietTools");
        await Click("#reduceMotion");
        await Until("getComputedStyle($t('.topbar')).transitionDuration==='0s'","reduced motion");
        await Click("#reduceMotion");
    }
    static async Task ReadingTools(){
        await Click("#goHome");
        await Until("!$t('#home').hidden && $t('#books .book-item')","shelf");
        await Shot("shelf");
        foreach(var view in new[]{"list","wood","masonry","grid"}){
            await Click($"#viewChoices [data-view='{view}']");
            await Until($"$t('#books').dataset.view==='{view}' && $t('#books .jacket')",view+" covers");
            if(view=="wood")await Shot("wood");
        }
        await Click("#books .book-more");
        await Until("$t('#bookDialog').open && $t('#bookPreview .jacket')","book details");
        await Js("$t('#bookDialog').close()");
        await Click("#continueReading");
        await Until("$t('#home').hidden && $t('#content img')?.naturalWidth>0","resume from shelf");
        await Click("#appearance");
        await Click("#stylePanel [data-value=double]");
        await Click("#appearance");
        await Until("$t('#paper').dataset.mode==='double' && getComputedStyle($t('#content')).columnCount==='2'","two-page layout");
        await Shot("double");
        await Click("#appearance");
        await Click("#stylePanel [data-value=single]");
        await Until("$t('#paper').dataset.mode==='single' && !$t('#nextPage').disabled","single-page layout");
        await Click("#nextPage");
        await Until("$t('#content').scrollLeft>0","page turn");
        await Click("#prevPage");
        await Click("#stylePanel [data-value=scroll]");
        await Click("#appearance");
        await Until("$t('#paper').dataset.mode==='scroll'","continuous layout");
        await Click("#stackToggle");
        await Click("#content a[data-path$='织女星.md']");
        await Until("!$t('#stackPane').hidden && $t('#content h1')?.textContent.includes('织女星') && $t('#stackArticle').innerText.includes('夏季大三角')","stacked reading");
        await Shot("stack");
        await Click("#content a[data-path$='银河.md']");
        await Until("!$t('#historyLane').hidden && $t('.prior-column').innerText.includes('夏季大三角')","three-column trail");
        await Shot("trail");
        await Click("#back");
        await Until("reader.current?.title==='织女星'","second column return");
        await Click("#stackToggle");
        await Click("#back");
        await Until("$t('#content h1')?.textContent.includes('夏季大三角') && $t('#content img')?.naturalWidth>0","stack return");
        await Js("window.graph.open('global')");
        await Until("$t('#plGraph[open] #plGraphCanvas') && $t('#plGraphTitle')?.textContent.length>0","knowledge graph");
        await Shot("graph");
        await Js("$t('#pgTime').value=1;$t('#pgTime').dispatchEvent(new Event('input'))");
        await Until("$t('#pgDate').innerText.includes('顺序 1 /')","graph timeline");
        await Js("$t('#pgTime').value=$t('#pgTime').max;$t('#pgTime').dispatchEvent(new Event('input'))");
        await Click("#plGraph3d");
        await Shot("graph3d");
        await Click("#pgSet");
        await Js("typeTest('#pgQuery','织女星')");
        await Click("#pgResults button");
        await Until("document.querySelectorAll('#pgRoute li').length===2","shortest path across notes");
        await Click("#pgLocal");
        await Until("!$t('#pgDepth').hidden && $t('#plGraphTitle').textContent.includes('织女星')","focus graph");
        await Js("$t('#plGraph').close()");
        await Js("(()=>{const text=$t('#content p').firstChild,r=document.createRange();r.setStart(text,0);r.setEnd(text,Math.min(text.length,24));const s=getSelection();s.removeAllRanges();s.addRange(r);document.dispatchEvent(new Event('selectionchange'))})()");
        await Until("!$t('#studyToolbar').hidden && $t('#studyMakeCard')","selection toolbar");
        await Click("#studyMakeCard");
        await Until("$t('#studyEdit[open] #studyCardToggle')?.checked","create a flashcard");
        await Js("typeTest('#studyText','晴夜观察记录');typeTest('#studyFront','夏季大三角由哪三颗亮星组成？');typeTest('#studyBack','织女星、牛郎星、天津四')");
        await Click("#studySave");
        await Until("!$t('#studyEdit').open","annotation save");
        await Js("window.study.open('notes')");
        await Until("$t('#desk #studyHub [data-mark]') && $t('#studyMain').innerText.includes('晴夜观察记录')","annotation list");
        await Shot("notes");
        await Js("window.study.open('stats')");
        await Until("$t('#desk #studyHub #studyHeatmap')","reading statistics");
        await Shot("stats");
        await Js("window.study.open('review')");
        await Until("$t('#studyReveal')","study card due");
        await Click("#studyReveal");
        await Until("$t('#studyMain [data-rating=good]') && $t('#studyMain').innerText.includes('织女星、牛郎星、天津四')","card answer");
        await Shot("review");
        await Click("#studyMain [data-rating=good]");
        await Until("!$t('#studyMain [data-rating=good]')","card rescheduled");
        await Until("reader.vault.study.marks[0].card.fsrs?.stability===2.4","FSRS initial interval");
        await Js("window.practice.open()");
        await Until("$t('#practicePlan canvas')","study plan chart");
        await Shot("practice");
        await Js("window.workPages.close()");
    }
    static async Task Formats(string root){
        await Js("window.reader.openVault("+JsonSerializer.Serialize(root)+",true)");
        await Until("!$t('#home').hidden && $t('#books [data-book=\"board.canvas\"]') && !$t('#home').inert","format fixture library");
        async Task Check(string name,string assertion,string? shot=null){
            string path=JsonSerializer.Serialize(name);
            await Js("window.reader.go("+path+")");
            await Until("window.reader.current?.path==="+path+" && ("+assertion+")",name);
            if(shot!=null)await Shot(shot);
        }
        await Check("board.canvas","$t('#content .pl-board .pl-card')","canvas");
        await Check("drawing.excalidraw","$t('#content .pl-board svg')");
        await Check("library.base","$t('#content .pl-cards')");
        await Check("diagram.mmd","$t('#content img.pl-diagram')?.naturalWidth>0");
        await Check("sample.csv","$t('#content .pl-tablewrap')?.innerText.includes('东南,双星')");
        await Check("sample.xlsx","$t('#content .pl-tablewrap table')","sheet");
        await Check("sample.docx","$t('#content table') && $t('#content').innerText.includes('春季大曲线')");
        await Check("book.epub","$t('#content .pl-chapter') && $t('#content .pl-toolbar')");
        await Check("silence.wav","$t('#content audio[controls]')");
        await Check("queries.md","$t('#content .pl-query')");
        await Check("example.pdf","$t('#content .pl-pdf-view canvas')?.width>0","pdf");
        await Until("$t('#content .pdf-type span')","PDF text layer");
        await Click("#content .pdf-thumbs");
        await Until("$t('#content .thumbnail-list canvas')","PDF thumbnails");
        await Click("#content .pdf-thumbs");
        await Js("window.bibTest=papers.parse('@article{sky, title={Star Field},author={Chen},year={2024}}','.bib')");
        await Until("bibTest[0]?.title==='Star Field'","BibTeX reader");
        await Js("(()=>{const n=$t('#content .pdf-type span').firstChild,r=document.createRange();r.setStart(n,0);r.setEnd(n,n.length);const s=getSelection();s.removeAllRanges();s.addRange(r);document.dispatchEvent(new Event('selectionchange'))})()");
        await Until("!$t('#studyToolbar').hidden","PDF annotation toolbar");
        await Click("#studyToolbar [data-color=amber]");
        await Until("reader.vault.study.marks.some(m=>m.page===1)","PDF page anchored annotation");
        await Js("const modeTest=$t('#content select.pl-select');modeTest.value='1';modeTest.dispatchEvent(new Event('change'))");
        await Until("document.querySelectorAll('#content .pdf-sheet').length===2","side-by-side PDF");
        await Js("typeTest('#content .pl-field[type=search]','searchterm');$t('#content .pl-field[type=search]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}))");
        await Until("$t('#content .pl-field[type=number]').value==='2'","PDF text search and page change");
        await Js("modeTest.value='2';modeTest.dispatchEvent(new Event('change'))");
        await Until("$t('#content .pdf-spread[data-mode=scroll] .pdf-sheet[data-number=\"2\"]')","continuous PDF");
        await Js("window.study.open('notes')");
        await Until("$t('#studyHub .st-jump')","PDF note in unified archive");
        await Click("#studyHub .st-jump");
        await Until("$t('#content .pdf-sheet[data-number=\"1\"]') && CSS.highlights.has('study-amber')","return to annotated PDF text");
    }
    static async Task PrivateMode(string storage){
        await Click("#settings");
        await Js("typeTest('#customCss','p { letter-spacing: 1px }')");
        await Click("#syApply");
        await Until("$t('#syCssState').textContent.includes('已应用')","custom typography");
        await Js("typeTest('#customCss','p { background: url(https://invalid.invalid/) }')");
        await Click("#syApply");
        await Until("$t('#syCssState').textContent.includes('本地')","CSS external resource rejected");
        await Click("#syReset");
        await Until("$t('#syCssState').textContent.includes('恢复')","reset CSS");
        await Click("#syPrivacy");await Click("#syConfirm");
        await Until("document.body?.dataset.private==='true' && window.reader","private window");
        await Js("window.$t=s=>document.querySelector(s)");
        var state=Path.Combine(storage,"reader.json");
        var before=File.ReadAllBytes(state);
        await Click("#openDemo");
        await Until("$t('#content h1')?.textContent.includes('夏季大三角')","private demo");
        await Click("#bookMark");
        await Task.Delay(500);
        if(!before.SequenceEqual(File.ReadAllBytes(state))||Directory.EnumerateFiles(Path.Combine(storage,"Search")).Any())
            throw new Exception("private profile changed persistent state");
        await Click("#openSettings");await Click("#syPrivacy");await Click("#syConfirm");
        await Until("window.reader && document.querySelector('#syPrivacy')?.textContent==='进入' && !document.querySelector('#home').hidden","end private mode");
        await Js("window.$t=s=>document.querySelector(s);window.typeTest=(s,q)=>{const n=$t(s);n.value=q;n.dispatchEvent(new Event('input',{bubbles:true}))}");
    }
    static async Task Publication(){
        await Click("#volume footer button:nth-of-type(1)");
        await Until("window.published?.ext==='html' && published.content.includes('<section') && !published.content.includes('<script')","offline HTML chapters");
        await Click("#volume footer button:nth-of-type(3)");
        await Until("published.ext==='epub' && published.chapters.length===4","EPUB inputs");
        using var payload=JsonDocument.Parse(await Js("published"));
        using var epub=new MemoryStream();
        ReaderWindow.MakeEpub(epub,"星空 & 旅行",payload.RootElement.GetProperty("chapters"));
        epub.Position=0;
        using var archive=new System.IO.Compression.ZipArchive(epub);
        if(archive.Entries.First().FullName!="mimetype" || archive.GetEntry("OPS/c4.xhtml")==null)
            throw new Exception("Invalid EPUB structure");
        foreach(var entry in archive.Entries.Skip(1)){
            using var file=entry.Open();
            System.Xml.Linq.XDocument.Load(file);
        }
        await Click("#volume footer button:nth-of-type(2)");
        await Until("published.ext==='pdf' && document.body.classList.contains('print-book')","PDF print layout");
        var options=w.Web.CoreWebView2.Environment.CreatePrintSettings();
        options.ShouldPrintBackgrounds=true;
        using var pdf=await w.Web.CoreWebView2.PrintToPdfStreamAsync(options);
        using var temp=new MemoryStream();
        await pdf.CopyToAsync(temp);
        await Js("window.endPrint(true);window.api=window.originalApi");
        await Js("""
            (async()=>{
              const pdfjs=await import('./lib/pdf.min.mjs');
              pdfjs.GlobalWorkerOptions.workerSrc=new URL('lib/pdf.worker.min.mjs',document.baseURI).href;
              const data=Uint8Array.from(atob('PAYLOAD'),x=>x.charCodeAt(0));
              const doc=await pdfjs.getDocument({data,isEvalSupported:false}).promise;
              const pages=[];
              for(let i=1;i<=doc.numPages;i++){
                const page=await doc.getPage(i),txt=await page.getTextContent();
                pages.push(txt.items.map(t=>t.str).join('').replace(/\s+/g,''));
              }
              window.printedPages=pages;await doc.destroy();
            })().catch(e=>window.printedPages=[e.message])
            """.Replace("PAYLOAD",Convert.ToBase64String(temp.ToArray())));
        await Until("window.printedPages","PDF round trip");
        Console.WriteLine(await Js("printedPages.map(p=>p.slice(0,18))"));
        await Until("printedPages.length>=6 && [1,2,3,4].every(i=>printedPages.some(t=>t.includes('第'+i+'章')))","exported PDF includes all four chapter headings");
    }
    static async Task Run(){
        elapsed.Start();
        string storage=Path.Combine(output,Guid.NewGuid().ToString("N"));
        var checkDir=Path.Combine(output,"recovery-"+Guid.NewGuid().ToString("N"));
        var testProfile=new ReaderProfile(checkDir);
        testProfile.Data.LastRoot="one";testProfile.WriteState();
        testProfile.Data.LastRoot="two";testProfile.WriteState();
        var testState=Path.Combine(checkDir,"reader.json");
        File.WriteAllText(testState,"{");
        var restored=new ReaderProfile(checkDir);
        if(!restored.Recovered||restored.Data.LastRoot!="one"||!File.Exists(testState))throw new Exception("state recovery failed");
        restored.ClearState();
        if(Directory.EnumerateFiles(checkDir).Any())throw new Exception("backup cleanup failed");
        Console.WriteLine("OK recovered damaged profile and cleared backup");
        await StartReader(storage);
        await Until("!$t('#home').hidden","home");
        await Shot("welcome");
        await Click("#openDemo");
        await Until("$t('#content h1')?.textContent.includes('夏季大三角') && $t('#content img')?.naturalWidth>0","note and local image");
        await Until("$t('#backlinks').children.length>=3 && $t('#outline').children.length>1","backlinks and outline");
        await TabsAndWindows();
        await Shot("reader");
        await Js("api('diagnostics').then(d=>window.perf=d)");
        await Until("window.perf?.count>0 && perf.workers>=1 && perf.ready","library diagnostics");
        await Js("api('rebuild').then(()=>window.refreshed=true)");
        await Until("window.refreshed && reader.current?.title==='夏季大三角'","full index rebuild");
        await Js("flow.open()");await Click("#flow-ring");await Click("#flowPanel .primary");
        await Until("$t('#readingProgress').classList.contains('ring')","focus options");
        await Js("paperColor.open();typeTest('#paperHex','#1C2442')");
        await Until("getComputedStyle($t('#paper')).backgroundColor==='rgb(28, 36, 66)'","custom background live preview");
        await Click("#paperColors .primary");
        await Until("reader.prefs.surfaces.paper==='#1C2442' && !$t('#paperColors')","commit custom background");
        await Js("paperColor.open();typeTest('#paperHex','#F2DEC2')");
        await Shot("color");
        await Click("#paperColors header button");
        await Until("!$t('#paperColors') && getComputedStyle($t('#paper')).backgroundColor==='rgb(28, 36, 66)'","cancel background preview");
        await Click("#resetStyle");
        await Js("api('search',{query:'title:夏季 AND is:read'}).then(rows=>window.fieldMatches=rows)");
        await Until("window.fieldMatches?.some(r=>r.title==='夏季大三角')","reading state and title search");
        await Js("window.nativeOptions.open()");
        await Until("$t('#windowPrefs[open] #nativeShortcuts .shortcut-row')","native Windows preferences");
        await Js("$t('#windowPrefs').close()");
        await Editions();
        await Js("window.maps.open()");
        await Until("$t('#maps svg [data-point]')","interactive atlas");
        await Shot("clusters");
        for(int i=1;i<6;i++){
            await Js($"(()=>{{const s=$t('#maps header select');s.selectedIndex={i};s.dispatchEvent(new Event('change'))}})()");
            await Until("$t('#maps svg')?.childElementCount>0","atlas view "+i);
        }
        await Shot("matrix");
        await Click("#deskBack");
        await Click("#deskToggle");
        await Until("$t('#deskPicker[open] .desk-grid').children.length===6","six workspace layouts");
        await Shot("desks");await Click("#deskPicker [data-preset='3']");
        await Until("$t('#workspace .ref-text h1') && $t('#paper .desk-panel[data-kind=marks]')","docked reference and annotations");
        await Shot("workspace");
        await Js("const sel=$t('.desk-panel[data-kind=reference] header select:last-of-type');sel.value='left';sel.dispatchEvent(new Event('change'))");
        await Until("$t('.desk-panel[data-edge=left] .ref-text h1')","re-dock reference");
        await Click("#deskToggle");
        await Js("typeTest('#deskPicker input','夜读')");
        await Click("#deskPicker .primary");
        await Until("$t('#deskPicker .saved-desk')","save workspace");
        await Click("#deskPicker [data-preset='0']");
        await Until("!$t('.desk-panel')","restore standard workspace");
        await Js("window.desktop.open('观测手记.md')");
        await Until("reader.current?.title==='观测手记'","move away from saved layout");
        await Click("#deskToggle");await Click("#deskPicker .saved-desk button");
        await Until("$t('.desk-panel[data-edge=left] .ref-text h1') && reader.current?.title==='夏季大三角'","restore saved workspace and current tab");
        await Js("desks.apply(0)");
        await Js("explore.open()");
        await Until("$t('#explore .compare-lines .changed')","side by side Markdown differences");
        await Click("#explore header input[type=checkbox]");
        await Shot("compare");await Click("#deskBack");
        await Interface();
        await ReadingTools();
        await Js("window.atlas()");
        await Until("$t('#atlas .atlas-item')","atlas folders");
        await Js("$t('#atlas select').value='枢纽笔记';$t('#atlas select').dispatchEvent(new Event('change'))");
        await Shot("atlas");
        await Js("window.workPages.close();window.records()");
        await Until("$t('#records #goalMinutes')","archive and reading goal");
        await Shot("records");
        await Js("""
            window.originalApi=window.api;
            window.api=(name,params)=>{
              if(name==='publish'){
                window.published=params;
                if(params.ext==='pdf')return new Promise(resolve=>window.endPrint=resolve);
                return Promise.resolve(true);
              }
              if(name==='importJSON')return Promise.resolve(JSON.parse(published.content));
              return originalApi(name,params);
            }
            """);
        await Js("learn.open()");
        await Click("#learning header button:first-of-type");
        await Js("typeTest('#markGroup','观测/夏季')");
        await Click("#learning .group-row button");
        await Until("reader.vault.study.marks[0].group==='观测/夏季' && reader.vault.study.marks[0].card.reviews[0].rating==='good'","review history and excerpt groups");
        await Click("#focusToggle");
        await Until("!$t('#studyClock').hidden","focus timer");
        await Click("#learning .focus-row button:last-child");
        await Click("#learning footer button:last-child");
        await Until("published.ext==='tsv' && published.content.includes('观测::夏季')","Anki export");
        await Click("#learning footer button:nth-of-type(2)");
        await Until("published.ext==='png' && published.content.startsWith('iVBOR')","excerpt image");
        await Shot("learning");
        await Js("workPages.close();desks.apply(3)");
        await Until("$t('.desk-panel[data-kind=marks] .dock-link') && $t('.desk-panel .ref-text h1')","annotation workspace");
        await Shot("research");
        await Js("desks.apply(0)");
        await Js("window.records()");
        await Click("#records footer .primary");
        await Until("JSON.parse(published.content).study.marks.length>0","archive backup");
        await Click("#records footer button");
        await Until("$t('#records main').textContent.includes('新增 0 条摘录')","merge preview deduplicates notes");
        await Click("#records main .primary");
        await Until("$t('#records output').textContent.includes('已合并')","archive merge");
        await Js("window.workPages.close()");
        await Click("#showStudio");
        await Until("$t('#studio .studio-preview')","local theme studio");
        await Shot("studio");
        await Click("#studio aside button:nth-child(2)");
        await Until("document.documentElement.dataset.style==='pro'","compact layout");
        await Click("#showStudio");await Click("#studio aside button");
        await Until("document.documentElement.dataset.style==='classic' && !$t('#studio[open]')","classic layout");
        await Js("window.library.bind('星空图鉴')");
        await Until("document.querySelectorAll('#volume .chapter').length===4","continuous volume");
        await Shot("volume");
        await Publication();
        await Js("$t('#volume').close()");
        await Click("#vaultSearch");
        await Js("typeTest('#searchInput','znx')");
        await Until("$t('#results').innerText.includes('织女星')","pinyin initials");
        await Js("typeTest('#searchInput','path:星空图鉴 AND file:织女星')");
        await Until("$t('#results').children.length===1 && $t('#results').innerText.includes('织女星')","field search");
        await Js("$t('#searchBox').close()");
        await Click("#content a[data-path$='织女星.md']");
        await Until("$t('#content h1')?.textContent.includes('织女星') && !$t('#back').disabled && !$t('dialog[open]')","wiki link");
        await Click("#back");
        await Until("$t('#content h1')?.textContent.includes('夏季大三角')","back");
        await Click("#forward");
        await Until("$t('#content h1')?.textContent.includes('织女星')","forward");
        await Click("#vaultSearch");
        await Js("typeTest('#searchInput','光年')");
        await Until("$t('#results button[data-path=\"观测手记.md\"]')","Chinese search");
        await Shot("search");
        await Click("#results button[data-path='观测手记.md']");
        await Until("$t('#content .katex') && $t('#content .hljs')","offline math and highlighting");
        await Click("#bookMark");
        await Click("#appearance");
        await Click("#stylePanel [data-value=dark]");
        await Until("document.documentElement.dataset.theme==='dark'","dark theme");
        await Click("#appearance");
        await Shot("night");
        await Js("document.dispatchEvent(new KeyboardEvent('keydown',{key:'f',ctrlKey:true,bubbles:true}));typeTest('#findInput','光年')");
        await Until("/[1-9]/.test($t('#findCount').textContent)","find");
        await Js("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
        await Click("#focus");
        await Until("document.body.classList.contains('focus-mode')","focus mode");
        await Click("#leaveFocus");
        await Until("!document.body.classList.contains('focus-mode')","exit focus");
        await Click("#back");
        await Until("$t('#content h1')?.textContent.includes('织女星')","return to reference");
        await Click("#back");
        await Until("$t('#content h1')?.textContent.includes('夏季大三角')","return to long note");
        await Task.Delay(550);
        await Click("#editToolbar");
        await Click("#toolbarChoices [data-tool=notes] input");
        await Click("#applyBar");
        await Js("$t('#scroller').dispatchEvent(new Event('wheel'));$t('#scroller').scrollTop=375");
        await Task.Delay(900);
        Console.WriteLine("progress "+await Js("$t('#scroller').scrollTop"));
        if(w.Errors.Count!=0)throw new Exception("unexpected errors");
        // Exercise the same close/flush path used by a visible reader, while keeping the window off-screen.
        w.ShowActivated=true;
        var stopped=new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        w.Closed+=(_,_)=>stopped.TrySetResult(true);
        w.Close();
        await stopped.Task.WaitAsync(TimeSpan.FromSeconds(5));
        await StartReader(storage);
        await Until("$t('#content h1')?.textContent.includes('夏季大三角') && $t('#scroller').scrollTop>100 && document.documentElement.dataset.theme==='dark'","reopen position and theme");
        await Until("reader.prefs.toolbar?.length===6 && reader.prefs.toolbar.at(-1)==='notes' && !$t('#readingTools [data-tool=notes]').hidden","saved toolbar preferences");
        await Click("#bookmarkTab");
        await Until("$t('#tree').innerText.includes('观测手记')","persisted bookmark");
        await Click("#openSettings");await Click("#clearRecords");await Click("#confirmClear");
        await Until("!$t('#home').hidden && !$t('#recentList').children.length","cleared history");
        if(Directory.EnumerateFiles(storage,"reader.json*").Any()|| Directory.EnumerateFiles(Path.Combine(storage,"Search")).Any()) throw new Exception("residual index or state");
        await PrivateMode(storage);
        string work=Path.Combine(output,"TestLibrary-"+Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(work);
        string note=Path.Combine(work,"起始页.md");
        Directory.CreateDirectory(Path.Combine(work,".obsidian"));
        File.WriteAllText(Path.Combine(work,".obsidian","bookmarks.json"),"""{"items":[{"path":"起始页.md"}]}""");
        File.WriteAllText(note,"# 起始页\n\n这份测试笔记只存在于临时目录。");
        await Js("window.dispatchEvent(new CustomEvent('openRoot',{detail:{root:"+JsonSerializer.Serialize(work)+"}}))");
        await Until("!$t('#home').inert && $t('#books [data-book=\"起始页.md\"]')","external shelf");
        await Click("#books [data-book='起始页.md']");
        await Until("$t('#content').innerText.includes('临时目录')","external vault");
        await Js("compatibility.open()");
        await Until("$t('#obsReport aside button:not(:disabled)') && $t('#obsReport main').textContent.includes('可用书签　1')","Obsidian bookmarks");
        await Click("#deskBack");
        File.WriteAllText(note,"# 起始页\n\n外部工具修改，[[第二篇]]。");
        File.WriteAllText(Path.Combine(work,"第二篇.md"),"# 第二篇\n\n第二篇笔记内容。");
        await Until("$t('#content a')?.dataset.path==='第二篇.md' && $t('#content').innerText.includes('外部工具修改')","live refresh and new link");
        await Click("#content a");
        await Until("$t('#content h1')?.textContent==='第二篇' && $t('#backlinks').innerText.includes('起始页')","live backlinks");
        await Click("#bookMark");
        await Until("reader.vault.bookmarks.includes('第二篇.md')","track a bookmark");
        File.Move(Path.Combine(work,"第二篇.md"),Path.Combine(work,"改名后.md"));
        await Until("reader.current?.path==='改名后.md' && reader.vault.bookmarks.includes('改名后.md') && reader.vault.study.activity['改名后.md']","live rename retains annotations and history");
        await Click("#goHome");
        await Until("!$t('#home').hidden","home after test");
        var master=w;
        w=master.OpenPreview(note);
        await w.Started.Task.WaitAsync(TimeSpan.FromSeconds(25));
        await Until("window.reader?.vault?.single && reader.vault.files.length===1 && reader.current?.path==='起始页.md' && document.body.dataset.private==='true'","single-file isolated preview");
        var single=w;
        await Js("window.desktop.newWindow(reader.current.path)");
        for(int i=0;i<100 && Application.Current.Windows.Count==2;i++)await Task.Delay(50);
        w=Application.Current.Windows.OfType<ReaderWindow>().Single(x=>x!=master && x!=single);
        await w.Started.Task.WaitAsync(TimeSpan.FromSeconds(25));
        await Until("window.reader?.vault?.single && reader.vault.files.length===1 && reader.current?.path==='起始页.md'","new window preserves preview isolation");
        w.Close();single.Close();w=master;
        if(samples!=null)await Formats(samples);
        if(w.Errors.Count!=0)throw new Exception("unexpected errors");
        Console.WriteLine("PASS");
    }
}
