using System.IO.Compression;
using System.Text;

internal static class Samples
{
    // Synthetic inputs only. Do not accept an existing folder as a destination.
    internal static void Create(string root)
    {
        if (Directory.Exists(root)) throw new IOException("请选择一个新的样例目录。");
        Directory.CreateDirectory(root);
        void Write(string path,string text)=> File.WriteAllText(Path.Combine(root,path),text);
        void Zip(string path,Dictionary<string,string> files)
        {
            using var zip=ZipFile.Open(Path.Combine(root,path),ZipArchiveMode.Create);
            foreach(var pair in files)
            {
                using var writer = new StreamWriter(zip.CreateEntry(pair.Key,CompressionLevel.NoCompression).Open(),new UTF8Encoding(false));
                writer.Write(pair.Value);
            }
        }

        Write("阅读.md","---\ntags: [星空, 观察]\nstatus: 已读\nrating: 5\n---\n# 夜空\n\n看见了 #北极星。\n\n- [ ] 记录天气\n- [x] 找到北斗");
        Write("queries.md","""
            # 观测手记

            §dataview
            TABLE status AS "状态", rating AS "评分" FROM #星空 WHERE rating >= 4 SORT rating DESC LIMIT 10
            §

            §dataview
            LIST FROM #观察
            §

            §dataview
            TASK WHERE !completed
            §

            §dataviewjs
            console.log('This code must never execute')
            §
            """.Replace("§",new string((char)96,3)));
        Write("attachments.md","[[sample.docx]] [[sample.xlsx]] [书](book.epub)\n\n![[example.pdf#page=2]]\n\n![[silence.wav]]\n\n![[sample.csv]]");
        Write("diagram.mmd","graph LR\n    A[选择目标] --> B[查阅星图]\n    B --> C{天空晴朗?}\n    C -->|是| D[前往观察]\n    C -->|否| E[改日再试]");
        Write("board.canvas","""
            {"nodes":[
              {"type":"file","id":"a","x":0,"y":0,"width":220,"height":170,"file":"阅读.md","color":"4"},
              {"type":"text","id":"b","x":350,"y":25,"width":260,"height":180,"text":"# 北斗七星\n斗柄指向何处？","color":"5"}
            ],"edges":[{"id":"e","fromNode":"a","toNode":"b","fromSide":"right","toSide":"left","label":"观察"}]}
            """);
        Write("drawing.excalidraw","""
            {"type":"excalidraw","version":2,"elements":[
             {"type":"ellipse","x":60,"y":45,"width":260,"height":130,"strokeColor":"#147d62","backgroundColor":"#deefe8","strokeWidth":3},
             {"type":"text","x":115,"y":95,"width":160,"height":32,"fontSize":23,"text":"星空观察日记"},
             {"type":"arrow","x":320,"y":110,"points":[[0,0],[80,0]],"width":80,"height":0},
             {"type":"rectangle","x":400,"y":55,"width":200,"height":110,"strokeWidth":3,"strokeColor":"#3a8473"},
             {"type":"text","x":450,"y":95,"width":110,"height":32,"fontSize":22,"text":"冬季星座"}]}
            """);
        Write("library.base","""
            filters:
              and:
                - file.hasTag("星空")
                - rating >= 4
            views:
              - type: table
                name: 阅读记录
                order: [file.name, status, rating, file.tags]
              - type: cards
                name: 卡片
                order: [file.name, status]
            """);
        Write("sample.csv","星座,时间,备注\r\n猎户座,22:30,\"东南,双星\"\r\n天鹅座,18:05,\"第一行\n第二行\"\r\n");
        Zip("sample.xlsx",new()
        {
            ["xl/workbook.xml"] = "<workbook xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\"><sheets><sheet name=\"观测数据\" r:id=\"a\"/><sheet name=\"新日程\" r:id=\"b\"/></sheets></workbook>",
            ["xl/_rels/workbook.xml.rels"]="<Relationships><Relationship Id=\"a\" Target=\"worksheets/1.xml\"/><Relationship Id=\"b\" Target=\"worksheets/2.xml\"/></Relationships>",
            ["xl/worksheets/1.xml"]="<worksheet><sheetData><row><c t=\"s\"><v>0</v></c><c t=\"inlineStr\" r=\"C1\"><is><t>日期</t></is></c></row><row><c t=\"inlineStr\"><is><t>双子座</t></is></c><c r=\"C2\"><v>42</v></c></row></sheetData></worksheet>",
            ["xl/worksheets/2.xml"]="<worksheet><sheetData><row><c><v>2056</v></c></row></sheetData></worksheet>",
            ["xl/sharedStrings.xml"]="<sst><si><t>星座</t></si></sst>"
        });
        Zip("sample.docx",new()
        {
            ["word/document.xml"]="""
                <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
                <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>春季大曲线</w:t></w:r></w:p>
                <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>北斗七星</w:t></w:r><w:r><w:t>的斗柄连成一条弧线。</w:t></w:r></w:p>
                <w:tbl><w:tr><w:tc><w:p><w:r><w:t>观测地点</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>
                """
        });
        Zip("book.epub",new()
        {
            ["mimetype"]="application/epub+zip",
            ["META-INF/container.xml"]="<container><rootfiles><rootfile full-path=\"Text/package.opf\"/></rootfiles></container>",
            ["Text/package.opf"]="<package><manifest><item id=\"a\" href=\"a.xhtml\"/><item id=\"b\" href=\"b.xhtml\"/></manifest><spine><itemref idref=\"a\"/><itemref idref=\"b\"/></spine></package>",
            ["Text/a.xhtml"]="<html><body><h1>初见北斗</h1><p>初夏，在院子里乘凉。</p><a href=\"b.xhtml#next\">往下一章</a><script>alert(0)</script><img src=\"https://example.invalid/a.png\" onerror=\"bad()\"/></body></html>",
            ["Text/b.xhtml"]="<html><body><h1 id=\"next\">再看星河</h1><p>暮色渐浓，满天的星星。</p></body></html>"
        });
        File.WriteAllBytes(Path.Combine(root,"example.pdf"),Pdf());
        using var audio=new BinaryWriter(File.Create(Path.Combine(root,"silence.wav")));
        audio.Write("RIFF"u8);audio.Write(16036);audio.Write("WAVEfmt "u8);audio.Write(16);
        audio.Write((short)1);audio.Write((short)1);audio.Write(8000);audio.Write(16000);
        audio.Write((short)2);audio.Write((short)16);audio.Write("data"u8);audio.Write(16000);audio.Write(new byte[16000]);
    }

