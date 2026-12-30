using System.Text.RegularExpressions;

namespace Pageleaf.Core;

public sealed partial class Vault
{
    private static bool Similar(string name,string query)
    {
        if(name.Contains(query,StringComparison.OrdinalIgnoreCase))return true;
        if(query.Length<2||query.Length>100||Math.Abs(name.Length-query.Length)>2)return false;
        var row=Enumerable.Range(0,query.Length+1).ToArray();
        for(int i=1;i<=name.Length;i++){
            int prev=row[0];row[0]=i;
            for(int j=1;j<=query.Length;j++){
                int next=row[j];
                row[j]=Math.Min(Math.Min(row[j]+1,row[j-1]+1),prev+(char.ToUpperInvariant(name[i-1])==char.ToUpperInvariant(query[j-1])?0:1));
                prev=next;
            }
        }
        return row[^1]<=(query.Length>5?2:1);
    }

    private readonly Dictionary<string,IReadOnlyList<Hit>> recentQueries = new();
    public IReadOnlyList<Hit> Find(string query,ISet<string> highlights,ISet<string>? read=null,
        IReadOnlyDictionary<string,string>? comments=null)
    {
        if(!Regex.IsMatch(query,@"(?i)(^|\s)(path|tag|file|type|has|modified|created|re|author|year|links|is|title|body|property|comment|near):|\s(AND|OR|NOT)\s|""")){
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
            if(key is not ("path" or "type" or "file" or "tag" or "modified" or "created" or "has" or "re" or "author" or "year" or "links" or "is" or "title" or "body" or "property" or "comment" or "near"))key="";
            if(key!="")value=value[(cut+1)..];
            if(value.Length==0)continue;
            fetchBody|=key is "" or "re" or "author" or "year" or "property" or "body";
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
        var linkMap=clauses.SelectMany(x=>x).Any(x=>x.Kind=="links")?Links().ToDictionary(n=>n.Path):null;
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
                    case "is":return q.ToLowerInvariant() switch{
                        "unread"=>read?.Contains(path)!=true, "read"=>read?.Contains(path)==true,
                        "orphan"=>Backlinks(path).Count==0,_=>false};
                    case "links":return linkMap!.TryGetValue(path,out var node)&&
                        node.Targets.Any(p=>p.Equals(q,cmp)||Path.GetFileNameWithoutExtension(p).Equals(q,cmp));
                    case "title":return title.Contains(q,cmp);
                    case "comment":return comments!=null&&comments.TryGetValue(path,out var c)&&c.Contains(q,cmp);
                    case "body":
                        int index=(text??=r.GetString(4)).IndexOf(q,cmp);if(index>=0)pos=index;return index>=0;
                    case "near":return Similar(title,q);
                    case "property":
                    case "author":
                    case "year":
                        text??=r.GetString(4);
                        if(!text.StartsWith("---",StringComparison.Ordinal))return false;
                        foreach(var line in text[..Math.Min(text.Length,8192)].Split('\n').Skip(1)){
                            if(line.Trim() is "---" or "...")break;
                            int cut=line.IndexOf(':');if(cut<=0)continue;
                            string key=line[..cut].Trim().ToLowerInvariant();
                            if(part.Kind=="author"&&key is not ("author" or "作者" or "authors"))continue;
                            if(part.Kind=="year"&&key is not ("date" or "year" or "年份"))continue;
                            if((part.Kind=="property"?line:line[(cut+1)..]).Contains(q,cmp))return true;
                        }
                        return false;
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
