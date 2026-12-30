using System.Text.RegularExpressions;

namespace Pageleaf.Core;

public sealed partial class Vault
{
    private readonly Dictionary<string,IReadOnlyList<Hit>> recentQueries = new();
    public IReadOnlyList<Hit> Find(string query,ISet<string> highlights)
    {
        if(!Regex.IsMatch(query,@"(?i)(^|\s)(path|tag|file|type|has|modified|created|re):|\s(AND|OR|NOT)\s|""")){
            lock(recentQueries){
                if(recentQueries.TryGetValue(query,out var cached))return cached;
                if(recentQueries.Count>=40)recentQueries.Remove(recentQueries.Keys.First());
                return recentQueries[query]=Search(query);
            }
        }
        var clauses=new List<List<(string Kind,string Text,bool Negated,Regex? Pattern)>>(){new()};
        bool invert=false,fetchBody=false;
        foreach(Match token in Regex.Matches(query,@"(?:[^\s""]|""[^""]*"")+")){
            string value=token.Value;
            if(value.Equals("OR",StringComparison.OrdinalIgnoreCase)){
                if(clauses[^1].Count>0)clauses.Add(new());
                invert=false;continue;
            }
            if(value.Equals("AND",StringComparison.OrdinalIgnoreCase))continue;
            if(value.Equals("NOT",StringComparison.OrdinalIgnoreCase)){invert=true;continue;}
            value=value.Replace("\"","");
            int cut=value.IndexOf(':');
            string key=cut<0?"":value[..cut].ToLowerInvariant();
            if(key is not ("path" or "type" or "file" or "tag" or "modified" or "created" or "has" or "re"))key="";
            if(key!="")value=value[(cut+1)..];
            if(value.Length==0)continue;
            fetchBody|=key is "" or "re";
            Regex? pattern=key=="re"?new Regex(value,RegexOptions.IgnoreCase|RegexOptions.NonBacktracking,TimeSpan.FromMilliseconds(50)):null;
            clauses[^1].Add((key,value,invert,pattern));invert=false;
        }
        clauses.RemoveAll(c=>c.Count==0);
        if(clauses.Count==0)return [];
        using var db=Connect(true);
        using var cmd=db.CreateCommand();
        cmd.CommandText="SELECT path,title,aliases,tags,"+(fetchBody?"body":"''")+" FROM notes ORDER BY ticks DESC";
        using var r=cmd.ExecuteReader();
        var entries=Files().ToDictionary(n=>n.Path,StringComparer.OrdinalIgnoreCase);
        var output=new List<Hit>();
        var clock=System.Diagnostics.Stopwatch.StartNew();
        while(r.Read()&&output.Count<80){
            if(clock.ElapsedMilliseconds>5000)throw new TimeoutException("检索耗时过长，请缩小范围。");
            string path=r.GetString(0),title=r.GetString(1),alias=r.GetString(2),tags=r.GetString(3);
            if(!entries.TryGetValue(path,out var file))continue;
            string? text=null;
            int pos=-1;
            bool Term((string Kind,string Text,bool Negated,Regex? Pattern) part){
                string q=part.Text;
                const StringComparison cmp=StringComparison.OrdinalIgnoreCase;
                switch(part.Kind){
                    case "path":return path.Contains(q,cmp);
                    case "file":return title.Contains(q,cmp)||Path.GetFileName(path).Contains(q,cmp);
                    case "tag":return tags.Split('\n').Any(t=>t.Equals(q.TrimStart('#'),cmp));
                    case "type":return Path.GetExtension(path).TrimStart('.').Equals(q.TrimStart('.'),cmp);
                    case "has":return q.ToLowerInvariant() switch{
                        "backlink"=>Backlinks(path).Count>0, "highlight"=>highlights.Contains(path),
                        "tag"=>tags.Length>0,_=>false};
                    case "created":
                    case "modified":
                        var date=DateTimeOffset.FromUnixTimeMilliseconds(part.Kind=="created"?file.Created:file.Modified).LocalDateTime;
                        if(q.EndsWith('d')&&int.TryParse(q[..^1],out int days)&&days>=0&&days<36500)return date>=DateTime.Now.AddDays(-days);
                        return DateTime.TryParseExact(q,"yyyy-MM-dd",null,System.Globalization.DateTimeStyles.None,out var target)&&date.Date==target.Date;
                    case "re":
                        if(part.Pattern!.IsMatch(path))return true;
                        var m=part.Pattern.Match(text??=r.GetString(4));if(m.Success)pos=m.Index;
                        return m.Success;
                    default:
                        if(title.Contains(q,cmp)||alias.Contains(q,cmp)||path.Contains(q,cmp))return true;
                        int at=(text??=r.GetString(4)).IndexOf(q,cmp);if(at>=0)pos=at;return at>=0;
                }
            }
            if(!clauses.Any(group=>group.All(t=>Term(t)!=t.Negated)))continue;
            int start=Math.Max(0,pos-36);
            output.Add(new(path,title,pos<0||text==null?path:text[start..Math.Min(text.Length,start+120)].Replace('\n',' ')));
        }
        return output;
    }
}
