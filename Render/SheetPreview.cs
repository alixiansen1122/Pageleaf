using System.Globalization;
using System.Text;
using System.Xml.Linq;

namespace Pageleaf.Render;

/// Read saved values, never calculate workbook formulas or invoke a CSV formula.
internal sealed class SheetPreview
{
    private readonly List<object> _sheets = [];
    private int _cellsLeft = 200_000;
    private int _textLeft = 6_000_000;
    private bool _truncated;

    private bool Add(List<string[]> target, List<string> row)
    {
        if (target.Count >= 20_000 || (_cellsLeft -= row.Count) < 0 || (_textLeft -= row.Sum(x => x.Length)) < 0)
        {
            _truncated = true;
            return false;
        }
        target.Add(row.ToArray());
        return true;
    }
    private string Finish() => _sheets.Count == 0 ? AttachmentRenderer.Warning("没有可读的工作表。")
        : AttachmentRenderer.Box("sheet", new { sheets = _sheets, truncated = _truncated });

    internal static string Csv(Stream stream, bool tsv)
    {
        var preview = new SheetPreview();
        Encoding encoding = Encoding.UTF8;
        byte[] sniff = new byte[Math.Min(stream.Length, 16_384)];
        stream.ReadExactly(sniff);
        stream.Position = 0;
        try
        {
            // A partial UTF-8 sequence at the end of the sample is not an error.
            new UTF8Encoding(false, true).GetDecoder().GetCharCount(sniff, 0, sniff.Length, false);
        }
        catch (DecoderFallbackException)
        {
            encoding = CodePagesEncodingProvider.Instance.GetEncoding(54936) ?? Encoding.UTF8;
        }
        using var input = new StreamReader(stream, encoding, true);
        var rows = new List<string[]>();
        var row = new List<string>();
        var token = new StringBuilder();
        var header = encoding.GetString(sniff).Split('\n')[0];
        char delimiter = tsv ? '\t' : new[] { ',', ';', '\t' }.MaxBy(d => header.Count(ch => ch == d));
        bool quoted = false;
        while (true)
        {
            int value = input.Read();
            if (value < 0 && row.Count == 0 && token.Length == 0) break;
            if (value == '"' && quoted && input.Peek() == '"') { input.Read(); token.Append('"'); continue; }
            if (value == '"' && (quoted || token.Length == 0)) { quoted = !quoted; continue; }
            if (value < 0 || !quoted && (value == delimiter || value == '\n' || value == '\r'))
            {
                if (row.Count < 256) row.Add(token.ToString()); else preview._truncated = true;
                token.Clear();
                if (value == delimiter) continue;
                if (value == '\r' && input.Peek() == '\n') input.Read();
                if (!preview.Add(rows, row) || value < 0) break;
                row.Clear();
            }
            else if (token.Length < 65_536) token.Append((char)value);
            else preview._truncated = true;
        }
        preview._sheets.Add(new { name = tsv ? "TSV" : "CSV", rows });
        return preview.Finish();
    }

    internal static string Xlsx(PackagedDocument package)
    {
        const string workbook = "xl/workbook.xml";
        var info = package.Xml(workbook);
        bool date1904 = info.Descendants().Any(x => x.Name.LocalName == "workbookPr" &&
            (string?)x.Attribute("date1904") is "1" or "true");
        var relations = package.Relationships(workbook);
        var strings = package.OptionalXml("xl/sharedStrings.xml")?.Descendants()
            .Where(x => x.Name.LocalName == "si").Select(SpreadsheetText).ToArray() ?? [];
        var styles = package.OptionalXml("xl/styles.xml");
        var dateStyles = new HashSet<int>();
        var percentStyles = new HashSet<int>();
        if (styles != null)
        {
            var customDates = styles.Descendants().Where(x => x.Name.LocalName == "numFmt" &&
                (x.Attribute("formatCode")?.Value.ToLowerInvariant().IndexOfAny(['y','d']) ?? -1) >= 0)
                .Select(x => (string?)x.Attribute("numFmtId")).ToHashSet();
            int index = 0;
            foreach (var xf in styles.Descendants().FirstOrDefault(x => x.Name.LocalName == "cellXfs")?.Elements() ?? [])
            {
                string? id = (string?)xf.Attribute("numFmtId");
                if (int.TryParse(id, out int code))
                {
                    if (code is >= 14 and <= 22 or >= 27 and <= 36 or >= 45 and <= 47 or >= 50 and <= 58 ||
                        customDates.Contains(id)) dateStyles.Add(index);
                    if (code is 9 or 10) percentStyles.Add(index);
                }
                index++;
            }
        }
        string Display(XElement cell)
        {
            string? type = (string?)cell.Attribute("t");
            string data = cell.Elements().FirstOrDefault(x => x.Name.LocalName == "v")?.Value ?? "";
            if (type == "s") return int.TryParse(data, out var pos) && pos >= 0 && pos < strings.Length ? strings[pos] : "";
            if (type == "inlineStr") return SpreadsheetText(cell);
            if (type == "b") return data == "1" ? "TRUE" : "FALSE";
            if (type is null or "n" && int.TryParse((string?)cell.Attribute("s"), out int style) &&
                double.TryParse(data, NumberStyles.Float, CultureInfo.InvariantCulture, out var num))
            {
                if (dateStyles.Contains(style) && num >= 0 && num < 2_956_000)
                {
                    var dt = DateTime.FromOADate(num + (date1904 ? 1462 : 0));
                    return dt.ToString(num < 1 ? "HH:mm:ss" : num % 1 == 0 ? "yyyy-MM-dd" : "yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture);
                }
                if (percentStyles.Contains(style)) return (100 * num).ToString("0.##", CultureInfo.InvariantCulture) + "%";
            }
            if (data.Length == 0 && cell.Elements().FirstOrDefault(x => x.Name.LocalName == "f") is XElement formula)
                return "=" + formula.Value;
            return data;
        }

        var preview = new SheetPreview();
        foreach (var sheet in info.Descendants().Where(x => x.Name.LocalName == "sheet"))
        {
            if (preview._sheets.Count >= 64 || preview._cellsLeft < 0 || preview._textLeft < 0) { preview._truncated = true; break; }
            var id = sheet.Attributes().FirstOrDefault(a => a.Name.LocalName == "id")?.Value;
            if (id == null || !relations.TryGetValue(id, out var entry)) continue;
            string name = (string?)sheet.Attribute("name") ?? id;
            var rows = new List<string[]>();
            foreach (var row in package.Xml(entry).Descendants().Where(x => x.Name.LocalName == "row"))
            {
                var values = new List<string>();
                foreach (var cell in row.Elements().Where(x => x.Name.LocalName == "c"))
                {
                    int col = 0;
                    foreach (char c in (string?)cell.Attribute("r") ?? "")
                    {
                        if (c is < 'A' or > 'Z' || col > 256) break;
                        col = col * 26 + c - 'A' + 1;
                    }
                    if (col > 256 || values.Count >= 256) { preview._truncated = true; continue; }
                    while (values.Count < col - 1) values.Add("");
                    values.Add(Display(cell));
                }
                if (!preview.Add(rows, values)) break;
            }
            preview._sheets.Add(new { name, rows });
        }
        return preview.Finish();
    }
    private static string SpreadsheetText(XElement cell) =>
        string.Concat(cell.Descendants().Where(x => x.Name.LocalName == "t").Select(x => x.Value));
}
