using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Data.Sqlite;
using Pageleaf.Core;
using YamlDotNet.Core;
using YamlDotNet.Core.Events;
using YamlDotNet.RepresentationModel;
using static Pageleaf.Render.AttachmentRenderer;

namespace Pageleaf.Render;

/// A small declarative reader. No JavaScript, SQL, dynamic evaluation, property
/// reflection or plugin loading. Unsupported expressions show their source.
internal static class QueryView
{
    private sealed class Row : Dictionary<string,string>
    {
        public Row() : base(StringComparer.OrdinalIgnoreCase) {}
        public string Get(string key)
        {
            key = key.Trim().Trim('"', '\'');
            if (key.StartsWith("note.", StringComparison.OrdinalIgnoreCase)) key = key[5..];
            return this.GetValueOrDefault(key, "");
        }
    }

    private sealed class View
    {
        public string Name = "";
        public string Kind = "table";
        public readonly List<(string Field, string Title)> Fields = [];
        public readonly List<Func<Row, bool>> Filters = [];
        public string Sort = "";
        public List<(string Key,bool Desc)> Additional=new();
        public bool Desc;
        public int Limit = 500;
        public bool WithoutId;
    }

    private static string Fallback(string text, string reason) =>
        Warning(reason) + "<details><summary>查看原始查询</summary><pre><code>" + E(text) + "</code></pre></details>";
    private static FormatException Unsupported(string part) => new("暂不支持此只读查询条件：" + part[..Math.Min(120,part.Length)]);
    private static string Clean(string value) => value.Trim().Trim('"', '\'');
    private static bool Eq(string a, string b) => a.Equals(b, StringComparison.OrdinalIgnoreCase);
    private static bool IsTag(string tags, string key) =>
        tags.Split(',').Any(t => Eq(t.Trim().TrimStart('#'), key.TrimStart('#')) ||
            t.Trim().TrimStart('#').StartsWith(key.TrimStart('#') + "/", StringComparison.OrdinalIgnoreCase));
    private static int Compare(string a, string b) =>
        decimal.TryParse(a,NumberStyles.Float,CultureInfo.InvariantCulture,out var x) &&
        decimal.TryParse(b,NumberStyles.Float,CultureInfo.InvariantCulture,out var y) ? x.CompareTo(y)
            : StringComparer.OrdinalIgnoreCase.Compare(a,b);
    private static Func<Row,bool> Folder(string folder) => r => Eq(r.Get("file.folder"), folder) ||
        r.Get("file.folder").StartsWith(folder + "/",StringComparison.OrdinalIgnoreCase);

    private static Func<Row,bool> Predicate(string raw, int depth = 0)
    {
        if (depth > 12 || raw.Length > 2048) throw Unsupported(raw);
        string s = raw.Trim();
        // Split on logical operators outside quoted strings and parentheses.
        foreach (string op in new[] { "||", " OR ", "&&", " AND " })
        {
            int nesting=0;
            char quoted = '\0';
            for (int n=0; n <= s.Length-op.Length; n++)
            {
                if (quoted != '\0') { if (s[n] == quoted) quoted = '\0'; continue; }
                if (s[n] is '"' or '\'') { quoted=s[n]; continue; }
                if (s[n]=='(') nesting++;
                if (s[n]==')') nesting--;
                if (nesting != 0 || !s.AsSpan(n).StartsWith(op,StringComparison.OrdinalIgnoreCase)) continue;
                var left=Predicate(s[..n],depth+1);
                var right=Predicate(s[(n+op.Length)..],depth+1);
                return op is "||" or " OR " ? r => left(r) || right(r) : r => left(r) && right(r);
            }
        }
        if (s.StartsWith('(') && s.EndsWith(')')) return Predicate(s[1..^1],depth+1);
        if (s.StartsWith('!') || s.StartsWith("not ",StringComparison.OrdinalIgnoreCase))
        {
            var test=Predicate(s[(s[0]=='!'?1:4)..],depth+1);
            return r=> !test(r);
        }
        var fn=Regex.Match(s, @"^(file\.hasTag|file\.inFolder|contains|startswith|endswith|[\w.-]+\.contains)\((.+)\)$",RegexOptions.IgnoreCase);
        if (fn.Success)
        {
            string key = fn.Groups[1].Value.ToLowerInvariant(), args = fn.Groups[2].Value;
            if (key=="file.hastag") return r=>IsTag(r.Get("file.tags"),Clean(args));
            if (key=="file.infolder") return Folder(Clean(args).Trim('/'));
            if (key.EndsWith(".contains")) return r=>r.Get(key[..^9]).Contains(Clean(args),StringComparison.OrdinalIgnoreCase);
            var parts = args.Split(',',2);
            if (parts.Length!=2) throw Unsupported(s);
            string field = parts[0].Trim(), value=Clean(parts[1]);
            return key switch
            {
                "startswith"=>r=>r.Get(field).StartsWith(value,StringComparison.OrdinalIgnoreCase),
                "endswith"=>r=>r.Get(field).EndsWith(value,StringComparison.OrdinalIgnoreCase),
                _ when Eq(field,"file.tags") => r=>IsTag(r.Get("file.tags"),value),
                _=>r=>r.Get(field).Contains(value,StringComparison.OrdinalIgnoreCase)
            };
        }
        var match=Regex.Match(s,@"^([\w.-]+)\s*(==|!=|>=|<=|=|>|<)\s*(.+)$");
        if(match.Success)
        {
            string field=match.Groups[1].Value, op=match.Groups[2].Value, rhs=Clean(match.Groups[3].Value);
            if (rhs.Contains('(') && !match.Groups[3].Value.StartsWith('"')) throw Unsupported(s);
            if(Eq(rhs,"null")) rhs="";
            return r =>
            {
                string lhs=r.Get(field);
                int compare=Compare(lhs,rhs);
                return op switch {"==" or "="=>compare==0, "!="=>compare!=0, ">"=>compare>0,
                    ">="=>compare>=0, "<"=>compare<0 && lhs!="", _=>compare<=0 && lhs!=""};
            };
        }
        if (Regex.IsMatch(s, @"^[\w.-]+$")) return r=>r.Get(s).Length>0 && !Eq(r.Get(s),"false");
        throw Unsupported(s);
    }

