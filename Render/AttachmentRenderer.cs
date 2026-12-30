using System.Net;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Pageleaf.Core;

namespace Pageleaf.Render;

/// The browser sees an inert template or an allowlisted media URL. No raw source
/// text is interpreted as HTML, even for note-level diagram and query plugins.
internal static class AttachmentRenderer
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        // Encoded for an HTML text node by Box() after JSON serialization.
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping
    };

    internal static string E(string value) => WebUtility.HtmlEncode(value);

    internal static string Box(string kind, object data, string extra = "")
    {
        string json = JsonSerializer.Serialize(data, Json);
        if (json.Length > 24_000_000) throw new InvalidDataException("预览数据过大，请拆分文档后再试。");
        return $"<section class=\"pl-format\" data-format=\"{kind}\"{extra}><template>{E(json)}</template></section>";
    }

    internal static string Warning(string text) => "<p class=\"pl-warning\">" + E(text) + "</p>";

    internal static string AssetUrl(string path) =>
        "https://assets.pageleaf.invalid/" + string.Join("/", path.Split('/').Select(Uri.EscapeDataString));

    internal static string Document(Vault vault, string path, string anchor)
    {
        string ext = Path.GetExtension(path).ToLowerInvariant();
        if (VaultFiles.IsMedia(path))
        {
            var url = AssetUrl(path);
            if (ext == ".pdf") return Box("pdf", new { url, anchor, path });
            string kind = ext is ".mp4" or ".webm" ? "video" : "audio";
            return $"<section class=\"pl-format\" data-format=\"media\"><{kind} controls controlslist=\"nodownload noremoteplayback\" preload=\"metadata\" src=\"{E(url)}\"></{kind}></section>";
        }
        try
        {
            using var file = vault.OpenDocument(path);
            if (ext is ".xlsx" or ".docx" or ".epub") return PackagedDocument.Render(file, ext);
            if (ext is ".pptx" or ".odt" or ".zip" or ".cbz" or ".xmind")return AdditionalFormats.Archive(file,ext);
            if (ext is ".csv" or ".tsv") return SheetPreview.Csv(file, ext == ".tsv");
            using var reader = new StreamReader(file);
            string text = reader.ReadToEnd();
            return ext switch
            {
                ".base" => QueryView.Bases(vault, text, anchor),
                ".mmd" or ".mermaid" => Box("mermaid", text),
                ".canvas" => Canvas(vault, path, text),
                ".excalidraw" => Drawing(text) ?? Box("excalidraw", new { source = text, compressed = false }),
                _ => AdditionalFormats.Text(ext,text)
            };
        }
        catch (Exception e) when (e is InvalidDataException or IOException or JsonException or System.Xml.XmlException
                                  or UnauthorizedAccessException or FormatException or ArgumentException or OverflowException or InvalidOperationException or NotSupportedException)
        {
            return Warning("无法打开此文档。请检查格式、文件大小或访问权限。 " + e.Message);
        }
    }

    internal static string? Code(Vault vault, string path, string language, string source)
    {
        switch (language.ToLowerInvariant())
        {
            case "mermaid": return Box("mermaid", source);
            case "dataview": return QueryView.Dataview(vault, path, source);
            case "base": return QueryView.Bases(vault, source, "");
            case "dataviewjs":
                return Warning("为保护只读笔记库，未执行 DataviewJS。") + "<pre><code>" + E(source) + "</code></pre>";
            default: return null;
        }
    }

    internal static string? Drawing(string source)
    {
        var m = Regex.Match(source, @"(?im)^[ \t]*\x60{3}(?<kind>compressed-json|json)[ \t]*\r?$");
        if (!m.Success) return null;
        int start = m.Index + m.Length, end = source.IndexOf("\n\x60\x60\x60", start, StringComparison.Ordinal);
        if (end < 0) return null;
        return Box("excalidraw", new { source = source[start..end].Trim(), compressed = m.Groups["kind"].Value.Equals("compressed-json", StringComparison.OrdinalIgnoreCase) });
    }

    private static string Canvas(Vault vault, string path, string text)
    {
        if (JsonNode.Parse(text) is not JsonObject document || document["nodes"] is not JsonArray nodes)
            throw new InvalidDataException("缺少 Canvas 节点列表。");
        if (nodes.Count > 3000 || document["edges"] is JsonArray edges && edges.Count > 6000)
            throw new InvalidDataException("画布节点或连线太多。");
        int previews = 0;
        foreach (var node in nodes.OfType<JsonObject>())
        {
            node.Remove("resolved");
            node.Remove("preview");
            node.Remove("asset");
            if (node["file"] is not JsonValue value || !value.TryGetValue<string>(out var link)) continue;
            var resolved = vault.Resolve(path, link);
            if (resolved == null) continue;
            if (VaultFiles.IsImage(resolved)) node["asset"] = AssetUrl(resolved);
            else
            {
                node["resolved"] = resolved;
                if (VaultFiles.IsNote(resolved) && previews++ < 120)
                {
                    try
                    {
                        var content = vault.Excerpt(resolved, 800).TrimStart('\uFEFF').ReplaceLineEndings("\n");
                        if (content.StartsWith("---\n") && content.IndexOf("\n---", 3, StringComparison.Ordinal) is int end && end >= 0)
                            content = content[(end + 4)..];
                        node["preview"] = content.Trim();
                    }
                    catch (Exception e) when (VaultFiles.Skippable(e)) { /* A moved card still keeps its title. */ }
                }
            }
        }
        return Box("canvas", document);
    }
}
