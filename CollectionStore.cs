using System.Text.Json.Nodes;
using Pageleaf.Core;

namespace Pageleaf;

internal sealed partial class ReaderStore
{
    private object CollectionRows()
    {
        var list=new List<object>();
        var roots=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach(var s in Profile.Stores.Keys.Prepend(this)){
            if((s!=this&&(Private||s.Private))||s.current is not Vault v||
               s.firstIndex is {IsCompletedSuccessfully:false}||!roots.Add(v.Root))continue;
            var entries=new List<object>();
            var catalog=s.Notes.Shelf["catalog"] as JsonObject;
            foreach(var row in v.QueryRows(false)){
                ending.Token.ThrowIfCancellationRequested();
                if(!s.pages.TryGetValue(row.Path,out var file))continue;
                string author="",year="",series="";
                foreach(string line in row.Excerpt.Split('\n').Skip(1)){
                    if(line.Trim()=="---")break;
                    int i=line.IndexOf(':');
                    if(i<1)continue;
                    var value=line[(i+1)..].Trim(' ','\r','"','\'','[',']');
                    switch(line[..i].Trim().ToLowerInvariant()){
                        case "author":case "作者":author=value;break;
                        case "year":case "年份":case "date":year=value[..Math.Min(value.Length,4)];break;
                        case "series":case "系列":series=value;break;
                    }
                }
                entries.Add(new {file.Path,file.Title,file.Modified,file.Created,author,year,series,tags=row.Tags.Split('\n',StringSplitOptions.RemoveEmptyEntries)});
            }
            list.Add(new {root=v.Root,name=DisplayName(v.Root),entries,catalog=catalog?.DeepClone(),bookmarks=s.Notes.Bookmarks});
        }
        return list;
    }

    private object DuplicateFiles(Vault source)
    {
        long budget=2L*1024*1024*1024;
        int skipped=0;
        var fs=new VaultFiles(source.Root){SingleFile=PreviewFile==null?null:Path.GetFileName(PreviewFile)};
        var groups=new List<string[]>();
        foreach(var size in fs.Scan(ending.Token).GroupBy(x=>x.Info.Length).Where(g=>g.Count()>1)){
            var byHash=new Dictionary<string,List<string>>();
            foreach(var file in size){
                ending.Token.ThrowIfCancellationRequested();
                if(size.Key>Math.Min(budget,128L*1024*1024)){skipped++;continue;}
                budget-=size.Key;
                try{
                    var hash=fs.Fingerprint(file.Path,size.Key);
                    if(!byHash.TryGetValue(hash,out var bucket))byHash[hash]=bucket=[];
                    bucket.Add(file.Path);
                }catch(Exception e) when(VaultFiles.Skippable(e)||e is InvalidDataException){skipped++;}
            }
            groups.AddRange(byHash.Values.Where(x=>x.Count>1).Select(x=>x.ToArray()));
        }
        return new{groups,skipped};
    }
}
