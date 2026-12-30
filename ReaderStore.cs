using System.Text.Json;
using System.Text.Json.Nodes;
using Pageleaf.Core;
using Pageleaf.Render;

namespace Pageleaf;

internal sealed partial class ReaderStore : IDisposable
{
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    public string BasePath { get; }
    public string? InitialRoot {get;set;}
    internal string? PreviewFile {get;set;}
    internal void Preview(string path){
        if(!Path.IsPathFullyQualified(path)||!VaultFiles.IsDocument(path)||!File.Exists(path))
            throw new IOException("请选择支持的本地文件。");
        privateSession=new(){Settings=Profile.Data.Settings.DeepClone().AsObject(),CustomCss=Profile.Data.CustomCss};
        PreviewFile=Path.GetFullPath(path);
        InitialRoot=Path.GetDirectoryName(PreviewFile);
        Launch=new{path=Path.GetFileName(PreviewFile),shelf=false,preview=true};
    }
    private string IndexDir => Path.Combine(BasePath,"Search");
    private readonly Action<string,object> send;
    internal readonly ReaderProfile Profile;
    private SemaphoreSlim gate => Profile.Gate;
    private readonly CancellationTokenSource ending = new();
    private Preferences preferences => privateSession??Profile.Data;
    private Preferences? privateSession;
    internal object? Launch {get;set;}
    private CancellationTokenSource? indexLifetime;
    private Task? firstIndex;
    private readonly Dictionary<string,(long modified,string? target)> coverMemo=new(StringComparer.OrdinalIgnoreCase);
    private bool Private => privateSession!=null;
    internal bool PrivateActive => Private;
    internal string? ActiveRoot => openPath;
    internal bool ProtectedDestination(string path) =>
        InDirectory(path,BasePath) || InDirectory(path,AppContext.BaseDirectory) ||
        (openPath!=null && InDirectory(path,openPath)) ||
        Profile.Stores.Keys.Any(s=>s.ActiveRoot!=null&&InDirectory(path,s.ActiveRoot)) ||
        preferences.Recent.Concat(Profile.Data.Recent).Any(root=>InDirectory(path,root));
    private FileSystemWatcher? watcher;
    private System.Threading.Timer? debounce;
    private Vault? current;
    private PageRenderer? renderer;
    private Dictionary<string,Entry> pages = new(StringComparer.OrdinalIgnoreCase);
    private bool closed;
    private string? openPath => current?.Root;
    private readonly string demo = Path.Combine(AppContext.BaseDirectory, "Demo");

    internal sealed class Preferences
    {
        public JsonObject Settings { get; set; } = new();
        public List<string> Recent { get; set; } = [];
        public string LastRoot { get; set; } = "";
        public string CustomCss {get;set;}="";
        public Dictionary<string,LocalNotes> Libraries {get;set;} = new();
    }

    internal sealed class LocalNotes
    {
        public Dictionary<string,FileKey> Tracked {get;set;}=new();
        public string[] Bookmarks {get;set;}=[];
        public string[] History {get;set;}=[];
        public Dictionary<string,double> Positions {get;set;} = new();
        public string LastPath {get;set;}="";
        public JsonObject Study {get;set;}=new();
        public JsonObject Shelf {get;set;}=new();
        public JsonObject Covers {get;set;}=new();
        public JsonObject Workspace {get;set;}=new();
    }

    internal ReaderStore(ReaderProfile profile, Action<string,object> post, bool startPrivate=false)
    {
        BasePath=profile.DirectoryPath;Profile=profile;send=post;
        if(startPrivate)privateSession=new(){Settings=profile.Data.Settings.DeepClone().AsObject(),CustomCss=profile.Data.CustomCss};
        Profile.Stores.TryAdd(this,0);
    }

    private void NotifyPeers(object change, bool includeSelf=false)
    {
        if(Private||current==null)return;
        foreach(var peer in Profile.Stores.Keys)
            if((includeSelf||peer!=this)&&!peer.Private&&string.Equals(peer.ActiveRoot,current.Root,StringComparison.OrdinalIgnoreCase))
                peer.send("profileChanged",new {root=current.Root,change});
    }

    private void WriteState()
    {
        if(Private)return;
        Profile.WriteState();
    }

