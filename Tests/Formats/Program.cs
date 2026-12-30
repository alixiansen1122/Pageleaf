using System.Net;
using Pageleaf.Core;
using Pageleaf.Render;

if (args is ["--fixtures", var path])
{
    Samples.Create(Path.GetFullPath(path));
    Console.WriteLine(Path.GetFullPath(path));
    return;
}

var scratch=Directory.CreateTempSubdirectory("Pageleaf-Formats-");
try
{
    var root=Path.Combine(scratch.FullName,"sample");
    var cache=Path.Combine(scratch.FullName,"cache");
    Samples.Create(root);
    int count=0;
    void Check(bool condition,string name)
    {
        if(!condition)throw new InvalidOperationException("FAIL " + name);
        count++;
    }
    using(var vault=new Vault(root,cache,true))
    {
        int preview=vault.Preview(default).Count;
        vault.Index(default);
        var reader=new PageRenderer(vault);
        void Has(string path,params string[] pieces)
        {
            string html=WebUtility.HtmlDecode(reader.Render(path));
            foreach(var piece in pieces) Check(html.Contains(piece),path+" missing "+piece+" in "+html[..Math.Min(html.Length,800)]);
        }
        Check(preview==vault.Files().Count && preview==13,"all preview entries");
        Has("board.canvas","data-format=\"canvas\"","阅读.md","preview");
        Has("drawing.excalidraw","data-format=\"excalidraw\"","星空观察日记");
        Has("example.pdf","data-format=\"pdf\"","https://assets.pageleaf.invalid/example.pdf");
        Has("library.base","data-format=\"base\"","阅读.md","已读","pl-cards");
        Has("diagram.mmd","data-format=\"mermaid\"","选择目标");
        Has("sample.csv","东南,双星","第一行\\n第二行");
        Has("sample.xlsx","观测数据","\"星座\",\"\",\"日期\"","新日程","42");
        Has("sample.docx","<h1>春季大曲线</h1>","<strong>北斗七星</strong>","<table>");
        Has("book.epub","data-format=\"epub\"","初见北斗","data-chapter=\"1\"","再看星河");
        Check(!reader.Render("book.epub").Contains("<script")&&!reader.Render("book.epub").Contains("example.invalid"),"EPUB passive only");
        Has("silence.wav","<audio controls","silence.wav");
        Has("queries.md","pl-query","已读","<ul>","记录天气","未执行 DataviewJS");
        Check(!reader.Render("queries.md").Contains("找到北斗"),"TASK WHERE !completed");
        Has("attachments.md","data-path=\"sample.xlsx\"","page=2","<audio","data-format=\"sheet\"");
        using var file=vault.OpenMedia("silence.wav");
        Check(file.CanSeek&&!file.CanWrite&&file.Length>1000,"seekable read-only media");
        try{using var stream=vault.OpenMedia("阅读.md");Check(false,"media extension check");}catch(UnauthorizedAccessException){}
        Check(vault.Backlinks("sample.docx").Count==1,"document backlink");
        Check(vault.Links().Any(node=>node.Path=="阅读.md" && node.Tags.Contains("观察") && node.Tags.Contains("北极星")),"indexed frontmatter and body tags");
        Check(vault.Links().Any(node=>node.Path=="board.canvas" && node.Targets.Contains("阅读.md")),"canvas graph target");
        Check(vault.Search("双星").Count>0 && !Directory.Exists(cache),"no disk cache in memory mode");
    }
    using(var vault=new Vault(root,cache)){vault.Index(default);vault.Index(default);Check(vault.Search("双星").Count>0,"persistent index");}
    var more=Path.Combine(scratch.FullName,"Documents");Directory.CreateDirectory(more);
    void Text(string name,string text)=>File.WriteAllText(Path.Combine(more,name),text);
    Text("notes.txt","第一章 夜观\n星空散步");
    Text("book.fb2","<FictionBook><body><section><title><p>第一章</p></title><p>冬至</p></section></body></FictionBook>");
    Text("site.html","<p style='color:red' onclick='bad()'>浅水湾</p><script>alert(1)</script><img src='https://example.invalid/a'/>");
    Text("data.json","{\"title\":\"海风\"}");
    Text("graph.svg","<svg xmlns='http://www.w3.org/2000/svg'><script>1</script><circle r='4' onclick='bad()'/></svg>");
    Text("outline.opml","<opml><body><outline text='水星' /></body></opml>");
    Text("code.ipynb","{\"cells\":[{\"cell_type\":\"code\",\"source\":[\"print(1)\"]}]}");
    void Zip(string name,string entry,string text){
        using var archive=System.IO.Compression.ZipFile.Open(Path.Combine(more,name),System.IO.Compression.ZipArchiveMode.Create);
        using var writer=new StreamWriter(archive.CreateEntry(entry).Open());writer.Write(text);
    }
    Zip("draw.xmind","content.json","[{\"rootTopic\":{\"title\":\"林间\"}}]");
    Zip("one.zip","../outside.txt","蓝色星球");
    Zip("office.odt","content.xml","<body><p>段落摘录</p></body>");
    Zip("slide.pptx","ppt/slides/slide1.xml","<sld><p><t>星团</t></p></sld>");
    using(var extra=new Vault(more,cache,true)){
        extra.Index(default);
        Check(extra.Files().Count==11,"additional formats scanned");
        var renderer=new PageRenderer(extra);
        foreach(var (file,expected) in new[]{("draw.xmind","林间"),("one.zip","蓝色星球"),("slide.pptx","星团"),("office.odt","段落摘录"),("code.ipynb","print(1)"),("outline.opml","水星"),("graph.svg","circle"),("data.json","海风"),("site.html","浅水湾"),("book.fb2","冬至"),("notes.txt","星空散步")})
            Check(renderer.Render(file).Contains(expected),"read "+file);
        Check(!File.Exists(Path.Combine(scratch.FullName,"outside.txt")),"archive stays in memory");
        foreach(var name in new[]{"site.html","graph.svg"}){
            var html=renderer.Render(name);
            Check(!html.Contains("onclick")&&!html.Contains("script")&&!html.Contains("example.invalid"),"inert "+name);
        }
        Check(extra.Find("file:notes AND type:txt",new HashSet<string>()).Count==1,"field query");
        Check(extra.Find("type:opml OR type:xmind",new HashSet<string>()).Count==2,"OR query");
        Check(extra.Find("re:星空.*步",new HashSet<string>()).Count==1,"regex query");
        Check(extra.Find("type:txt NOT 星空",new HashSet<string>()).Count==0,"NOT query");
        Check(extra.Find("has:highlight",new HashSet<string>{"book.fb2"}).Single().Path=="book.fb2","highlight query");
    }
    Console.WriteLine("Formats regression: "+count+" passed.");
}
finally
{
    if (scratch.Name.StartsWith("Pageleaf-Formats-",StringComparison.Ordinal) &&
        Path.TrimEndingDirectorySeparator(Path.GetTempPath()).Equals(scratch.Parent?.FullName,StringComparison.OrdinalIgnoreCase) &&
        !scratch.Attributes.HasFlag(FileAttributes.ReparsePoint))scratch.Delete(true);
}
