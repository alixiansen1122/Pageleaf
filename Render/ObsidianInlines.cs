using Markdig.Helpers;
using Markdig.Parsers;
using Markdig.Syntax;
using Markdig.Syntax.Inlines;

namespace Pageleaf.Render;

/// Parse inlines inside the Markdown parser, not by replacing text before parsing:
/// backticks, escaped brackets, and fenced code must remain literal.
internal sealed class ObsidianInlines : InlineParser
{
    public ObsidianInlines() => OpeningCharacters = ['[', '!', '$'];

    public override bool Match(InlineProcessor processor, ref StringSlice slice)
    {
        var start = slice.Start;
        var source = slice.Text.AsSpan(start, Math.Min(slice.End - start + 1, 16384));
        if (source.Length < 3) return false;
        string url, label;
        int length;
        if (source[0] == '$')
        {
            // Single-line math, including expressions next to Chinese characters.
            // Multiline display math is handled by Markdig's math block parser.
            var delimiter = source[1] == '$' ? 2 : 1;
            var end = delimiter;
            while (end < source.Length)
            {
                if (source[end] is '\n' or '\r') return false;
                if (source[end] == '\\') { end += 2; continue; }
                if (source[end] == '$' && (delimiter == 1 ||
                    end + 1 < source.Length && source[end + 1] == '$')) break;
                end++;
            }
            if (end >= source.Length || end == delimiter) return false;
            if (delimiter == 1 && (char.IsWhiteSpace(source[1]) || char.IsWhiteSpace(source[end - 1]))) return false;
            label = source[delimiter..end].Trim().ToString();
            url = delimiter == 1 ? "pageleaf-formula:inline" : "pageleaf-formula:display";
            length = end + delimiter;
        }
        else
        {
            bool embed = source[0] == '!';
            int open = embed ? 3 : 2;
            if (source.Length < open + 3 || !source[(open - 2)..].StartsWith("[[")) return false;
            int end = source[open..].IndexOf("]]");
            if (end < 1) return false;
            var content = source.Slice(open, end);
            if (content.IndexOfAny('\r', '\n', '[') >= 0) return false;
            string body = content.ToString().Replace("\\|", "|");
            int bar = body.IndexOf('|');
            string target = (bar < 0 ? body : body[..bar]).Trim();
            if (target.Length == 0) return false;
            label = bar < 0 ? target : body[(bar + 1)..].Trim();
            if (bar < 0 && target.StartsWith('#')) label = target[1..];
            url = (embed ? "pageleaf-embed:" : "pageleaf-link:") + Uri.EscapeDataString(target);
            length = open + end + 2;
        }

        var link = new LinkInline(url, string.Empty)
        {
            IsClosed = true,
            Span = new SourceSpan(processor.GetSourcePosition(start), processor.GetSourcePosition(start + length - 1))
        };
        link.AppendChild(new LiteralInline(label));
        processor.Inline = link;
        slice.Start += length;
        return true;
    }
}
