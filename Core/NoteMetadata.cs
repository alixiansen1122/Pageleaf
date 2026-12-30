using System.Text.RegularExpressions;

namespace Pageleaf.Core;

internal sealed record IndexedNote(Entry Entry, long Ticks, long Size, string[] Aliases, string[] Targets, string[] Tags){internal byte[] Grams {get;init;}=[];}

// Light extraction for the index. The full Markdown renderer is never needed while scanning.
internal static partial class NoteMetadata
{
    [GeneratedRegex("""`+[^`\n]*`+|\\\[|\[\[(?<wiki>[^\]\n]{1,2048})\]\]|\]\(\s*(?:<(?<url>[^>\n]+)>|(?<url>(?:[^\s()<>]|\([^()\n]*\))+))(?:\s+["'][^)\n]*["'])?\s*\)""")]
    private static partial Regex Links();

    [GeneratedRegex(@"(?:^|[\s(（，,])#([\p{L}\p{N}_/-]{1,128})")]
    private static partial Regex BodyTags();

    internal static IndexedNote Parse(string path, long ticks, long size, string body)
    {
        var aliases = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var targets = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var tags = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        string title = Path.GetFileNameWithoutExtension(path);
        using var reader = new StringReader(body);
        bool yaml = body.StartsWith("---\n", StringComparison.Ordinal) || body.StartsWith("---\r\n", StringComparison.Ordinal);
        if (yaml) reader.ReadLine();
        bool inAliases = false, inTags = false;
        int fence = 0;
        char fenceChar = '\0';
        while (reader.ReadLine() is { } line)
        {
            string s = line.Trim();
            if (yaml)
            {
                if (s == "---" || s == "...") { yaml = false; continue; }
                if (inAliases && s.StartsWith("- ", StringComparison.Ordinal))
                    AddAlias(s[2..]);
                else if (inTags && s.StartsWith("- ", StringComparison.Ordinal))
                    AddTag(s[2..]);
                else if (s.IndexOf(':') is int sep && sep > 0)
                {
                    var key = s[..sep].Trim().ToLowerInvariant();
                    string value = s[(sep + 1)..].Trim();
                    inAliases = key is "aliases" or "alias";
                    inTags = key is "tags" or "tag";
                    if (inTags)
                        foreach (var tag in value.Trim('[',']').Split(',')) AddTag(tag);
                    if (inAliases)
                    {
                        if (value.StartsWith('[') && value.EndsWith(']'))
                            foreach (string alias in value[1..^1].Split(',')) AddAlias(alias);
                        else AddAlias(value);
                    }
                    if (key == "title" && value.Trim(' ', '"', '\'') is { Length: > 0 } display)
                    {
                        title = display;
                        AddAlias(display);
                    }
                }
            }
            if (s.Length >= 3 && s[0] is '`' or '~')
            {
                int n = 1;
                while (n < s.Length && s[n] == s[0]) n++;
                if (n >= 3 && fence == 0) { fence = n; fenceChar = s[0]; continue; }
                if (fence > 0 && s[0] == fenceChar && n >= fence && n == s.Length) { fence = 0; continue; }
            }
            if (fence > 0) continue;
            if (!yaml && tags.Count < 64 && s.Contains('#'))
                foreach (Match tag in BodyTags().Matches(s)) AddTag(tag.Groups[1].Value);
            if (!s.Contains('[')) continue;
            foreach (Match match in Links().Matches(s))
            {
                string target = match.Groups["wiki"].Success ? match.Groups["wiki"].Value : match.Groups["url"].Value;
                int end = target.IndexOfAny(['#', '|']);
                if (end >= 0) target = target[..end].TrimEnd('\\'); // table-safe [[note\|label]]
                target = target.Trim();
                if (target.Length > 0 && !target.Contains(':')) targets.Add(target);
            }
        }
        long modified = new DateTimeOffset(ticks, TimeSpan.Zero).ToUnixTimeMilliseconds();
        return new IndexedNote(new Entry(path, title, modified), ticks, size, aliases.ToArray(), targets.ToArray(), tags.ToArray());

        void AddTag(string value)
        {
            string tag = value.Trim().Trim('"', '\'').TrimStart('#').Trim();
            if (tags.Count < 64 && tag.Length is > 0 and <= 128 && !tag.All(char.IsDigit)) tags.Add(tag);
        }

        void AddAlias(string value)
        {
            string alias = value.Trim().Trim('"', '\'').Trim();
            if (alias.Length > 0) aliases.Add(alias);
        }
    }
}
