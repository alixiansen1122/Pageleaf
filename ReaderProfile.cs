using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Pageleaf;

// One write queue per process profile. Each window owns its vault, not a copy of reader.json.
internal sealed class ReaderProfile
{
    internal readonly SemaphoreSlim Gate=new(1,1);
    internal readonly ConcurrentDictionary<ReaderStore,byte> Stores=new();
    internal ReaderStore.Preferences Data=new();
    internal readonly string DirectoryPath;

    internal ReaderProfile(string directory)
    {
        DirectoryPath=Path.GetFullPath(directory);
        Directory.CreateDirectory(DirectoryPath);
        var file=Path.Combine(DirectoryPath,"reader.json");
        if(!File.Exists(file))return;
        try{Data=JsonSerializer.Deserialize<ReaderStore.Preferences>(File.ReadAllBytes(file),ReaderStore.Json)??new();}
        catch(JsonException){File.Move(file,file+"."+DateTimeOffset.Now.ToUnixTimeMilliseconds()+".bad");}
    }

    // Apply only the changes made in the submitting window. Durations/visits are increments,
    // marks have stable IDs and each timeline entry belongs to a single reading session.
    internal static void ApplyStudy(JsonObject target,JsonObject patch)
    {
        target["version"]=1;
        if(patch.ContainsKey("recommendation"))target["recommendation"]=patch["recommendation"]?.DeepClone();
        foreach(string field in new[]{"activity","days"})
        {
            if(patch[field] is not JsonObject rows)continue;
            var values=(target[field]??=new JsonObject()).AsObject();
            foreach(var (key,row) in rows){
                var current=(values[key]??=new JsonObject()).AsObject();
                foreach(var (name,value) in row!.AsObject()){
                    var before=current[name]?.GetValue<double>()??0;
                    var delta=value!.GetValue<double>();
                    current[name]=name is "progress" or "last" ? Math.Max(before,delta):Math.Max(0,before+delta);
                }
            }
        }
        if(patch["marks"] is JsonObject marks){
            var list=(target["marks"]??=new JsonArray()).AsArray();
            foreach(var (id,mark) in marks){
                var old=list.FirstOrDefault(m=>m?["id"]?.ToString()==id);
                if(old!=null)list.Remove(old);
                if(mark!=null)list.Insert(0,mark.DeepClone());
            }
        }
        if(patch["trail"] is JsonArray items){
            var trail=(target["trail"]??=new JsonArray()).AsArray();
            foreach(var entry in items.Reverse()){
                var old=trail.FirstOrDefault(t=>t?["sessionId"]?.ToString()==entry?["sessionId"]?.ToString());
                if(old!=null)trail.Remove(old);
                var time=entry!["start"]!.GetValue<long>();
                int i=0;
                while(i<trail.Count&&(trail[i]?["start"]?.GetValue<long>()??0)>time)i++;
                trail.Insert(i,entry.DeepClone());
                if(trail.Count>1200)trail.RemoveAt(1200);
            }
        }
    }
}
