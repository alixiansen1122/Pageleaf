using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using HtmlAgilityPack;
using Markdig;
using Markdig.Extensions.Mathematics;
using Pageleaf.Core;

namespace Pageleaf.Render;

/// Converts local notes to a passive HTML fragment. Neither source HTML nor an
/// arbitrary element/attribute from the Markdown pipeline is passed to WebView.
public sealed class PageRenderer(Vault vault)
{
    private static readonly MarkdownPipeline Pipeline = MakePipeline();
    private static readonly Regex Label = new(@"(?<![\p{L}\p{N}_/#])#[\p{L}\p{N}_-]+(?:/[\p{L}\p{N}_-]+)*", RegexOptions.Compiled);
    private static readonly Regex Callout = new(@"^\s*\[!([a-zA-Z][a-zA-Z0-9_-]{0,48})\]([-+]?)[ \t]*", RegexOptions.Compiled);
    private static readonly Regex BlockName = new(@"(?:^|\s)\^([a-zA-Z0-9-]+)\s*$", RegexOptions.Compiled);
    private static readonly Regex Dimensions = new(@"^(\d{1,4})(?:\s*[xX×]\s*(\d{1,4}))?$", RegexOptions.Compiled);
    private static readonly Regex EndProperties = new(@"(?m)^(?:---|\.\.\.)[ \t]*$", RegexOptions.Compiled);
    private static readonly HashSet<string> Containers = new(StringComparer.Ordinal)
    {
        "p", "h1", "h2", "h3", "h4", "h5", "h6", "strong", "em", "del", "s", "u", "ins",
        "small", "b", "i", "sup", "sub", "mark", "ol", "ul", "li", "table", "thead", "tr",
        "th", "td", "tbody", "tfoot", "caption", "blockquote", "div", "section", "span",
        "dl", "dt", "dd", "abbr", "pre", "code", "kbd"
    };
    private static readonly HashSet<string> Images = new(StringComparer.OrdinalIgnoreCase)
    {
        ".jpg", ".jpeg", ".png", ".gif", ".webp", ".avif", ".bmp"
    };
    private static readonly Dictionary<string,string> Titles = new(StringComparer.OrdinalIgnoreCase)
    {
        ["note"]="笔记", ["tip"]="提示", ["info"]="信息", ["warning"]="注意", ["caution"]="注意",
        ["danger"]="危险", ["bug"]="问题", ["question"]="疑问", ["example"]="示例", ["quote"]="引用",
        ["success"]="成功", ["failure"]="失败", ["abstract"]="摘要", ["summary"]="摘要",
        ["todo"]="待办", ["important"]="重要", ["faq"]="常见问题"
    };

    private static MarkdownPipeline MakePipeline()
    {
        var builder = new MarkdownPipelineBuilder()
            .UsePipeTables().UseTaskLists().UseFootnotes().UseMathematics()
            .UseAutoLinks().UseEmphasisExtras().UseSoftlineBreakAsHardlineBreak().DisableHtml();
        // Register the fallback explicitly so UseMathematics does not insert it
        // ahead of our CJK-aware parser or treat same-line $$...$$ as inline.
        builder.InlineParsers.Insert(0, new MathInlineParser());
        builder.InlineParsers.Insert(0, new ObsidianInlines());
        return builder.Build();
    }

    public string Render(string path) => new Page(vault).Note(path, "");
    private static string Escape(string? text) => WebUtility.HtmlEncode(text ?? "");
    private static string Decode(string? text) => WebUtility.HtmlDecode(text ?? "");
    private static string Attr(HtmlNode node, string key) => Decode(node.GetAttributeValue(key, ""));
    private static string Message(string text) => "<span class=\"unresolved\">" + Escape(text) + "</span>";
    private static bool Heading(HtmlNode node) => node.Name.Length == 2 && node.Name[0] == 'h' && node.Name[1] is >= '1' and <= '6';
    private static string Plain(HtmlNode node) => Decode(node.InnerText).Trim();

