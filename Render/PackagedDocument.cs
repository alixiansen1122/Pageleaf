using System.IO.Compression;
using System.Net;
using System.Text;
using System.Xml;
using System.Xml.Linq;
using HtmlAgilityPack;
using static Pageleaf.Render.AttachmentRenderer;

namespace Pageleaf.Render;

/// All references are ZIP entry names. No extraction to disk, DTD loading,
/// object activation, Office automation, linked template or network request.
internal sealed class PackagedDocument(ZipArchive archive)
{
    private int _remaining = 72 * 1024 * 1024;
    private int _imageBudget = 12 * 1024 * 1024;
    private const int OutputBudget = 24 * 1024 * 1024;
    internal static string Render(Stream input, string extension)
    {
        using var zip = new ZipArchive(input, ZipArchiveMode.Read);
        if (zip.Entries.Count > 16_384) throw new InvalidDataException("压缩包条目过多。");
        var package = new PackagedDocument(zip);
        return extension switch
        {
            ".xlsx" => SheetPreview.Xlsx(package),
            ".docx" => package.Word(),
            ".epub" => package.Epub(),
            _ => throw new InvalidDataException()
        };
    }

    private byte[] Bytes(string name, int max = 24 * 1024 * 1024)
    {
        var entry = archive.GetEntry(name) ?? throw new InvalidDataException("文档结构不完整。");
        if (entry.Length > Math.Min(_remaining, max)) throw new InvalidDataException("解压后的内容超过预览上限。");
        byte[] data = new byte[(int)entry.Length];
        _remaining -= data.Length;
        using var stream = entry.Open();
        stream.ReadExactly(data);
        return data;
    }

    internal XDocument? OptionalXml(string name) => archive.GetEntry(name) == null ? null : Xml(name);
    internal XDocument Xml(string name)
    {
        using var xml = XmlReader.Create(new MemoryStream(Bytes(name)), new XmlReaderSettings {
            DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null, MaxCharactersInDocument = 24 * 1024 * 1024
        });
        return XDocument.Load(xml);
    }
    private static string Resolve(string from, string target)
    {
        target = Uri.UnescapeDataString(target.Split('#')[0]).Replace('\\','/');
        if (target.Length == 0 || target.Contains(':') || target.StartsWith("//")) return "";
        var parts = target.StartsWith('/') ? [] : from.Split('/').SkipLast(1).ToList();
        foreach (var name in target.Split('/'))
        {
            if (name is "." or "") continue;
            if (name == "..")
            {
                if (parts.Count == 0) return "";
                parts.RemoveAt(parts.Count - 1);
            }
            else parts.Add(name);
        }
        return string.Join("/", parts);
    }

    internal Dictionary<string,string> Relationships(string file)
    {
        string rel = file[..(file.LastIndexOf('/') + 1)] + "_rels/" + Path.GetFileName(file) + ".rels";
        var links = new Dictionary<string,string>();
        foreach (var node in OptionalXml(rel)?.Descendants() ?? [])
            if (node.Name.LocalName == "Relationship" && node.Attribute("Id") is XAttribute id &&
                node.Attribute("Target") is XAttribute target && (string?)node.Attribute("TargetMode") != "External")
                links[id.Value] = Resolve(file, target.Value);
        return links;
    }

    private string Image(string name, string alt = "图片")
    {
        string mime = Path.GetExtension(name).ToLowerInvariant() switch
        {
            ".jpeg" or ".jpg" => "image/jpeg", ".png" => "image/png", ".webp" => "image/webp",
            ".gif" => "image/gif", ".bmp" => "image/bmp", _ => ""
        };
        var entry = archive.GetEntry(name.Length == 0 ? "__missing" : name);
        if (entry == null || mime.Length == 0 || entry.Length > Math.Min(_remaining, _imageBudget))
            return "<span class=\"unresolved\">[" + E(alt) + "]</span>";
        byte[] data = Bytes(name, _imageBudget);
        _imageBudget -= data.Length;
        return $"<img alt=\"{E(alt)}\" loading=\"lazy\" src=\"data:{mime};base64,{Convert.ToBase64String(data)}\">";
    }

    private string Word()
    {
        const string file = "word/document.xml";
        var names = Relationships(file);
        var body = Xml(file).Descendants().FirstOrDefault(x => x.Name.LocalName == "body")
                   ?? throw new InvalidDataException("缺少 Word 正文。");
        var b = new StringBuilder("<div class=\"pl-word\">");
        string? Style(XElement e) => e.Descendants().FirstOrDefault(x => x.Name.LocalName == "pStyle")?
            .Attributes().FirstOrDefault(a => a.Name.LocalName == "val")?.Value.ToLowerInvariant();
        void Write(XElement x, int depth)
        {
            if (depth > 64 || b.Length > OutputBudget) throw new InvalidDataException("文档过大或嵌套过深。");
            string name = x.Name.LocalName;
            switch (name)
            {
                case "del": case "instrText": case "pPr": case "rPr": case "object": case "Fallback": return;
                case "t": b.Append(E(x.Value)); return;
                case "tab": b.Append("&emsp;"); return;
                case "br": case "cr": b.Append("<br>"); return;
                case "blip":
                    string? id = x.Attributes().FirstOrDefault(a => a.Name.LocalName == "embed")?.Value;
                    if (id != null && names.TryGetValue(id, out var image)) b.Append(Image(image));
                    return;
            }
            string wrap = name switch { "tbl" => "table", "tr" => "tr", "tc" => "td", "p" => "p", _ => "" };
            if (name == "p" && Style(x) is string style)
            {
                if (style is "title" or "标题") wrap = "h1";
                else if ((style.StartsWith("heading") || style.StartsWith("标题") || style.Length == 1)
                      && style.Length > 0 && style[^1] is >= '1' and <= '6') wrap = "h" + style[^1];
            }
            var props = name == "r" ? x.Elements().FirstOrDefault(e => e.Name.LocalName == "rPr") : null;
            bool Flag(string key) => props?.Elements().Any(e => e.Name.LocalName == key &&
                e.Attributes().FirstOrDefault(a => a.Name.LocalName == "val")?.Value is not ("0" or "false")) == true;
            bool bold = Flag("b"), italic = Flag("i"), underline = Flag("u");
            if (wrap.Length > 0) b.Append('<').Append(wrap).Append('>');
            if (name == "p" && x.Elements().Where(e => e.Name.LocalName == "pPr").Descendants().Any(e => e.Name.LocalName == "numPr")) b.Append("• ");
            if (bold) b.Append("<strong>");
            if (italic) b.Append("<em>");
            if (underline) b.Append("<u>");
            foreach (var ch in x.Elements()) Write(ch, depth + 1);
            if (underline) b.Append("</u>");
            if (italic) b.Append("</em>");
            if (bold) b.Append("</strong>");
            if (wrap.Length > 0) b.Append("</").Append(wrap).Append('>');
        }
        Write(body, 0);
        return b.Append("</div>").ToString();
    }

