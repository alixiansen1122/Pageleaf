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
    static async Task ReadingTools(){
        await Click("#goHome");
        await Until("!$t('#home').hidden && $t('#books .book-item')","shelf");
        await Shot("shelf");
        foreach(var view in new[]{"list","masonry","grid"}){
            await Click($"#viewChoices [data-view='{view}']");
            await Until($"$t('#books').dataset.view==='{view}' && $t('#books .jacket')",view+" covers");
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
        await Click("#stackToggle");
        await Click("#back");
        await Until("$t('#content h1')?.textContent.includes('夏季大三角') && $t('#content img')?.naturalWidth>0","stack return");
        await Js("window.graph.open('global')");
        await Until("$t('#plGraph[open] #plGraphCanvas') && $t('#plGraphTitle')?.textContent.length>0","knowledge graph");
        await Shot("graph");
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
        await Until("$t('#studyHub[open] [data-mark]') && $t('#studyMain').innerText.includes('晴夜观察记录')","annotation list");
        await Shot("notes");
        await Js("window.study.open('stats')");
        await Until("$t('#studyHub[open] #studyHeatmap')","reading statistics");
        await Shot("stats");
        await Js("window.study.open('review')");
        await Until("$t('#studyReveal')","study card due");
        await Click("#studyReveal");
        await Until("$t('#studyMain [data-rating=good]') && $t('#studyMain').innerText.includes('织女星、牛郎星、天津四')","card answer");
        await Shot("review");
        await Click("#studyMain [data-rating=good]");
        await Until("!$t('#studyMain [data-rating=good]')","card rescheduled");
        await Js("$t('#studyHub').close()");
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
        await Js("(()=>{const n=$t('#content .pdf-type span').firstChild,r=document.createRange();r.setStart(n,0);r.setEnd(n,n.length);const s=getSelection();s.removeAllRanges();s.addRange(r);document.dispatchEvent(new Event('selectionchange'))})()");
        await Until("!$t('#studyToolbar').hidden","PDF annotation toolbar");
        await Click("#studyToolbar [data-color=amber]");
        await Until("reader.vault.study.marks.some(m=>m.page===1)","PDF page anchored annotation");
        await Js("const modeTest=$t('#content select.pl-select');modeTest.value='1';modeTest.dispatchEvent(new Event('change'))");
        await Until("document.querySelectorAll('#content .pdf-sheet').length===2","side-by-side PDF");
        await Js("typeTest('#content .pl-field[type=search]','searchterm');$t('#content .pl-field[type=search]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}))");
        await Until("$t('#content .pl-field[type=number]').value==='2'","PDF text search and page change");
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
    static async Task Run(){
        elapsed.Start();
        string storage=Path.Combine(output,Guid.NewGuid().ToString("N"));
        await StartReader(storage);
        await Until("!$t('#home').hidden","home");
        await Shot("welcome");
        await Click("#openDemo");
        await Until("$t('#content h1')?.textContent.includes('夏季大三角') && $t('#content img')?.naturalWidth>0","note and local image");
        await Until("$t('#backlinks').children.length>=3 && $t('#outline').children.length>1","backlinks and outline");
        await TabsAndWindows();
        await Shot("reader");
        await ReadingTools();
        await Js("window.library.bind('星空图鉴')");
        await Until("document.querySelectorAll('#volume .chapter').length===4","continuous volume");
        await Shot("volume");
        await Js("$t('#volume').close()");
        await Click("#vaultSearch");
        await Js("typeTest('#searchInput','znx')");
        await Until("$t('#results').innerText.includes('织女星')","pinyin initials");
        await Js("typeTest('#searchInput','path:星空图鉴 AND file:织女星')");
        await Until("$t('#results').children.length===1 && $t('#results').innerText.includes('织女星')","field search");
        await Js("$t('#searchBox').close()");
        await Click("#content a[data-path$='织女星.md']");
        await Until("$t('#content h1')?.textContent.includes('织女星')","wiki link");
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
        await Js("$t('#scroller').scrollTop=375");
        await Task.Delay(900);
        Console.WriteLine("progress "+await Js("$t('#scroller').scrollTop"));
        if(w.Errors.Count!=0)throw new Exception("unexpected errors");
        w.Close();
        await StartReader(storage);
        await Until("$t('#content h1')?.textContent.includes('夏季大三角') && $t('#scroller').scrollTop>100 && document.documentElement.dataset.theme==='dark'","reopen position and theme");
        await Click("#bookmarkTab");
        await Until("$t('#tree').innerText.includes('观测手记')","persisted bookmark");
        await Click("#openSettings");await Click("#clearRecords");await Click("#confirmClear");
        await Until("!$t('#home').hidden && !$t('#recentList').children.length","cleared history");
        if(File.Exists(Path.Combine(storage,"reader.json"))|| Directory.EnumerateFiles(Path.Combine(storage,"Search")).Any()) throw new Exception("residual index or state");
        await PrivateMode(storage);
        string work=Path.Combine(output,"TestLibrary-"+Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(work);
        string note=Path.Combine(work,"起始页.md");
        File.WriteAllText(note,"# 起始页\n\n这份测试笔记只存在于临时目录。");
        await Js("window.dispatchEvent(new CustomEvent('openRoot',{detail:{root:"+JsonSerializer.Serialize(work)+"}}))");
        await Until("!$t('#home').inert && $t('#books [data-book=\"起始页.md\"]')","external shelf");
        await Click("#books [data-book='起始页.md']");
        await Until("$t('#content').innerText.includes('临时目录')","external vault");
        File.WriteAllText(note,"# 起始页\n\n外部工具修改，[[第二篇]]。");
        File.WriteAllText(Path.Combine(work,"第二篇.md"),"# 第二篇\n\n第二篇笔记内容。");
        await Until("$t('#content a')?.dataset.path==='第二篇.md' && $t('#content').innerText.includes('外部工具修改')","live refresh and new link");
        await Click("#content a");
        await Until("$t('#content h1')?.textContent==='第二篇' && $t('#backlinks').innerText.includes('起始页')","live backlinks");
        await Click("#goHome");
        await Until("!$t('#home').hidden","home after test");
        if(samples!=null)await Formats(samples);
        if(w.Errors.Count!=0)throw new Exception("unexpected errors");
        Console.WriteLine("PASS");
    }
}
