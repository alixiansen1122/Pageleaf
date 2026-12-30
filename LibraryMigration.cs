using System.Text.Json.Nodes;
using Pageleaf.Core;

namespace Pageleaf;

internal sealed partial class ReaderStore
{
    internal sealed record FileKey(long Created,string Id);
    private readonly Dictionary<string,string> peerMoves=new();

    private void TrackFile(string path)
    {
        if(current==null||!pages.TryGetValue(path,out var entry))return;
        var key=current.Identity(entry.Path);
        if(key!=null)Notes.Tracked[entry.Path]=new(entry.Created,key);
    }

    // Only match stable, unambiguous file identities within this vault. Never match on name alone.
    private Dictionary<string,string> MatchMovedFiles(Vault vault)
    {
        var moves=new Dictionary<string,string>(peerMoves);peerMoves.Clear();
        var state=Notes;
        var missing=state.Tracked.Where(p=>!pages.TryGetValue(p.Key,out var e)||e.Path!=p.Key)
            .GroupBy(p=>p.Value).Where(g=>g.Count()==1).ToDictionary(g=>g.Key,g=>g.First().Key);
        if(missing.Count>0){
            var times=missing.Keys.Select(k=>k.Created).ToHashSet();
            var found=new Dictionary<FileKey,string?>();
            foreach(var e in pages.Values){
                if(!times.Contains(e.Created)||state.Tracked.ContainsKey(e.Path))continue;
                if(vault.Identity(e.Path) is not string id)continue;
                var key=new FileKey(e.Created,id);
                if(missing.ContainsKey(key)&&!found.TryAdd(key,e.Path))found[key]=null;
            }
            var local=new Dictionary<string,string>();
            foreach(var (key,path) in found){
                if(path==null)continue;
                var old=missing[key];
                local[old]=moves[old]=path;
                state.Tracked.Remove(old);state.Tracked[path]=key;
            }
            if(local.Count>0){
                MoveRecords(state,local);
                if(!Private)foreach(var peer in Profile.Stores.Keys)
                    if(peer!=this&&!peer.Private&&string.Equals(peer.ActiveRoot,vault.Root,StringComparison.OrdinalIgnoreCase))
                        foreach(var (a,b) in local)peer.peerMoves[a]=b;
                WriteState();
            }
        }
        return moves;
    }

    private static void MoveRecords(LocalNotes s,Dictionary<string,string> moves)
    {
        string Dest(string path)=>moves.GetValueOrDefault(path,path);
        void List(JsonNode? node){
            if(node is not JsonArray paths)return;
            for(int i=0;i<paths.Count;i++)
                if(paths[i] is JsonValue item&&item.TryGetValue<string>(out var p)&&moves.TryGetValue(p,out var to))paths[i]=to;
        }
        void Items(JsonNode? node){
            if(node is not JsonArray items)return;
            foreach(var item in items.OfType<JsonObject>())
                if(item["path"] is JsonValue val&&val.TryGetValue<string>(out var p))item["path"]=Dest(p);
        }
        s.LastPath=Dest(s.LastPath);
        s.History=s.History.Select(Dest).Distinct().ToArray();
        s.Bookmarks=s.Bookmarks.Select(Dest).Distinct().ToArray();
        Items(s.Study["marks"]);Items(s.Study["trail"]);Items(s.Workspace["items"]);
        List(s.Study["recommendation"]?["paths"]);
        foreach(var (k,plan) in s.Shelf)if(k.StartsWith("book:"))List(plan?["paths"]);
        if(s.Shelf["desks"] is JsonArray desks)foreach(var desk in desks.OfType<JsonObject>()){
            Items(desk["workspace"]?["items"]);Items(desk["panels"]);
        }
        Items(s.Shelf["layoutPanels"]);
        foreach(var (a,b) in moves){
            foreach(var prefix in new[]{"",":format:"})
                if(s.Positions.Remove(prefix+a,out var ratio))s.Positions[prefix+b]=ratio;
            foreach(var node in new[]{s.Study["activity"],s.Shelf["catalog"],s.Covers})
                if(node is JsonObject map&&map.Remove(a,out var value))map[b]=value;
        }
    }
}