    private Dictionary<string,string> Covers(Vault v)
    {
        var result=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
        foreach(var folder in v.Files().Where(f=>f.Path.EndsWith(".md",StringComparison.OrdinalIgnoreCase))
            .GroupBy(e=>e.Path[..Math.Max(0,e.Path.LastIndexOf('/'))],StringComparer.OrdinalIgnoreCase).Take(350))
        {
            var key=folder.Key;
            var book=folder.FirstOrDefault(t=>t.Title.Equals("index",StringComparison.OrdinalIgnoreCase)
                ||t.Title.Equals("README",StringComparison.OrdinalIgnoreCase)|| t.Title.Equals(Path.GetFileName(key),StringComparison.OrdinalIgnoreCase))
                ??folder.First();
            if(!coverMemo.TryGetValue(book.Path,out var item)||item.modified!=book.Modified)
            {
                string? name=null;
                try{
                    string excerpt=v.Excerpt(book.Path,1300);
                    if(excerpt.StartsWith("---",StringComparison.Ordinal)){
                        var match=System.Text.RegularExpressions.Regex.Match(excerpt.Split("\n---",2)[0],@"(?im)^(?:cover|banner|image|封面)\s*:\s*([^\r\n]+)");
                        if(match.Success)name=match.Groups[1].Value.Trim().Trim('\'','"','[',']','!').Split('|')[0];
                    }
                }catch(IOException){}catch(UnauthorizedAccessException){}
                coverMemo[book.Path]=item=(book.Modified,name);
            }
            foreach(string? file in new[]{item.target,"./cover.jpg","./cover.png","./封面.jpg","./封面.png"}){
                if(string.IsNullOrEmpty(file)||file.Contains(':'))continue;
                var target=v.Resolve(book.Path,file);
                if(target!=null&&VaultFiles.IsImage(target)){result[key]=target;break;}
            }
        }
        return result;
    }

    private string DisplayName(string root) => root.Equals(demo,StringComparison.OrdinalIgnoreCase) ? "观星笔记 · 示例库" :
        (new DirectoryInfo(root)).Name;

    public static string Param(JsonElement data,string field) =>
        data.ValueKind==JsonValueKind.Object && data.TryGetProperty(field,out var v) && v.ValueKind==JsonValueKind.String ? v.GetString() ?? "" : "";

