using System.IO.Compression;
using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;
using HtmlAgilityPack;
using static Pageleaf.Render.AttachmentRenderer;

namespace Pageleaf.Render;

internal static class AdditionalFormats
{
    internal static string Text(string ext,string text)
    {
        if(text.Length>8_000_000)throw new InvalidDataException("预览文本超过 800 万字符。");
        if(ext is ".txt" or ".bib" or ".ris"){
            var b=new StringBuilder("<section class=\"pl-text\">");
            foreach(var line in text.Split('\n').Take(100000)){
                var part=line.TrimEnd();
                if(part.Length==0)continue;
                var tag=part.Length<75&&Regex.IsMatch(part,@"^(第[一二三四五六七八九十百千万\d]+[卷章篇节]|Chapter\s+\d+|@[\w]+\{|TY  - )")?"h2":"p";
                b.Append($"<{tag}>{E(part)}</{tag}>");
            }
            return b.Append("</section>").ToString();
        }
        if(ext is ".html" or ".htm"){
            var doc=new HtmlDocument();doc.LoadHtml(text);
            var body=doc.DocumentNode.SelectSingleNode("//body")??doc.DocumentNode;
            var b=new StringBuilder();
            void Write(HtmlNode n,int level){
                if(level>50||b.Length>12000000)return;
                if(n.NodeType==HtmlNodeType.Text){b.Append(E(HtmlEntity.DeEntitize(n.InnerText)));return;}
                string tag=n.Name.ToLowerInvariant();
                if(tag is "script" or "style" or "noscript" or "template" or "link" or "iframe" or "object" or "svg" or "head" or "form")return;
                if(tag is "br" or "hr"){b.Append($"<{tag}>");return;}
                bool keep=tag is "h1" or "h2" or "h3" or "h4" or "h5" or "p" or "ol" or "ul" or "li" or "b" or "strong" or "blockquote" or "em" or "div" or "table" or "tr" or "th" or "td" or "pre" or "code";
                if(keep)b.Append($"<{tag}>");
                foreach(var child in n.ChildNodes)Write(child,level+1);
                if(keep)b.Append($"</{tag}>");
            }
            Write(body,0);return b.ToString();
        }
        if(ext is ".ipynb" or ".json"){
            using var doc=JsonDocument.Parse(text);
            if(ext==".json")return Pre(JsonSerializer.Serialize(doc.RootElement,new JsonSerializerOptions{WriteIndented=true,Encoder=System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping}));
            if(!doc.RootElement.TryGetProperty("cells",out var cells))return Warning("没有可预览的单元格。");
            var b=new StringBuilder();
            foreach(var cell in cells.EnumerateArray().Take(2000)){
                if(!cell.TryGetProperty("source",out var source))continue;
                var lines=source.ValueKind==JsonValueKind.Array?string.Concat(source.EnumerateArray().Select(x=>x.ToString())):source.ToString();
                b.Append(cell.TryGetProperty("cell_type",out var t)&&t.ToString()=="markdown"?"<p class=\"pl-text\">"+E(lines)+"</p>":Pre(lines));
            }
            return b.ToString();
        }
        if(ext is ".fb2" or ".opml" or ".mm" or ".drawio" or ".svg"){
            using var xml=XmlReader.Create(new StringReader(text),new XmlReaderSettings{DtdProcessing=DtdProcessing.Prohibit,XmlResolver=null,MaxCharactersInDocument=8_000_000});
            var doc=XDocument.Load(xml);
            if(ext==".svg"){
                var allowed=new HashSet<string>{"svg","g","circle","ellipse","rect","line","polygon","polyline","path","title","desc","text","tspan","defs","linearGradient","radialGradient","stop","clipPath"};
                var attrs=new HashSet<string>{"width","height","viewBox","preserveAspectRatio","r","x","y","x1","x2","y1","y2","cx","cy","rx","ry","d","fill","fill-rule","stroke","stroke-linecap","stroke-linejoin","stroke-width","opacity","transform","points","font-family","font-size","font-weight","text-anchor","offset","stop-color"};
                if(doc.Root?.Name.LocalName!="svg")return Warning("不是有效的 SVG。");
                var safe=new StringBuilder();
                void Write(XElement node,int level){
                    if(!allowed.Contains(node.Name.LocalName)||level>40)return;
                    safe.Append('<').Append(node.Name.LocalName);
                    foreach(var a in node.Attributes())
                        if(attrs.Contains(a.Name.LocalName)&&!a.Value.Contains("url",StringComparison.OrdinalIgnoreCase)&&!a.Value.Contains('\\'))
                            safe.Append(' ').Append(a.Name.LocalName).Append("=\"").Append(E(a.Value)).Append('"');
                    safe.Append('>');
                    foreach(var n in node.Nodes())if(n is XElement c)Write(c,level+1);else if(n is XText t)safe.Append(E(t.Value));
                    safe.Append("</").Append(node.Name.LocalName).Append('>');
                }
                Write(doc.Root,0);return safe.ToString();
            }
            var b=new StringBuilder();
            foreach(var node in doc.Descendants().Take(50000)){
                string name=node.Name.LocalName;
                if(ext==".fb2"){
                    if(name is "p" or "subtitle" or "book-title" or "v"){
                        var tag=name is "subtitle" or "book-title"||node.Parent?.Name.LocalName=="title"?"h2":"p";
                        b.Append($"<{tag}>{E(node.Value)}</{tag}>");
                    }
                }else if(name is "outline" or "node" or "mxCell" or "diagram"){
                    var label=node.Attribute("text")??node.Attribute("TEXT")??node.Attribute("value")??node.Attribute("name");
                    if(label!=null)b.Append("<p>"+string.Concat(Enumerable.Repeat("　",node.Ancestors().Take(10).Count()))+"• "+E(label.Value)+"</p>");
                }
                if(b.Length>10_000_000)throw new InvalidDataException();
            }
            return b.Length==0?Pre(text):b.ToString();
        }
        return Pre(text);
    }
    private static string Pre(string body)=>"<pre class=\"pl-text\"><code>"+E(body)+"</code></pre>";