    private static void AddField(View view,string key,string? label=null)
    {
        if(!Regex.IsMatch(key, @"^[\w. /-]{1,128}$") || key.StartsWith("formula.") || view.Fields.Count>=48) throw Unsupported(key);
        string name=key switch { "file.name" or "file.link"=>"文件", "file.folder"=>"目录", "file.mtime"=>"修改时间",
            "file.tags"=>"标签", "file.size"=>"字节数", "text"=>"任务", "completed"=>"完成", _=>key };
        view.Fields.Add((key,string.IsNullOrWhiteSpace(label)?name:label));
    }

    internal static string Dataview(Vault vault,string path,string query)
    {
        try
        {
            if(query.Length>12_000) throw Unsupported("查询过长");
            var head=Regex.Match(query.Trim(),@"^(TABLE|LIST|TASK)\b\s*(WITHOUT\s+ID\b)?\s*(.*)$",
                RegexOptions.IgnoreCase|RegexOptions.Singleline);
            if(!head.Success) throw Unsupported("支持 TABLE、LIST 和 TASK");
            var view=new View { Kind=head.Groups[1].Value.ToLowerInvariant(),WithoutId=head.Groups[2].Success };
            string expression=head.Groups[3].Value;
            var clauses=Regex.Matches(expression,@"(?:^|\s+)(FROM|WHERE|SORT|LIMIT|FLATTEN|GROUP\s+BY)\s+",RegexOptions.IgnoreCase);
            string fields=expression[..(clauses.Count>0?clauses[0].Index:expression.Length)].Trim();
            if (!view.WithoutId) AddField(view,"file.link");
            if (view.Kind=="task") { AddField(view,"completed"); AddField(view,"text"); }
            if (fields.Length>0)
                foreach (string column in fields.Split(','))
                {
                    var parts=Regex.Split(column.Trim(),@"\s+AS\s+",RegexOptions.IgnoreCase);
                    AddField(view,parts[0],parts.Length>1?Clean(parts[1]):null);
                }
            if (view.Fields.Count==0) AddField(view,"file.link");
            for(int i=0;i<clauses.Count;i++)
            {
                var c=clauses[i];
                string term = expression[(c.Index+c.Length)..(i+1<clauses.Count?clauses[i+1].Index:expression.Length)].Trim();
                switch(c.Groups[1].Value.ToLowerInvariant())
                {
                    case "from":
                        if(term.StartsWith('#') && !term.Contains(' ')) view.Filters.Add(r=>IsTag(r.Get("file.tags"),term));
                        else if(Regex.IsMatch(term,"^\"[^\"]*\"$")) { string folder=Clean(term).Trim('/'); if(folder.Length!=0) view.Filters.Add(Folder(folder)); }
                        else throw Unsupported(term);
                        break;
                    case "where": view.Filters.Add(Predicate(term)); break;
                    case "sort":
                        foreach(var field in term.Split(',')){
                            var orderKey=Regex.Match(field.Trim(),@"^([\w.-]+)(?:\s+(ASC|DESC))?$",RegexOptions.IgnoreCase);
                            if(!orderKey.Success)throw Unsupported(term);
                            var col=orderKey.Groups[1].Value;
                            var reversed=Eq(orderKey.Groups[2].Value,"desc");
                            if(view.Sort.Length==0){view.Sort=col;view.Desc=reversed;}
                            else view.Additional.Add((col,reversed));
                        }
                        break;
                    case "limit":
                        if(!int.TryParse(term,out int limit)) throw Unsupported(term);
                        view.Limit=Math.Clamp(limit,0,1000);break;
                    default: throw Unsupported(c.Value);
                }
            }
            return Draw(vault,view,true);
        }
        catch (Exception e) when (e is FormatException or SqliteException)
        { return Fallback(query,e is SqliteException ? "正在建立笔记索引，请稍后再试。" : e.Message); }
    }