    private static byte[] Pdf()
    {
        static string Body(string text)
        {
            string stream="BT /F1 23 Tf 34 340 Td ("+text+") Tj ET\n";
            return "<< /Length "+stream.Length+" >>\nstream\n"+stream+"endstream";
        }
        const string page="<< /Type /Page /Parent 2 0 R /MediaBox [0 0 490 400] /Resources << /Font << /F1 5 0 R >> >> /Contents ";
        string[] objects=["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Count 2 /Kids [3 0 R 4 0 R] >>",
            page+"6 0 R >>",page+"7 0 R >>","<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
            Body("Pageleaf: first page"),Body("Pageleaf: searchterm on page 2")];
        var pdf=new StringBuilder("%PDF-1.4\n");
        var table=new StringBuilder("xref\n0 8\n0000000000 65535 f \n");
        for(int i=0;i<objects.Length;i++)
        {
            table.Append(pdf.Length.ToString("0000000000")).Append(" 00000 n \n");
            pdf.Append(i+1).Append(" 0 obj\n").Append(objects[i]).Append("\nendobj\n");
        }
        int offset=pdf.Length;
        pdf.Append(table).Append("trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n").Append(offset).Append("\n%%EOF\n");
        return Encoding.ASCII.GetBytes(pdf.ToString());
    }
}