    internal static string Archive(Stream file,string ext)
    {
        using var zip=new ZipArchive(file,ZipArchiveMode.Read);
        if(zip.Entries.Count>16384)throw new InvalidDataException("条目过多。");
        var output=new StringBuilder();
        int remaining=36*1024*1024;
        byte[] Read(ZipArchiveEntry e){
            if(e.Length>Math.Min(remaining,12*1024*1024))throw new InvalidDataException("已超过解压预览上限。");
            var bytes=new byte[(int)e.Length];remaining-=bytes.Length;
            using var stream=e.Open();stream.ReadExactly(bytes);return bytes;
        }
        if(ext==".xmind"&&zip.GetEntry("content.json") is { } json){
            using var tree=JsonDocument.Parse(Read(json));
            void Branch(JsonElement n,int depth){
                if(depth>36)return;
                if(n.TryGetProperty("title",out var title))output.Append("<li>"+E(title.ToString()));
                if(n.TryGetProperty("children",out var children)&&children.TryGetProperty("attached",out var linked)){
                    output.Append("<ul>");
                    foreach(var child in linked.EnumerateArray())Branch(child,depth+1);
                    output.Append("</ul>");
                }
                output.Append("</li>");
            }
            foreach(var page in tree.RootElement.EnumerateArray())if(page.TryGetProperty("rootTopic",out var root)){
                output.Append("<ul>");Branch(root,0);output.Append("</ul>");
            }
            return output.ToString();
        }
        if(ext is ".pptx" or ".odt" or ".xmind"){
            var pages=ext==".pptx"?zip.Entries.Where(e=>Regex.IsMatch(e.FullName,@"^ppt/slides/slide\d+\.xml$")).OrderBy(e=>e.FullName.Length).ThenBy(e=>e.FullName,StringComparer.Ordinal):zip.Entries.Where(e=>e.FullName=="content.xml");
            int number=0;
            foreach(var entry in pages){
                using var reader=XmlReader.Create(new MemoryStream(Read(entry)),new XmlReaderSettings{DtdProcessing=DtdProcessing.Prohibit,XmlResolver=null,MaxCharactersInDocument=12*1024*1024});
                var xml=XDocument.Load(reader);
                if(ext==".pptx")output.Append("<h2>幻灯片 "+(++number)+"</h2>");
                foreach(var n in xml.Descendants().Where(e=>e.Name.LocalName is "p" or "h" or "title")){
                    var tag=n.Name.LocalName=="h"?"h2":"p";
                    output.Append($"<{tag}>{E(n.Value)}</{tag}>");
                    if(output.Length>12_000_000)throw new InvalidDataException();
                }
            }
            return output.Length==0?Warning("未找到可读正文。"):output.ToString();
        }
        int images=0;
        foreach(var entry in zip.Entries.OrderBy(e=>e.FullName,StringComparer.OrdinalIgnoreCase)){
            string name=entry.FullName,t=Path.GetExtension(name).ToLowerInvariant();
            if(entry.Name.Length==0||name.StartsWith("__MACOSX/"))continue;
            bool image=t is ".png" or ".jpg" or ".jpeg" or ".webp" or ".gif";
            if(ext==".cbz"&&!image)continue;
            if(entry.Length>remaining||entry.Length>12*1024*1024||output.Length>20000000){output.Append(Warning("以下内容已超出预览上限。"));break;}
            if(image){
                var mime=t is ".jpg" or ".jpeg"?"jpeg":t.TrimStart('.');
                output.Append($"<figure><img loading=\"lazy\" alt=\"{E(name)}\" src=\"data:image/{mime};base64,{Convert.ToBase64String(Read(entry))}\"><figcaption>{++images}　{E(name)}</figcaption></figure>");
            }else if(t is ".md" or ".txt" or ".json" or ".yaml" or ".csv" or ".xml" or ".tex"){
                output.Append("<details><summary>"+E(name)+"</summary>"+Pre(Encoding.UTF8.GetString(Read(entry)))+"</details>");
            }else output.Append("<p>"+E(name)+" · "+entry.Length+" B</p>");
        }
        return output.ToString();
    }
}
