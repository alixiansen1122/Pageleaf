using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Data.Sqlite;

namespace Pageleaf.Core;

public record Entry(string Path, string Title, long Modified)
{
    public long Created { get; internal set; }
}
public record Hit(string Path, string Title, string Snippet);
public record GraphNode(string Path, string[] Targets, string[] Tags, string[]? Missing=null);

public sealed partial class Vault : IDisposable
{
    private readonly VaultFiles _source;
    private readonly string _database;
    private readonly bool _ephemeral;
    private readonly SqliteConnection? _keeper;
    private readonly object _indexLock = new();
    private volatile Catalog? _catalog;
    private volatile bool _disposed;
    private volatile IndexedNote[] searchable=[];
    public long IndexBytes => _ephemeral || !File.Exists(_database)?0:new FileInfo(_database).Length;
    public long LastIndexMs {get;private set;}
    public int ParsedCount {get;private set;}
    public int Workers {get;set;}=Math.Clamp(Environment.ProcessorCount/2,2,6);
    public string Root => _source.Root;
    internal void OnlyFile(string name)=>_source.SingleFile=name;

    public Vault(string root, string cacheDir, bool ephemeral = false)
    {
        _source = new VaultFiles(root);
        _ephemeral = ephemeral;
        if (ephemeral)
        {
            _database = "Pageleaf-" + Guid.NewGuid().ToString("N");
            _keeper = Connect(false); // Named shared memory only exists while a connection remains open.
            return;
        }
        string key = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(Root.ToUpperInvariant())));
        _database = _source.PrepareCache(cacheDir, $"vault-v1-{key}.sqlite");
    }

    private SqliteConnection Connect(bool readOnly)
    {
        var settings = new SqliteConnectionStringBuilder
        {
            DataSource = _database, Pooling = false,
            Mode = _ephemeral ? SqliteOpenMode.Memory : readOnly ? SqliteOpenMode.ReadOnly : SqliteOpenMode.ReadWriteCreate,
            Cache = _ephemeral ? SqliteCacheMode.Shared : SqliteCacheMode.Default,
            DefaultTimeout = 5
        };
        var db = new SqliteConnection(settings.ConnectionString);
        try
        {
            db.Open();
            if (_ephemeral)
            {
                using var command = db.CreateCommand();
                command.CommandText = "PRAGMA temp_store=MEMORY;" + (readOnly ? "PRAGMA query_only=ON;" : "");
                command.ExecuteNonQuery();
            }
            return db;
        }
        catch { db.Dispose(); throw; }
    }

    public string Read(string path)
    {
        ObjectDisposedException.ThrowIf(_disposed, this);
        return _source.ReadNote(path);
    }
    public byte[] Asset(string path)
    {
        ObjectDisposedException.ThrowIf(_disposed, this);
        return _source.ReadImage(path);
    }
    internal string Configuration(string file)=>_source.Configuration(file);
    internal string? Identity(string path)=>_source.Identity(path);
    internal string Excerpt(string path, int maxLength) => _source.Excerpt(path, maxLength);
    public Stream OpenMedia(string path)
    {
        ObjectDisposedException.ThrowIf(_disposed, this);
        return _source.OpenMedia(path);
    }
    internal Stream OpenDocument(string path)
    {
        ObjectDisposedException.ThrowIf(_disposed, this);
        return _source.OpenDocument(path);
    }

    public IReadOnlyList<Entry> Preview(CancellationToken token)
    {
        ObjectDisposedException.ThrowIf(_disposed, this);
        var entries = new List<IndexedNote>();
        var images = new List<string>();
        foreach (var (path, file) in _source.Scan(token))
        {
            if (VaultFiles.IsImage(path)) { images.Add(path); continue; }
            try
            {
                if (VaultFiles.IsNote(path) && file.Length > VaultFiles.MaxNote) continue;
                entries.Add(Basic(path, file.LastWriteTimeUtc.Ticks, file.Length));
                entries[^1].Entry.Created = new DateTimeOffset(file.CreationTimeUtc).ToUnixTimeMilliseconds();
            }
            catch (Exception e) when (VaultFiles.Skippable(e)) {}
        }
        var result = new Catalog(entries, images, token);
        if (_catalog == null) _catalog = result;
        return result.Entries;
    }

    private static IndexedNote Basic(string path, long ticks, long size) => new(
        new Entry(path, VaultFiles.IsNote(path) ? Path.GetFileNameWithoutExtension(path) : Path.GetFileName(path),
            new DateTimeOffset(ticks, TimeSpan.Zero).ToUnixTimeMilliseconds()), ticks, size, [], [], []);

    private (IndexedNote Note, string Text) Extract(string path, long ticks, long size)
    {
        if (VaultFiles.IsNote(path))
        {
            var source = _source.ReadNote(path);
            return (NoteMetadata.Parse(path, ticks, size, source), source);
        }
        var entry = Basic(path, ticks, size);
        // Index text-based documents without decoding entire binaries or opening archives.
        if (size > 2_000_000 || Path.GetExtension(path).ToLowerInvariant() is not
            (".canvas" or ".base" or ".mmd" or ".mermaid" or ".csv" or ".tsv" or ".txt" or ".json" or ".xml" or ".yaml" or ".yml" or ".tex" or ".bib" or ".ris" or ".opml" or ".puml")) return (entry, "");
        try
        {
            using var reader = new StreamReader(_source.OpenDocument(path));
            var text = reader.ReadToEnd();
            if (path.EndsWith(".canvas", StringComparison.OrdinalIgnoreCase))
            {
                using var json = JsonDocument.Parse(text);
                if (json.RootElement.ValueKind == JsonValueKind.Object &&
                    json.RootElement.TryGetProperty("nodes", out var nodes) && nodes.ValueKind == JsonValueKind.Array)
                {
                    var files = nodes.EnumerateArray().Where(n => n.ValueKind == JsonValueKind.Object &&
                        n.TryGetProperty("file", out var file) && file.ValueKind == JsonValueKind.String);
                    entry = entry with { Targets = files.Select(n => n.GetProperty("file").GetString()!)
                        .Where(p => !p.Contains('\n')).Distinct().ToArray() };
                }
            }
            return (entry, text);
        }
        catch (Exception ex) when (ex is JsonException || VaultFiles.Skippable(ex)) { return (entry, ""); }
    }

    public IReadOnlyList<Entry> Files() => _catalog?.Entries ?? [];
    public IReadOnlyList<GraphNode> Links() => _catalog?.Links ?? [];
    public IReadOnlyList<Entry> Backlinks(string path) => _catalog?.Backlinks(path) ?? [];
    public IReadOnlyList<string> Candidates(string from, string target) => _catalog?.Candidates(from, target) ?? [];
    public string? Resolve(string from, string target)
    {
        var choices = Candidates(from, target);
        return choices.Count == 1 ? choices[0] : null;
    }

    internal void OpenExisting(CancellationToken token)
    {
        if(!File.Exists(_database))throw new IOException("该库还没有本机索引，请先打开一次。");
        using var db=Connect(true);using var tx=db.BeginTransaction(deferred:true);
        using var schema=db.CreateCommand();
        schema.Transaction=tx;
        schema.CommandText="SELECT count(*) FROM pragma_table_info('notes') WHERE name='grams'";
        if(Convert.ToInt32(schema.ExecuteScalar())==0)
            throw new IOException("该库的本机索引需要升级，请先打开它一次。");
        var old=LoadMetadata(db,tx,token);
        searchable=old.Values.OrderByDescending(x=>x.Ticks).ToArray();
        _catalog=new Catalog(searchable,[],token);
        tx.Commit();
    }

    public void Index(CancellationToken token, Action<int>? progress = null,bool force=false,string? priority=null)
    {
        lock (_indexLock)
        {
            ObjectDisposedException.ThrowIf(_disposed, this);
            token.ThrowIfCancellationRequested();
            var watch=System.Diagnostics.Stopwatch.StartNew();
            using var db = Connect(false);
            using (var schema = db.CreateCommand())
            {
                schema.CommandText = Schema;
                schema.ExecuteNonQuery();
            }
            using(var migrate=db.CreateCommand()){
                migrate.CommandText="SELECT count(*) FROM pragma_table_info('notes') WHERE name='grams'";
                if(Convert.ToInt32(migrate.ExecuteScalar())==0){
                    migrate.CommandText="""
                        DROP TRIGGER IF EXISTS notes_add; DROP TRIGGER IF EXISTS notes_remove;
                        DROP TRIGGER IF EXISTS notes_update; DROP TABLE IF EXISTS tri;
                        DROP TABLE notes; VACUUM;
                        """+Environment.NewLine+Schema;
                    migrate.ExecuteNonQuery();
                }
            }
            var tx=db.BeginTransaction();
            try{
                var old = LoadMetadata(db,tx,token);
                // On a fresh disk cache, persist complete chunks for a restart. Refreshes of an
                // existing library are atomic, including cancellations and manual rebuilds.
                bool checkpoint=!_ephemeral&&old.Count==0&&searchable.Length==0;
                int parsed=0;
                var notes = new List<IndexedNote>(old.Count);
                var images = new List<string>();
                using var write = db.CreateCommand();
                write.Transaction = tx;
                write.CommandText = """
                    INSERT INTO notes(path,title,ticks,size,aliases,targets,body,tags,grams)
                    VALUES($path,$title,$ticks,$size,$aliases,$targets,$body,$tags,$grams)
                    ON CONFLICT(path) DO UPDATE SET title=excluded.title,ticks=excluded.ticks,size=excluded.size,
                        aliases=excluded.aliases,targets=excluded.targets,body=excluded.body,tags=excluded.tags,grams=excluded.grams
                    """;
                foreach (string key in new[] { "$path", "$title", "$aliases", "$targets", "$body", "$tags" })
                    write.Parameters.Add(key, SqliteType.Text);
                write.Parameters.Add("$ticks", SqliteType.Integer);
                write.Parameters.Add("$size", SqliteType.Integer);
                write.Parameters.Add("$grams",SqliteType.Blob);
                write.Prepare();
                var pending=new List<(string Path,long Ticks,long Size,long Created)>();
                foreach(var (path,file) in _source.Scan(token)){
                    ObjectDisposedException.ThrowIf(_disposed,this);
                    if(VaultFiles.IsImage(path)){images.Add(path);continue;}
                    try{
                        long size=file.Length,ticks=file.LastWriteTimeUtc.Ticks;
                        if(VaultFiles.IsNote(path)&&size>VaultFiles.MaxNote)continue;
                        long created=new DateTimeOffset(file.CreationTimeUtc).ToUnixTimeMilliseconds();
                        if(!force&&old.TryGetValue(path,out var cached)&&cached.Ticks==ticks&&cached.Size==size){
                            cached.Entry.Created=created;notes.Add(cached);old.Remove(path);
                        }else pending.Add((path,ticks,size,created));
                    }catch(Exception ex)when(VaultFiles.Skippable(ex)){}
                }
                if(!string.IsNullOrEmpty(priority))pending=pending.OrderByDescending(f=>f.Path.StartsWith(priority,StringComparison.OrdinalIgnoreCase)).ToList();
                var options=new ParallelOptions{CancellationToken=token,MaxDegreeOfParallelism=Math.Clamp(Workers,1,8)};
                // The database writer owns the transaction. Only read and parse in parallel.
                for(int start=0;start<pending.Count;){
                    int end=start;long bytes=0;
                    do{bytes+=pending[end++].Size;}
                    while(end<pending.Count&&end-start<256&&bytes+pending[end].Size<12*1024*1024);
                    var batch=new (IndexedNote Item,string Body)?[end-start];
                    Parallel.For(start,end,options,i=>{
                        var f=pending[i];
                        try{
                            var (item,body)=Extract(f.Path,f.Ticks,f.Size);
                            item.Entry.Created=f.Created;
                            batch[i-start]=(item with {Grams=Grams(body)},body);
                        }catch(Exception ex)when(VaultFiles.Skippable(ex)){}
                    });
                    foreach(var result in batch){
                        token.ThrowIfCancellationRequested();
                        if(result is not {} record)continue;
                        var (item,body)=record;
                        write.Parameters[0].Value=item.Entry.Path;
                        write.Parameters[1].Value=item.Entry.Title;
                        write.Parameters[2].Value=string.Join('\n',item.Aliases);
                        write.Parameters[3].Value=string.Join('\n',item.Targets);
                        write.Parameters[4].Value=body;
                        write.Parameters[5].Value=string.Join('\n',item.Tags);
                        write.Parameters[6].Value=item.Ticks;
                        write.Parameters[7].Value=item.Size;
                        write.Parameters[8].Value=item.Grams;
                        write.ExecuteNonQuery();
                        old.Remove(item.Entry.Path);notes.Add(item);parsed++;
                        if(notes.Count%64==0)progress?.Invoke(notes.Count);
                    }
                    if(checkpoint&&end/4096!=start/4096&&end<pending.Count){
                        tx.Commit();tx.Dispose();tx=db.BeginTransaction();write.Transaction=tx;
                    }
                    start=end;
                }
                using var delete = db.CreateCommand();
                delete.Transaction = tx;
                delete.CommandText = "DELETE FROM notes WHERE path=$path";
                var removed = delete.Parameters.Add("$path", SqliteType.Text);
                foreach (var missing in old.Keys)
                {
                    token.ThrowIfCancellationRequested();
                    removed.Value = missing;
                    delete.ExecuteNonQuery();
                }
                var next = new Catalog(notes, images, token);
                token.ThrowIfCancellationRequested();
                ObjectDisposedException.ThrowIf(_disposed, this);
                tx.Commit();
                searchable=notes.OrderByDescending(n=>n.Ticks).ThenBy(n=>n.Entry.Path,StringComparer.Ordinal).ToArray();
                _catalog = next;
                LastIndexMs=watch.ElapsedMilliseconds;ParsedCount=parsed;
                lock(recentQueries)recentQueries.Clear();
                progress?.Invoke(notes.Count);
            }finally{tx.Dispose();}
        }
    }

    private static Dictionary<string, IndexedNote> LoadMetadata(SqliteConnection db, SqliteTransaction tx, CancellationToken token)
    {
        var old = new Dictionary<string, IndexedNote>(StringComparer.Ordinal);
        using var cmd = db.CreateCommand();
        cmd.Transaction = tx;
        cmd.CommandText = "SELECT path,title,ticks,size,aliases,targets,tags,grams FROM notes";
        using var rows = cmd.ExecuteReader();
        while (rows.Read())
        {
            token.ThrowIfCancellationRequested();
            long ticks = rows.GetInt64(2);
            var entry = new Entry(rows.GetString(0), rows.GetString(1), new DateTimeOffset(ticks, TimeSpan.Zero).ToUnixTimeMilliseconds());
            old.Add(entry.Path, new IndexedNote(entry, ticks, rows.GetInt64(3),
                rows.GetString(4).Split('\n', StringSplitOptions.RemoveEmptyEntries),
                rows.GetString(5).Split('\n', StringSplitOptions.RemoveEmptyEntries),
                rows.GetString(6).Split('\n', StringSplitOptions.RemoveEmptyEntries)){Grams=(byte[])rows[7]});
        }
        return old;
    }

    // A compact two-character filter rules out misses. Every candidate is checked against the text.
    private static int Bucket(char a,char b)=> (int)(((uint)char.ToUpperInvariant(a)*2654435761u+
        (uint)char.ToUpperInvariant(b)*2246822519u)>>20);
    private static byte[] Grams(string text){
        if(text.Length<2)return [];
        var bits=new byte[512];
        for(int i=1;i<text.Length;i++){
            int k=Bucket(text[i-1],text[i]);bits[k>>3]|=(byte)(1<<(k&7));
        }
        return bits;
    }
    public IReadOnlyList<Hit> Search(string query,int limit=80)
    {
        ObjectDisposedException.ThrowIf(_disposed,this);
        if(string.IsNullOrWhiteSpace(query))return [];
        string q=query.Trim();
        if(limit<1||q.Length==0||q.Contains('\0'))return [];
        var keys=new List<int>();
        for(int i=1;i<Math.Min(q.Length,40);i++)
            if(!char.IsSurrogate(q[i-1])&&!char.IsSurrogate(q[i]))keys.Add(Bucket(q[i-1],q[i]));
        var notes=searchable;
        using var db=Connect(true);
        using var cmd=db.CreateCommand();
        cmd.CommandText="SELECT body FROM notes WHERE path=$p";
        var p=cmd.Parameters.Add("$p",SqliteType.Text);cmd.Prepare();
        var hits=new List<Hit>();const StringComparison cmp=StringComparison.OrdinalIgnoreCase;
        for(int priority=0;priority<4;priority++){
            foreach(var n in notes){
                string path=n.Entry.Path,title=n.Entry.Title;
                int rank=title.Equals(q,cmp)?0:title.Contains(q,cmp)?1:2;
                if(priority>=2&&rank==2){
                    rank=3;
                    foreach(var alias in n.Aliases)if(alias.Contains(q,cmp)){rank=2;break;}
                }
                if(rank!=priority)continue;
                bool match=rank<3||path.Contains(q,cmp);
                if(!match&&keys.Count>0){
                    if(n.Grams.Length==0)continue;
                    bool miss=false;
                    foreach(int k in keys)if((n.Grams[k>>3]&(1<<(k&7)))==0){miss=true;break;}
                    if(miss)continue;
                }
                p.Value=path;
                if(cmd.ExecuteScalar() is not string body)continue;
                int at=body.IndexOf(q,cmp);
                if(!match&&at<0)continue;
                int start=Math.Max(0,at-36);
                hits.Add(new(path,title,body[start..Math.Min(body.Length,start+120)].Replace('\r',' ').Replace('\n',' ').Trim()));
                if(hits.Count>=limit)return hits;
            }
        }
        return hits;
    }

    internal IEnumerable<(string Path, string Title, long Ticks, long Size, string Tags, string Excerpt)> QueryRows(bool tasks)
    {
        ObjectDisposedException.ThrowIf(_disposed, this);
        using var db = Connect(true);
        using var cmd = db.CreateCommand();
        cmd.CommandText = """
            SELECT path,title,ticks,size,tags,
               CASE WHEN $tasks OR substr(body,1,3)='---' THEN substr(body,1,$limit) ELSE '' END
            FROM notes ORDER BY path COLLATE NOCASE
            """;
        cmd.Parameters.AddWithValue("$tasks", tasks);
        cmd.Parameters.AddWithValue("$limit", tasks ? 64_000 : 8192);
        using var rows = cmd.ExecuteReader();
        while (rows.Read()) yield return (rows.GetString(0), rows.GetString(1), rows.GetInt64(2),
            rows.GetInt64(3), rows.GetString(4), rows.GetString(5));
    }

    public void Dispose()
    {
        _disposed = true;
        _keeper?.Dispose();
    }

    private const string Schema = """
        PRAGMA journal_mode=WAL;
        PRAGMA synchronous=NORMAL;
        CREATE TABLE IF NOT EXISTS notes(
            id INTEGER PRIMARY KEY, path TEXT NOT NULL UNIQUE, title TEXT NOT NULL,
            ticks INTEGER NOT NULL, size INTEGER NOT NULL, aliases TEXT NOT NULL,
            targets TEXT NOT NULL, body TEXT NOT NULL, tags TEXT NOT NULL, grams BLOB NOT NULL
        );
        """;
}
