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
    Console.WriteLine("Formats regression: "+count+" passed.");
}
finally
{
    if (scratch.Name.StartsWith("Pageleaf-Formats-",StringComparison.Ordinal) &&
        Path.TrimEndingDirectorySeparator(Path.GetTempPath()).Equals(scratch.Parent?.FullName,StringComparison.OrdinalIgnoreCase) &&
        !scratch.Attributes.HasFlag(FileAttributes.ReparsePoint))scratch.Delete(true);
}