    private static YamlNode? Get(YamlMappingNode? map,string key) =>
        map != null && map.Children.TryGetValue(new YamlScalarNode(key),out var value)?value:null;
    private static string Scalar(YamlNode? node) => (node as YamlScalarNode)?.Value??"";
    private static Func<Row,bool> Filter(YamlNode? node)
    {
        if(node is YamlScalarNode term) return Predicate(Scalar(term));
        if(node is YamlMappingNode map && map.Children.Count==1)
        {
            var pair=map.Children.First();
            var parts=pair.Value is YamlSequenceNode many ? many.Children.Select(Filter).ToArray() : [Filter(pair.Value)];
            return Scalar(pair.Key) switch
            {
                "and"=>r=>parts.All(p=>p(r)), "or"=>r=>parts.Any(p=>p(r)),
                "not"=>r=>!parts.Any(p=>p(r)), _=>throw Unsupported("filters")
            };
        }
        throw Unsupported("filters");
    }

    internal static string Bases(Vault vault,string source,string anchor)
    {
        try
        {
            if(source.Length>120_000) throw Unsupported("配置过长");
            // Only scalar/sequence/mapping data. Reject aliases and deep structures
            // before using YamlDotNet's representation tree. Never deserialize types.
            var parser = new Parser(new StringReader(source));
            int depth=0, events=0;
            while(parser.MoveNext())
            {
                if (++events>6000 || parser.Current is AnchorAlias) throw Unsupported("别名或过大的 YAML");
                if (parser.Current is MappingStart or SequenceStart) depth++;
                if (parser.Current is MappingEnd or SequenceEnd) depth--;
                if (depth>20) throw Unsupported("配置嵌套过深");
            }
            var stream=new YamlStream();
            stream.Load(new StringReader(source));
            if(stream.Documents.Count!=1 || stream.Documents[0].RootNode is not YamlMappingNode root) throw Unsupported("Base");
            var views=Get(root,"views") as YamlSequenceNode ?? new YamlSequenceNode(new YamlMappingNode());
            var props=Get(root,"properties") as YamlMappingNode;
            var b=new StringBuilder("<section class=\"pl-format\" data-format=\"base\">");
            int count=0;
            foreach(var item in views.Children.OfType<YamlMappingNode>().Take(12))
            {
                string kind=Scalar(Get(item,"type"));
                string name=Scalar(Get(item,"name"));
                if (anchor!="" && !Eq(anchor,name)) continue;
                var view=new View {Kind=kind==""?"table":kind,Name=name==""?"全部文件":name};
                if (Get(root,"filters") is YamlNode global) view.Filters.Add(Filter(global));
                if (Get(item,"filters") is YamlNode local) view.Filters.Add(Filter(local));
                if (Get(item,"order") is YamlSequenceNode order)
                {
                    foreach(var field in order.Children)
                    {
                        string key=Scalar(field);
                        AddField(view,key,Scalar(Get(Get(props,key) as YamlMappingNode,"displayName")));
                    }
                }
                if (view.Fields.Count==0) { AddField(view,"file.name");AddField(view,"file.tags");AddField(view,"file.mtime"); }
                if (Get(item,"sort") is YamlSequenceNode sorts && sorts.Children.FirstOrDefault() is YamlMappingNode sort)
                {view.Sort=Scalar(Get(sort,"property"));view.Desc=Eq(Scalar(Get(sort,"direction")),"desc");}
                if(int.TryParse(Scalar(Get(item,"limit")),out int limit)) view.Limit=Math.Clamp(limit,0,1000);
                b.Append("<div class=\"pl-base-view\" data-label=\"").Append(E(view.Name)).Append('"');
                if (count++ > 0) b.Append(" hidden");
                b.Append('>').Append(Draw(vault,view,false)).Append("</div>");
                if (b.Length > 4_000_000) break;
            }
            return count == 0 ? Fallback(source,"没有找到视图。") : b.Append("</section>").ToString();
        }
        catch(Exception e) when (e is YamlDotNet.Core.YamlException or FormatException or ArgumentException or SqliteException or InvalidOperationException)
        { return Fallback(source,e is FormatException ? e.Message : "此视图暂时无法解析，已保留原始配置。");}
    }

