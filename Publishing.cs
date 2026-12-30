using System.IO.Compression;
using System.Net;
using System.Text;
using System.Text.Json;
using System.Xml.Linq;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;

namespace Pageleaf;

public sealed partial class ReaderWindow
{
    private string? ChooseExport(string name,string extension)
    {
        var picker=new SaveFileDialog{FileName=string.Concat(name.Where(c=>!Path.GetInvalidFileNameChars().Contains(c))).Trim().TrimEnd('.')+"-"+DateTime.Now.ToString("yyyyMMdd-HHmm"),
            DefaultExt="."+extension,Filter=$"{extension.ToUpperInvariant()}|*.{extension}",
            Title="导出到笔记库之外的新文件",AddToRecent=false,AddExtension=true,CreateTestFile=false};
        if(picker.ShowDialog(this)!=true)return null;
        var path=Path.GetFullPath(picker.FileName);
        if(!path.EndsWith("."+extension,StringComparison.OrdinalIgnoreCase)||Store.ProtectedDestination(path)||
            path.StartsWith(@"\\")||path.AsSpan(2).Contains(':'))throw new IOException("请选择笔记库和应用目录之外的新文件。");
        for(var d=new DirectoryInfo(Path.GetDirectoryName(path)!);d!=null;d=d.Parent)
            if(d.Attributes.HasFlag(FileAttributes.ReparsePoint))throw new IOException("请选择不含联接和符号链接的文件夹。");
        if(File.Exists(path))throw new IOException("为避免覆盖文件，请换一个文件名。");
        return path;
    }

    private async Task<bool> Publish(JsonElement data)
    {
        var ext=ReaderStore.Param(data,"ext");
        if(ext is not ("html" or "epub" or "pdf" or "md" or "csv" or "tsv" or "json" or "svg" or "png" or "graphml"))return false;
        var title=ReaderStore.Param(data,"title");
        var path=ChooseExport(title,ext);
        if(path==null)return false;
        using var output=new MemoryStream();
        if(ext=="pdf"){
            var options=Web.CoreWebView2.Environment.CreatePrintSettings();
            options.ShouldPrintBackgrounds=true;
            using var stream=await Web.CoreWebView2.PrintToPdfStreamAsync(options);
            await stream.CopyToAsync(output);
        }else if(ext=="epub"){
            MakeEpub(output,title,data.GetProperty("chapters"));
        }else{
            var content=ReaderStore.Param(data,"content");
            var bytes=ext=="png"?Convert.FromBase64String(content):Encoding.UTF8.GetBytes((ext=="csv"?"\uFEFF":"")+content);
            output.Write(bytes);
        }
        output.Position=0;
        using var file=new FileStream(path,FileMode.CreateNew,FileAccess.Write,FileShare.None);
        await output.CopyToAsync(file);
        return true;
    }

    internal static void MakeEpub(Stream output,string title,JsonElement chapters)
    {
        using var archive=new ZipArchive(output,ZipArchiveMode.Create,true);
        void Write(string file,string text){
            var entry=archive.CreateEntry(file,file=="mimetype"?CompressionLevel.NoCompression:CompressionLevel.Optimal);
            using var writer=new StreamWriter(entry.Open(),new UTF8Encoding(false));
            writer.Write(text);
        }
        string E(string s)=>WebUtility.HtmlEncode(s);
        Write("mimetype","application/epub+zip");
        Write("META-INF/container.xml","<container version=\"1.0\" xmlns=\"urn:oasis:names:tc:opendocument:xmlns:container\"><rootfiles><rootfile full-path=\"OPS/content.opf\" media-type=\"application/oebps-package+xml\"/></rootfiles></container>");
        const string header="<html xmlns=\"http://www.w3.org/1999/xhtml\" xmlns:epub=\"http://www.idpf.org/2007/ops\" xml:lang=\"zh\"><head>";
        var manifest=new StringBuilder();var spine=new StringBuilder();var links=new StringBuilder();
        int index=0;
        foreach(var chapter in chapters.EnumerateArray()){
            var key="c"+(++index);
            var label=E(ReaderStore.Param(chapter,"name"));
            var body=E(ReaderStore.Param(chapter,"text")).Replace("\r","").Replace("\n","</p><p>");
            Write($"OPS/{key}.xhtml",$"{header}<title>{label}</title></head><body><h1>{label}</h1><p>{body}</p></body></html>");
            manifest.Append($"<item id=\"{key}\" href=\"{key}.xhtml\" media-type=\"application/xhtml+xml\"/>");
            spine.Append($"<itemref idref=\"{key}\"/>");
            links.Append($"<li><a href=\"{key}.xhtml\">{label}</a></li>");
        }
        Write("OPS/nav.xhtml",$"{header}<title>目录</title></head><body><h1>{E(title)}</h1><nav epub:type=\"toc\"><h2>目录</h2><ol>{links}</ol></nav></body></html>");
        Write("OPS/content.opf",$"""
            <package xmlns="http://www.idpf.org/2007/opf" unique-identifier="uid" version="3.0">
            <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">urn:uuid:{Guid.NewGuid()}</dc:identifier>
            <dc:title>{E(title)}</dc:title><dc:language>zh</dc:language><meta property="dcterms:modified">{DateTime.UtcNow:yyyy-MM-ddTHH:mm:ssZ}</meta></metadata>
            <manifest><item id="nav" properties="nav" href="nav.xhtml" media-type="application/xhtml+xml"/>{manifest}</manifest>
            <spine><itemref idref="nav"/>{spine}</spine></package>
            """);
    }
}