    // Only parse the human-readable properties used by a reader. This is NOT
    // a YAML object deserializer: tags, anchors and unknown data remain text.
    private static string Properties(ref string text)
    {
        if (!text.StartsWith("---\n", StringComparison.Ordinal)) return "";
        var delimiter = EndProperties.Match(text, 4);
        if (!delimiter.Success) return "";
        int end = delimiter.Index - 1;
        string raw = text[3..end].Trim();
        text = text[(delimiter.Index + delimiter.Length)..].TrimStart('\n');
        if (raw.Length == 0) return "";
        var fields = new List<(string Key, List<string> Values)>();
        foreach (string line in raw.Split('\n'))
        {
            string value = line.Trim();
            if (value.Length == 0) continue;
            int split = value.IndexOf(':');
            bool item = value.StartsWith("- ", StringComparison.Ordinal);
            if (!item && split > 0 && !char.IsWhiteSpace(line[0]))
            {
                fields.Add((value[..split].Trim(), []));
                value = value[(split + 1)..].Trim();
            }
            if (fields.Count == 0) fields.Add(("属性", []));
            if (item) value = value[2..].Trim();
            if (value.Length > 0) fields[^1].Values.Add(value);
        }
        var result = new StringBuilder("<details class=\"frontmatter\"><summary>笔记属性</summary><dl>");
        foreach (var (key, values) in fields)
        {
            result.Append("<dt>").Append(Escape(key)).Append("</dt><dd>");
            if (key.Equals("tags", StringComparison.OrdinalIgnoreCase) || key.Equals("tag", StringComparison.OrdinalIgnoreCase))
            {
                var tags = values.SelectMany(v => v.Trim('[', ']').Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries));
                foreach (string tag in tags)
                    result.Append("<span class=\"tag\">#").Append(Escape(tag.Trim('\'', '"').TrimStart('#'))).Append("</span> ");
            }
            else result.Append(Escape(string.Join(" · ", values)));
            result.Append("</dd>");
        }
        return result.Append("</dl></details>").ToString();
    }

    private sealed class Page(Vault library)
    {
        private readonly HashSet<string> chain = new(StringComparer.OrdinalIgnoreCase);
        private readonly Dictionary<(string, string), string?> targets = new();
        private int remainingEmbeds = 36;
        private int remainingCharacters = 1_500_000;

        public string Note(string path, string anchor)
        {
            if (chain.Count != 0 && (chain.Count >= 5 || remainingEmbeds-- <= 0 || remainingCharacters <= 0))
                return Message("嵌入已达上限，点击标题单独打开");
            // A different section of the current note can safely be embedded.
            string key = path + '\0' + anchor;
            if (!chain.Add(key)) return Message("此处存在循环嵌入");
            try
            {
                if (!VaultFiles.IsNote(path))
                    return AttachmentRenderer.Document(library, path, anchor);
                string source = library.Read(path).ReplaceLineEndings("\n").TrimStart('\uFEFF');
                if (chain.Count > 1 && (remainingCharacters -= source.Length) < 0)
                    return Message("嵌入过长，点击标题单独打开");
                string properties = Properties(ref source);
                if ((path.EndsWith(".excalidraw.md", StringComparison.OrdinalIgnoreCase) ||
                    source.Contains("## Drawing", StringComparison.OrdinalIgnoreCase) &&
                    source.Contains("Excalidraw", StringComparison.OrdinalIgnoreCase)) &&
                    AttachmentRenderer.Drawing(source) is string drawing)
                    return properties + drawing;
                var doc = new HtmlDocument();
                doc.LoadHtml(Markdown.ToHtml(source, Pipeline));
                var parts = doc.DocumentNode.ChildNodes.AsEnumerable();
                if (anchor.Length > 0)
                {
                    if (anchor.StartsWith('^'))
                    {
                        var block = doc.DocumentNode.Descendants().FirstOrDefault(n =>
                            n.Name is "p" or "li" && BlockName.Match(Plain(n)).Groups[1].Value == anchor[1..]);
                        if (block is null) return Message("找不到引用块 " + anchor);
                        parts = [block];
                    }
                    else
                    {
                        var first = parts.FirstOrDefault(n => Heading(n) && Plain(n).Equals(anchor, StringComparison.OrdinalIgnoreCase));
                        if (first is null) return Message("找不到章节 " + anchor);
                        parts = parts.SkipWhile(n => n != first).TakeWhile(n => n == first || !Heading(n) || n.Name[1] > first.Name[1]);
                    }
                }
                var result = new StringBuilder(chain.Count == 1 ? properties : "");
                foreach (var node in parts) Write(result, path, node, 0);
                return result.ToString();
            }
            catch (Exception e) when (chain.Count > 1 && e is IOException or UnauthorizedAccessException or ArgumentException or InvalidDataException)
            {
                return Message("暂时无法读取这篇笔记");
            }
            finally { chain.Remove(key); }
        }

        private void Write(StringBuilder b, string path, HtmlNode n, int depth)
        {
            if (depth > 96) { b.Append(Message("嵌套层数过多")); return; }
            string name = n.Name;
            if (n.NodeType == HtmlNodeType.Text)
            {
                string text = Decode(((HtmlTextNode)n).Text);
                if (n.NextSibling is null && n.ParentNode.Name is "p" or "li")
                {
                    var block = BlockName.Match(text);
                    if (block.Success)
                    {
                        b.Append(Escape(text[..block.Index])).Append("<span data-block=\"")
                         .Append(block.Groups[1].Value).Append("\"></span>");
                        return;
                    }
                }
                if (!text.Contains('#')) { b.Append(Escape(text)); return; }
                int offset = 0;
                foreach (Match m in Label.Matches(text))
                {
                    b.Append(Escape(text[offset..m.Index])).Append("<span class=\"tag\">")
                     .Append(Escape(m.Value)).Append("</span>");
                    offset = m.Index + m.Length;
                }
                b.Append(Escape(text[offset..]));
                return;
            }
            if (n.NodeType != HtmlNodeType.Element) return;
            if (name is "hr" or "br") { b.Append('<').Append(name).Append('>'); return; }
            if (name == "input" && Attr(n,"type") == "checkbox")
            {
                b.Append("<input type=\"checkbox\" disabled");
                if (n.Attributes.Contains("checked")) b.Append(" checked");
                b.Append('>');
                return;
            }
            if (name == "blockquote" && WriteCallout(b, path, n, depth)) return;
            if (name == "pre" && n.ChildNodes.FirstOrDefault(c => c.Name == "code") is HtmlNode code &&
                Attr(code, "class").StartsWith("language-", StringComparison.OrdinalIgnoreCase) &&
                AttachmentRenderer.Code(library, path, Attr(code,"class")[9..], Decode(code.InnerText)) is string attachment)
            {
                b.Append(attachment);
                return;
            }
            if (name is "img" or "a") { WriteLink(b, path, n, depth); return; }
            if (!Containers.Contains(name)) { b.Append(Escape(n.InnerText)); return; }

            string cls = Attr(n, "class");
            if (cls.Split(' ').Contains("math"))
            {
                string math = Plain(n);
                if ((math.StartsWith(@"\(") && math.EndsWith(@"\)")) || (math.StartsWith(@"\[") && math.EndsWith(@"\]")))
                    math = math[2..^2].Trim();
                Formula(b, math, name == "div");
                return;
            }

            // HTML parsers implicitly close <p> before <section>. Use a neutral
            // wrapper for paragraphs with a transclusion to avoid ghost spacing.
            if (name == "p" && n.ChildNodes.Any(c => c.Name == "a" &&
                Attr(c, "href").StartsWith("pageleaf-embed:", StringComparison.Ordinal))) name = "div";
            b.Append('<').Append(name);
            if (Regex.IsMatch(cls, @"^(?:language-[a-zA-Z0-9_+.#-]{1,80}|footnotes?|footnote-ref|footnote-back-ref|task-list(?:-item)?)$"))
                b.Append(" class=\"").Append(Escape(cls)).Append('"');
            if (name == "ol" && int.TryParse(Attr(n, "start"), out int start)) b.Append(" start=\"").Append(start).Append('"');
            if (name is "td" or "th")
            {
                var align = Attr(n, "style").Replace(" ", "").TrimEnd(';');
                if (align is "text-align:center" or "text-align:right" or "text-align:left") b.Append(" style=\"").Append(align).Append('"');
            }
            CopyFootnoteId(b, n);
            b.Append('>');
            if (name == "code") b.Append(Escape(Decode(n.InnerText)));
            else foreach (var child in n.ChildNodes) Write(b, path, child, depth + 1);
            b.Append("</").Append(name).Append('>');
        }

        private static void CopyFootnoteId(StringBuilder b, HtmlNode node)
        {
            string id = Attr(node,"id");
            if (id.StartsWith("fn", StringComparison.Ordinal) && id.Length < 256)
                b.Append(" id=\"").Append(Escape(id)).Append('"');
        }

        private static void Formula(StringBuilder b, string tex, bool display)
        {
            b.Append(display ? "<span class=\"math block math-display\">" : "<span class=\"math inline math-inline\">")
             .Append(Escape(tex)).Append("</span>");
        }

        private bool WriteCallout(StringBuilder b, string path, HtmlNode quote, int depth)
        {
            var p = quote.ChildNodes.FirstOrDefault(x => x.Name == "p");
            if (p?.FirstChild is not HtmlTextNode text || quote.ChildNodes.FirstOrDefault(x => x.NodeType == HtmlNodeType.Element) != p) return false;
            string lead = Decode(text.Text);
            var m = Callout.Match(lead);
            if (!m.Success) return false;
            var type = m.Groups[1].Value.ToLowerInvariant();
            string fold = m.Groups[2].Value;
            bool collapsible = fold.Length > 0;
            b.Append(collapsible ? "<details" : "<aside").Append(" class=\"callout\" data-type=\"").Append(type).Append('"');
            if (fold == "+") b.Append(" open");
            b.Append(collapsible ? "><summary class=\"callout-title\">" : "><div class=\"callout-title\">");
            string title = lead[m.Length..].Trim();
            var next = text.NextSibling;
            if (title.Length == 0 && (next is null || next.Name == "br"))
                title = Titles.GetValueOrDefault(type, type);
            b.Append(Escape(title));
            while (next != null && next.Name != "br")
            {
                Write(b, path, next, depth + 1);
                next = next.NextSibling;
            }
            b.Append(collapsible ? "</summary>" : "</div>").Append("<div class=\"callout-body\">");
            if (next != null)
            {
                b.Append("<p>");
                for (next = next.NextSibling; next != null; next = next.NextSibling)
                    Write(b, path, next, depth + 1);
                b.Append("</p>");
            }
            for (next = p.NextSibling; next != null; next = next.NextSibling)
                Write(b, path, next, depth + 1);
            b.Append(collapsible ? "</div></details>" : "</div></aside>");
            return true;
        }

        private void WriteLink(StringBuilder b, string path, HtmlNode node, int depth)
        {
            bool picture = node.Name == "img";
            string dest = Attr(node, picture ? "src" : "href").Trim();
            string label = picture ? Attr(node, "alt") : Plain(node);
            if (dest.StartsWith("pageleaf-formula:", StringComparison.Ordinal))
            {
                Formula(b, label, dest == "pageleaf-formula:display");
                return;
            }
            bool wiki = dest.StartsWith("pageleaf-link:", StringComparison.Ordinal);
            bool embed = dest.StartsWith("pageleaf-embed:", StringComparison.Ordinal);
            if (wiki || embed) dest = Uri.UnescapeDataString(dest[(dest.IndexOf(':') + 1)..]);
            else if (Uri.TryCreate(dest, UriKind.Absolute, out var uri) && uri.Scheme is "https" or "http")
            {
                if (picture) { b.Append(Message("远程图片已阻止" + (label.Length > 0 ? " · " + label : ""))); return; }
                b.Append("<a href=\"#\" data-url=\"").Append(Escape(uri.AbsoluteUri)).Append("\">");
                foreach (var child in node.ChildNodes) Write(b, path, child, depth + 1);
                b.Append("</a>");
                return;
            }

            if(!picture&&dest.StartsWith("obsidian://open?",StringComparison.OrdinalIgnoreCase)){
                var args=System.Web.HttpUtility.ParseQueryString(dest[(dest.IndexOf('?')+1)..]);
                string? file=args["file"];
                if(string.IsNullOrEmpty(file)||args["vault"] is string vaultName&&
                    !Path.GetFileName(library.Root).Equals(vaultName,StringComparison.OrdinalIgnoreCase)){
                    b.Append(Message("请在对应笔记库打开此链接"));return;
                }
                dest=file;
            }
            int separator = dest.IndexOf('#');
            string target = separator < 0 ? dest : dest[..separator];
            string fragment = separator < 0 ? "" : dest[(separator + 1)..];
            // Vault.Resolve decodes a URL-encoded file name. Decode the anchor
            // separately so a literal "%20" in a filename survives resolution.
            if (!wiki && !embed) fragment = Uri.UnescapeDataString(fragment);
            if (target.Contains(':') || target.StartsWith("//") || target.StartsWith(@"\\") ||
                target.Length > 4096 || target.Any(char.IsControl))
            {
                b.Append(Message(label.Length == 0 ? "链接已阻止" : label));
                return;
            }
            string? result = path;
            if (target.Length != 0 && !targets.TryGetValue((path, target), out result))
            {
                result = library.Resolve(path, target);
                targets[(path, target)] = result;
            }
            if (result is null)
            {
                var choices = library.Candidates(path, target).Where(VaultFiles.IsDocument).Take(100).ToArray();
                if (choices.Length > 1)
                    b.Append("<span class=\"ambiguous\" role=\"button\" tabindex=\"0\" data-choices=\"")
                     .Append(Escape(JsonSerializer.Serialize(choices))).Append("\" data-anchor=\"").Append(Escape(fragment))
                     .Append("\">").Append(Escape(label)).Append("</span>");
                else b.Append(Message(label.Length > 0 ? label : dest));
                return;
            }

            string ext = Path.GetExtension(result);
            if (Images.Contains(ext) && (picture || embed))
            {
                string url = string.Join("/", result.Split('/').Select(Uri.EscapeDataString));
                Match sizes = Dimensions.Match(label);
                b.Append("<img loading=\"lazy\" src=\"https://assets.pageleaf.invalid/").Append(url)
                 .Append("\" alt=\"").Append(Escape(sizes.Success ? Path.GetFileName(result) : label)).Append('"');
                if (sizes.Success)
                {
                    b.Append(" width=\"").Append(sizes.Groups[1].Value).Append('"');
                    if (sizes.Groups[2].Success) b.Append(" height=\"").Append(sizes.Groups[2].Value).Append('"');
                }
                b.Append('>');
                return;
            }
            if (!VaultFiles.IsDocument(result))
            {
                b.Append(Message("附件 · " + Path.GetFileName(result)));
                return;
            }
            if (embed || picture) b.Append("<section class=\"embed\"><div class=\"embed-title\">");
            b.Append("<a href=\"#\" data-path=\"").Append(Escape(result)).Append("\" data-anchor=\"").Append(Escape(fragment)).Append('"');
            CopyFootnoteId(b, node);
            b.Append('>');
            if (label.Length == 0) b.Append(Escape(Path.GetFileNameWithoutExtension(result)));
            else if (wiki || embed || picture) b.Append(Escape(label));
            else foreach (var child in node.ChildNodes) Write(b, path, child, depth + 1);
            b.Append("</a>");
            if (embed || picture)
                b.Append("</div><div class=\"embed-content\">").Append(Note(result, fragment)).Append("</div></section>");
        }
    }
}