    private string Epub()
    {
        var opf = Xml("META-INF/container.xml").Descendants().FirstOrDefault(x => x.Name.LocalName == "rootfile")?
                        .Attribute("full-path")?.Value ?? throw new InvalidDataException("缺少 EPUB 书目。");
        var book = Xml(opf);
        var files = new Dictionary<string,string>();
        foreach (var entry in book.Descendants().Where(x => x.Name.LocalName == "item"))
            if (entry.Attribute("id") is XAttribute id && entry.Attribute("href") is XAttribute src)
                files[id.Value] = Resolve(opf, src.Value);
        var spine = book.Descendants().Where(x => x.Name.LocalName == "itemref").Select(x => (string?)x.Attribute("idref") ?? "")
            .Where(files.ContainsKey).Select(k => files[k]).Where(s => s.Length > 0 && archive.GetEntry(s) != null)
            .Distinct().Take(1200).ToList();
        if (spine.Count == 0) throw new InvalidDataException("电子书缺少章节，或已加密。");
        var b = new StringBuilder("<section class=\"pl-format pl-book\" data-format=\"epub\">");
        for (int i = 0; i < spine.Count; i++)
        {
            string current = spine[i];
            using var text = new StreamReader(new MemoryStream(Bytes(current, 5_000_000)), Encoding.UTF8, true);
            var doc = new HtmlDocument();
            doc.LoadHtml(text.ReadToEnd());
            var root = doc.DocumentNode.SelectSingleNode("//body") ?? doc.DocumentNode;
            string heading = WebUtility.HtmlDecode((root.SelectSingleNode(".//h1|.//h2|.//h3") ??
                doc.DocumentNode.SelectSingleNode("//title"))?.InnerText ?? "").Trim();
            if (heading.Length == 0) heading = "第 " + (i+1) + " 章";
            b.Append("<section class=\"pl-chapter\" data-label=\"").Append(E(heading[..Math.Min(heading.Length,120)])).Append('"');
            if (i > 0) b.Append(" hidden");
            b.Append('>');
            void WriteNode(HtmlNode node, int depth)
            {
                if (depth > 80 || b.Length > OutputBudget) throw new InvalidDataException("电子书过长或章节嵌套过深。");
                if (node.NodeType == HtmlNodeType.Text) { b.Append(E(WebUtility.HtmlDecode(node.InnerText))); return; }
                if (node.NodeType != HtmlNodeType.Element) return;
                string tag = node.Name;
                if (tag is "script" or "style" or "noscript" or "iframe" or "object" or "head" or "form" or "embed") return;
                string Attr(string key) => WebUtility.HtmlDecode(node.GetAttributeValue(key, ""));
                if (tag is "img" or "image")
                {
                    string src = tag == "img" ? Attr("src") : Attr("xlink:href");
                    b.Append(Image(Resolve(current, src), Attr("alt")));
                    return;
                }
                if (tag is "hr" or "br") { b.Append('<').Append(tag).Append('>'); return; }
                string attrs = "";
                if (tag == "a")
                {
                    string href = Attr("href");
                    string[] target = href.Split('#', 2);
                    int ix = target[0].Length == 0 ? i : spine.IndexOf(Resolve(current, target[0]));
                    if (ix >= 0)
                        attrs = $" href=\"#\" data-chapter=\"{ix}\" data-dest=\"{E(target.Length == 2 ? Uri.UnescapeDataString(target[1]) : "")}\"";
                    else tag = "span";
                }
                if (tag is not ("h1" or "h2" or "h3" or "h4" or "h5" or "h6" or "a" or "p" or "ul" or "ol"
                    or "div" or "li" or "strong" or "em" or "i" or "b" or "ruby" or "rt" or "blockquote" or "pre"
                    or "code" or "table" or "tr" or "th" or "td" or "span" or "sup" or "sub" or "figure" or "figcaption"))
                    tag = "div";
                if (Attr("id") is { Length: > 0 and < 512 } bookmark) attrs += " data-bookmark=\"" + E(bookmark) + "\"";
                b.Append('<').Append(tag).Append(attrs).Append('>');
                foreach (var ch in node.ChildNodes) WriteNode(ch, depth+1);
                b.Append("</").Append(tag).Append('>');
            }
            foreach (var child in root.ChildNodes) WriteNode(child, 0);
            b.Append("</section>");
        }
        return b.Append("</section>").ToString();
    }
}