    private static IEnumerable<Row> Rows(Vault vault, bool tasks,bool notesOnly)
    {
        foreach(var item in vault.QueryRows(tasks))
        {
            if(notesOnly && !VaultFiles.IsNote(item.Path)) continue;
            var row=new Row
            {
                ["file.name"]=Path.GetFileNameWithoutExtension(item.Path),["file.link"]=item.Title,["file.path"]=item.Path,
                ["file.folder"]=Path.GetDirectoryName(item.Path)?.Replace('\\','/')??"",["file.ext"]=Path.GetExtension(item.Path).TrimStart('.'),
                ["file.size"]=item.Size.ToString(),["file.mtime"]=new DateTime(item.Ticks,DateTimeKind.Utc).ToLocalTime().ToString("yyyy-MM-dd HH:mm:ss"),
                ["file.tags"]=string.Join(", ",item.Tags.Split('\n',StringSplitOptions.RemoveEmptyEntries).Select(t=>"#"+t))
            };
            using var lines = new StringReader(item.Excerpt);
            bool properties=false;
            string? key=null;
            int line=0;
            while(lines.ReadLine() is string text)
            {
                var s=text.Trim();
                if(line++==0 && s=="---"){properties=true;continue;}
                if(properties)
                {
                    if (s is "---" or "...") {properties=false;if(!tasks)break;continue;}
                    if(s.StartsWith("- ") && key!=null) row[key] += (row[key]==""?"":", ") + Clean(s[2..]);
                    else if(s.IndexOf(':') is int split && split>0)
                    {
                        key=Clean(s[..split]);
                        if(key.StartsWith("file.",StringComparison.OrdinalIgnoreCase) || key.Length==0){key=null;continue;}
                        row[key]=Clean(s[(split+1)..]).Trim('[',']');
                    }
                    continue;
                }
                if(!tasks)break;
                if(s.Length>=5 && s[0] is '-' or '*' && s[2]=='[' && s[4]==']')
                {
                    var task=new Row();
                    foreach(var pair in row) task[pair.Key]=pair.Value;
                    task["text"]=s[5..].Trim(); task["completed"]=s[3] is 'X' or 'x'?"true":"false";yield return task;
                }
            }
            if(!tasks)yield return row;
        }
    }

    private static string Draw(Vault vault,View view,bool notesOnly)
    {
        var filtered=Rows(vault,view.Kind=="task",notesOnly).Where(r=>view.Filters.All(p=>p(r)));
        if(view.Sort.Length>0)
        {
            var order=Comparer<string>.Create(Compare);
            var sorted=view.Desc?filtered.OrderByDescending(r=>r.Get(view.Sort),order):filtered.OrderBy(r=>r.Get(view.Sort),order);
            foreach(var k in view.Additional)
                sorted=k.Desc?sorted.ThenByDescending(r=>r.Get(k.Key),order):sorted.ThenBy(r=>r.Get(k.Key),order);
            filtered=sorted;
        }
        bool cards=view.Kind=="cards",list=view.Kind=="list";
        var b=new StringBuilder("<div class=\"pl-query\">");
        if (view.Kind is not ("table" or "task" or "list" or "cards")) b.Append(Warning("当前视图以表格显示。"));
        if(cards || list)b.Append(cards?"<div class=\"pl-cards\">":"<ul>");
        else
        {
            b.Append("<table><thead><tr>");
            foreach(var f in view.Fields)b.Append("<th>").Append(E(f.Title)).Append("</th>");
            b.Append("</tr></thead><tbody>");
        }
        int count=0;
        bool more=false;
        foreach(var row in filtered.Take(view.Limit+1))
        {
            if(count>=view.Limit || b.Length>2_000_000){more=true;break;}
            count++;
            b.Append(cards?"<div>":list?"<li>":"<tr>");
            foreach(var f in view.Fields)
            {
                string value=row.Get(f.Field);
                if(value.Length>1000)value=value[..1000]+"…";
                if(f.Field=="completed")value=value=="true"?"☑":"☐";
                if(!cards&&!list)b.Append("<td>");
                if(cards)b.Append("<div><small>").Append(E(f.Title)).Append("</small>");
                if(f.Field is "file.link" or "file.name" or "file.path")
                    b.Append("<a href=\"#\" data-path=\"").Append(E(row.Get("file.path"))).Append("\">").Append(E(value)).Append("</a>");
                else b.Append(E(value.Length==0?"—":value));
                b.Append(cards?"</div>":list?" ":"</td>");
            }
            b.Append(cards?"</div>":list?"</li>":"</tr>");
        }
        b.Append(cards?"</div>":list?"</ul>":"</tbody></table>");
        b.Append("<small>").Append(count==0?"没有符合条件的记录":(more?"仅显示前 ":"")+count+" 条记录").Append("</small>");
        return b.Append("</div>").ToString();
    }
}