    private static bool InDirectory(string child,string parent)
    {
        var rel=Path.GetRelativePath(parent,child);
        return !Path.IsPathRooted(rel) && rel!=".." && !rel.StartsWith(@"..\",StringComparison.Ordinal);
    }

    private LocalNotes Notes
    {
        get
        {
            string key=openPath!.ToUpperInvariant();
            if(!preferences.Libraries.TryGetValue(key,out var perVault))
                preferences.Libraries[key]=perVault=new LocalNotes();
            return perVault;
        }
    }

    private void UpdateFiles(Vault vault)
    {
        ResetRendered();
        pages = new Dictionary<string,Entry>(StringComparer.OrdinalIgnoreCase);
        foreach(var entry in vault.Files())pages.TryAdd(entry.Path,entry);
    }

    private object Open(string root)
    {
        if(root==":demo:")root=demo;
        if(!Path.IsPathFullyQualified(root))throw new ArgumentException("请选择完整的本地笔记库路径。");
        root=Path.TrimEndingDirectorySeparator(Path.GetFullPath(root));
        if(InDirectory(BasePath,root)||InDirectory(root,BasePath))
            throw new InvalidOperationException("请选择独立的笔记库文件夹，不能与页间的数据目录重叠。");
        if(!Directory.Exists(root))throw new DirectoryNotFoundException("找不到这个笔记库，请重新选择文件夹。");
        var v=new Vault(root,IndexDir,Private);
        if(preferences.Settings["threads"] is JsonValue j&&j.TryGetValue<int>(out var limit))v.Workers=Math.Clamp(limit,1,8);
        bool single=PreviewFile!=null&&Private&&string.Equals(root,Path.GetDirectoryName(PreviewFile),StringComparison.OrdinalIgnoreCase);
        if(single)v.OnlyFile(Path.GetFileName(PreviewFile!));
        bool defer;
        var changes=new FileSystemWatcher(v.Root) {
            NotifyFilter=NotifyFilters.LastWrite|NotifyFilters.Size|NotifyFilters.DirectoryName|NotifyFilters.FileName,
            IncludeSubdirectories=!single, Filter=single?Path.GetFileName(PreviewFile!):"*", InternalBufferSize=32768
        };
        System.Threading.Timer? timer=null;
        try
        {
            timer = new System.Threading.Timer(state => { _ = RescanAsync(v); }, null,Timeout.Infinite,Timeout.Infinite);
            void Trigger(object? sender, EventArgs e) {
                try {timer.Change(650,Timeout.Infinite);}catch(ObjectDisposedException){}
            }
            changes.Created+=Trigger;changes.Deleted+=Trigger;changes.Changed+=Trigger;changes.Renamed+=Trigger;changes.Error+=Trigger;
            changes.EnableRaisingEvents=true;
            defer=v.Preview(ending.Token).Count>500;
            if(!defer)v.Index(ending.Token,n=>send("indexProgress",new {count=n}));
            ending.Token.ThrowIfCancellationRequested();
        }
        catch {changes.Dispose();timer?.Dispose();v.Dispose();throw;}
        CloseBook();
        current=v;renderer=new PageRenderer(v);watcher=changes;debounce=timer;
        UpdateFiles(v);
        MatchMovedFiles(v);
        if(defer){
            indexLifetime=CancellationTokenSource.CreateLinkedTokenSource(ending.Token);
            var ct=indexLifetime.Token;
            var priority=Path.GetDirectoryName(Notes.LastPath)?.Replace('\\','/');
            firstIndex=Task.Run(()=>v.Index(ct,n=>{if(!ct.IsCancellationRequested&&n%512==0)send("indexProgress",new{count=n});},priority:priority),ct);
            _ = AfterInitial(v,firstIndex,ct);
        }
        preferences.Recent.RemoveAll(p=>p.Equals(v.Root,StringComparison.OrdinalIgnoreCase));
        preferences.Recent.Insert(0,v.Root);
        preferences.Recent=preferences.Recent.Take(10).ToList();
        preferences.LastRoot=v.Root;
        var state=Notes;
        if(v.Root.Equals(demo,StringComparison.OrdinalIgnoreCase)&&state.LastPath.Length==0)state.LastPath="夏季大三角.md";
        WriteState();
        return new {root=v.Root,name=DisplayName(v.Root),files=v.Files(),state.Bookmarks,state.History,positions=new Dictionary<string,double>(state.Positions),state.LastPath,
            single,workspace=state.Workspace.DeepClone(),study=state.Study.DeepClone(),covers=state.Covers.DeepClone(),shelf=state.Shelf.DeepClone(),indexing=defer,autoCovers=defer||single?new Dictionary<string,string>():Covers(v)};
    }

    private async Task AfterInitial(Vault v,Task job,CancellationToken token){
        try{
            await job.ConfigureAwait(false);
            await gate.WaitAsync(token).ConfigureAwait(false);
            try{
                if(current!=v||closed)return;
                UpdateFiles(v);
                send("vaultUpdated",new {root=v.Root,files=v.Files(),indexing=false,autoCovers=Covers(v)});
            }finally{gate.Release();}
        }
        catch(OperationCanceledException){}
        catch(Exception e){if(!token.IsCancellationRequested)send("pageError",new{message="索引失败，"+e.Message});}
    }

    private async Task RescanAsync(Vault vault)
    {
        await gate.WaitAsync().ConfigureAwait(false);
        try
        {
            if(closed || current!=vault)return;
            vault.Index(ending.Token);
            UpdateFiles(vault);
            var moves=MatchMovedFiles(vault);
            send("vaultUpdated",new {moves,root=vault.Root,files=vault.Files(),indexing=false,autoCovers=Covers(vault)});
        }
        catch(OperationCanceledException){}
        catch(Exception e){send("pageError",new {message="刷新文件夹失败，"+e.Message});}
        finally{gate.Release();}
    }

    private bool Save(JsonElement data)
    {
        if(data.TryGetProperty("css",out var css)&&css.ValueKind==JsonValueKind.String)preferences.CustomCss=css.GetString()??"";
        if(data.TryGetProperty("studyPatch",out var study)&&study.ValueKind==JsonValueKind.Object)
        {
            if(!string.Equals(openPath,Param(data,"studyRoot"),StringComparison.OrdinalIgnoreCase)||current==null)return false;
            var patch=JsonNode.Parse(study.GetRawText())!.AsObject();
            ReaderProfile.ApplyStudy(Notes.Study,patch);
            NotifyPeers(new{studyPatch=patch});
        }
        if (data.TryGetProperty("settings",out var options)&&options.ValueKind==JsonValueKind.Object)
            preferences.Settings=JsonNode.Parse(options.GetRawText())!.AsObject();
        if (current!=null)
        {
            var state=Notes;
            if(data.TryGetProperty("restoreBookmarks",out var restored)&&restored.ValueKind==JsonValueKind.Array){
                IEnumerable<string> Valid(JsonElement list)=>list.EnumerateArray().Select(e=>e.GetString()??"").Where(p=>pages.ContainsKey(p));
                state.Bookmarks=state.Bookmarks.Concat(Valid(restored)).Distinct().Take(50000).ToArray();
                if(data.TryGetProperty("restoreHistory",out var trail))state.History=state.History.Concat(Valid(trail)).Distinct().Take(300).ToArray();
                NotifyPeers(new{state.Bookmarks,state.History},true);
            }
            if(data.TryGetProperty("coverPath",out var coverPath)){
                var key=coverPath.GetString()??"";var cover=Param(data,"coverValue");
                if(cover.Length==0)state.Covers.Remove(key);else state.Covers[key]=cover;
                NotifyPeers(new{coverPath=key,coverValue=cover},true);
            }
            if(data.TryGetProperty("workspace",out var workspace)&&workspace.ValueKind==JsonValueKind.Object)
                state.Workspace=JsonNode.Parse(workspace.GetRawText())!.AsObject();
            if(data.TryGetProperty("shelf",out var shelf)&&shelf.ValueKind==JsonValueKind.Object)
                state.Shelf=JsonNode.Parse(shelf.GetRawText())!.AsObject();
            if(data.TryGetProperty("bookmarkPath",out var bookmark)){
                var key=bookmark.GetString()??"";
                TrackFile(key);
                var others=state.Bookmarks.Where(p=>p!=key);
                state.Bookmarks=(data.GetProperty("marked").GetBoolean()?others.Prepend(key):others).Take(50000).ToArray();
                NotifyPeers(new{state.Bookmarks},true);
            }
            if(data.TryGetProperty("positions",out var positions)&&positions.ValueKind==JsonValueKind.Object)
                foreach(var item in positions.EnumerateObject())
                    if(item.Value.ValueKind==JsonValueKind.Number&&item.Value.TryGetDouble(out var num)&&double.IsFinite(num))
                        state.Positions[item.Name]=Math.Max(0,num);
            if(data.TryGetProperty("lastPath",out _)){
                state.LastPath=Param(data,"lastPath");
                TrackFile(state.LastPath);
                preferences.LastRoot=openPath!;
                state.History=state.History.Where(p=>p!=state.LastPath).Prepend(state.LastPath).Take(300).ToArray();
                NotifyPeers(new{state.History},true);
            }
        }
        WriteState();return true;
    }

    internal Task<object?> CallAsync(string method,JsonElement data,string? chosen=null)
    {
        // Queue work before switching to the pool so consecutive state changes keep their order.
        var turn=gate.WaitAsync(ending.Token);
        return Run();
        async Task<object?> Run(){
            await turn.ConfigureAwait(false);
            try{return await Task.Run(()=>Call(method,data,chosen),ending.Token).ConfigureAwait(false);}
            finally{gate.Release();}
        }
    }

    private static IReadOnlyList<Hit> SearchLibrary(Vault lib,LocalNotes state,string query)
    {
        var marks=(state.Study["marks"] as JsonArray??new JsonArray()).OfType<JsonObject>().GroupBy(m=>m["path"]?.ToString()??"")
            .ToDictionary(g=>g.Key,g=>string.Join(' ',g.Select(x=>x["comment"]+" "+x["quote"])));
        var read=state.History.Concat((state.Study["activity"] as JsonObject??new JsonObject()).Select(p=>p.Key)).ToHashSet();
        return lib.Find(query[..Math.Min(512,query.Length)],marks.Keys.ToHashSet(),read,marks);
    }

    private object? Call(string method,JsonElement data,string? chosen)
    {
        switch(method)
        {
            case "session":return new{isPrivate=Private,css=preferences.CustomCss,portable=File.Exists(Path.Combine(AppContext.BaseDirectory,"portable.flag"))};
            case "privacy":
                bool enabled=data.GetProperty("enabled").GetBoolean();
                if(enabled==Private)return true;
                CloseBook();
                privateSession=enabled?new(){Settings=preferences.Settings.DeepClone().AsObject(),CustomCss=preferences.CustomCss}:null;
                return true;
            case "init":
                var settings=preferences.Settings.DeepClone().AsObject();
                string first=Launch==null?preferences.LastRoot:"";
                if(!string.IsNullOrEmpty(InitialRoot)){first=InitialRoot;InitialRoot=null;settings["resume"]=true;}
                var launch=Launch;Launch=null;
                bool recovered=!Private&&Profile.Recovered;
                if(recovered)Profile.Recovered=false;
                return new {launch,recovered,recent=preferences.Recent.Select(root=>new{root,name=DisplayName(root)}).ToArray(),settings,lastRoot=first};
            case "open":return Open(chosen??Param(data,"root"));
            case "save":return Save(data);
            case "home":CloseBook();preferences.LastRoot="";WriteState();return true;
            case "clear":
                CloseBook();Profile.Data=new();privateSession=null;
                Profile.ClearState();
                if(Directory.Exists(IndexDir) && !File.GetAttributes(IndexDir).HasFlag(FileAttributes.ReparsePoint))
                    foreach(string file in Directory.EnumerateFiles(IndexDir,"vault-v1-*.sqlite*"))
                        if(System.Text.RegularExpressions.Regex.IsMatch(Path.GetFileName(file),@"^vault-v1-[A-Fa-f0-9]{64}\.sqlite(?:-shm|-wal|-journal)?$"))File.Delete(file);
                return true;
        }
        if(current==null||renderer==null)throw new InvalidOperationException("请先打开笔记库。");
        switch(method)
        {
            case "obsidian":
                if(PreviewFile!=null)throw new IOException("请先打开完整笔记库。");
                var settingsText=current.Configuration("appearance.json");
                var snippets=new Dictionary<string,string>();
                try{
                    if(JsonNode.Parse(settingsText)?["enabledCssSnippets"] is JsonArray names)
                        foreach(var name in names.Take(12)){
                            var css=current.Configuration("snippets/"+name+".css");
                            if(css.Length is >0 and <=20000)snippets[name!.ToString()]=css;
                        }
                }catch(Exception ex)when(ex is JsonException or InvalidOperationException){}
                return new{appearance=settingsText,snippets,bookmarks=current.Configuration("bookmarks.json"),
                    icons=current.Configuration("plugins/obsidian-icon-folder/data.json"),
                    colors=current.Configuration("plugins/colored-folders/data.json")};
            case "collections":return CollectionRows();
            case "duplicates":return DuplicateFiles(current);
            case "chapterOrder":
                var order=new Dictionary<string,int>();
                foreach(var p in data.GetProperty("paths").EnumerateArray().Take(400)){
                    var name=p.GetString()??"";
                    if(!pages.ContainsKey(name))continue;
                    var head=current.Excerpt(name,4096);
                    if(!head.StartsWith("---",StringComparison.Ordinal))continue;
                    var m=System.Text.RegularExpressions.Regex.Match(head.Split("\n---",2)[0],@"(?im)^(?:order|chapter|weight|序号|章节)\s*:\s*[""']?(\d+)");
                    if(m.Success&&int.TryParse(m.Groups[1].Value,out var n))order[name]=n;
                }
                return order;
            case "bibliography":
                var bib=Param(data,"path");
                if(!pages.ContainsKey(bib)||Path.GetExtension(bib).ToLowerInvariant() is not (".json" or ".bib" or ".ris"))throw new IOException("请选择文献文件。");
                using(var reader=new StreamReader(current.OpenDocument(bib))){
                    if(reader.BaseStream.Length>8000000)throw new IOException("文献列表超过 8 MB。");
                    return reader.ReadToEnd();
                }
            case "compare":
                var sourcePath=Param(data,"path");
                if(!pages.ContainsKey(sourcePath)||!VaultFiles.IsNote(sourcePath))throw new IOException("请选择 Markdown 笔记。");
                var text=current.Read(sourcePath);
                if(text.Length>300_000)throw new IOException("对照最多支持每篇 30 万字符。");
                return text;
            case "graph":
                firstIndex?.GetAwaiter().GetResult();
                return current.Links();
            case "note":
                if(!pages.TryGetValue(Param(data,"path"),out var page))throw new FileNotFoundException("找不到笔记，可能已被移动。");
                string html=RenderPage(page,renderer);
                return new {html,backlinks=current.Backlinks(page.Path),page.Title,page.Path};
            case "priorSearch":
                string priorRoot=Param(data,"root");
                if(Private||!preferences.Recent.Contains(priorRoot,StringComparer.OrdinalIgnoreCase)||priorRoot==openPath)
                    throw new IOException("请选择最近打开的笔记库。");
                using(var library=new Vault(priorRoot,IndexDir)){
                    library.OpenExisting(ending.Token);
                    var state=preferences.Libraries.GetValueOrDefault(priorRoot.ToUpperInvariant())??new LocalNotes();
                    return SearchLibrary(library,state,Param(data,"query"));
                }
            case "search":
                firstIndex?.GetAwaiter().GetResult();
                var q=Param(data,"query");
                if(!Private&&data.TryGetProperty("across",out var across)&&across.ValueKind==JsonValueKind.True){
                    var roots=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                    var found=new List<object>();
                    foreach(var s in Profile.Stores.Keys.Prepend(this)){
                        if(s.Private||s.current==null||s.firstIndex is {IsCompletedSuccessfully:false}||!roots.Add(s.current.Root))continue;
                        foreach(var hit in SearchLibrary(s.current,s.Notes,q).Take(40))
                            found.Add(new {hit.Path,hit.Title,snippet=s.DisplayName(s.current.Root)+" · "+hit.Snippet,root=s.current.Root});
                    }
                    return found;
                }
                return SearchLibrary(current,Notes,q);
            case "diagnostics":
                return new {current.LastIndexMs,current.ParsedCount,current.IndexBytes,current.Workers,
                    count=pages.Count,cache=characters*2,limit=CacheLimit,ready=firstIndex?.IsCompleted??true};
            case "purgePages":
                ResetRendered();return true;
            case "rebuild":
                if(firstIndex is {IsCompleted:false})throw new IOException("请先等当前索引完成。");
                current.Index(ending.Token,force:true);UpdateFiles(current);
                send("vaultUpdated",new{root=current.Root,files=current.Files(),indexing=false,moves=MatchMovedFiles(current)});
                return true;
            case "refresh":
                current.Index(ending.Token);
                UpdateFiles(current);
                return new {moves=MatchMovedFiles(current),files=current.Files()};
            default:throw new InvalidOperationException("不支持此操作。");
        }
    }

    public byte[] Image(string path)=>(Volatile.Read(ref current)??throw new InvalidOperationException()).Asset(path);
    public Stream Media(string path)=>(Volatile.Read(ref current)??throw new InvalidOperationException()).OpenMedia(path);
    private void CloseBook()
    {
        watcher?.Dispose();watcher=null;debounce?.Dispose();debounce=null;
        indexLifetime?.Cancel();
        try{firstIndex?.GetAwaiter().GetResult();}catch(Exception){}
        firstIndex=null;indexLifetime?.Dispose();indexLifetime=null;coverMemo.Clear();
        ResetRendered();peerMoves.Clear();current?.Dispose();current=null;renderer=null;pages.Clear();
    }

    public void Dispose()
    {
        if(closed)return;
        closed=true;ending.Cancel();Profile.Stores.TryRemove(this,out _);
        gate.Wait();
        try{CloseBook();}finally{gate.Release();}
    }
}
