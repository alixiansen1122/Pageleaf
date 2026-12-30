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

    public void Index(CancellationToken token, Action<int>? progress = null)
    {
        lock (_indexLock)
        {
            ObjectDisposedException.ThrowIf(_disposed, this);
            token.ThrowIfCancellationRequested();
            using var db = Connect(false);
            using (var schema = db.CreateCommand())
            {
                schema.CommandText = Schema;
                schema.ExecuteNonQuery();
            }
            using var tx = db.BeginTransaction();
            // Upgrade the original local cache once. Never migrate the source folder.
            using (var migrate = db.CreateCommand())
            {
                migrate.Transaction = tx;
                migrate.CommandText = "SELECT COUNT(*) FROM pragma_table_info('notes') WHERE name='tags'";
                if (Convert.ToInt32(migrate.ExecuteScalar()) == 0)
                {
                    migrate.CommandText = "ALTER TABLE notes ADD COLUMN tags TEXT NOT NULL DEFAULT ''; DELETE FROM notes;";
                    migrate.ExecuteNonQuery();
                }
            }
            var old = LoadMetadata(db, tx, token);
            var notes = new List<IndexedNote>(old.Count);
            var images = new List<string>();
            using var write = db.CreateCommand();
            write.Transaction = tx;
            write.CommandText = """
                INSERT INTO notes(path,title,ticks,size,aliases,targets,body,tags)
                VALUES($path,$title,$ticks,$size,$aliases,$targets,$body,$tags)
                ON CONFLICT(path) DO UPDATE SET title=excluded.title,ticks=excluded.ticks,size=excluded.size,
                    aliases=excluded.aliases,targets=excluded.targets,body=excluded.body,tags=excluded.tags
                """;
            foreach (string key in new[] { "$path", "$title", "$aliases", "$targets", "$body", "$tags" })
                write.Parameters.Add(key, SqliteType.Text);
            write.Parameters.Add("$ticks", SqliteType.Integer);
            write.Parameters.Add("$size", SqliteType.Integer);
            write.Prepare();
            foreach (var (path, file) in _source.Scan(token))
            {
                ObjectDisposedException.ThrowIf(_disposed, this);
                if (VaultFiles.IsImage(path)) { images.Add(path); continue; }
                try
                {
                    long size = file.Length;
                    if (VaultFiles.IsNote(path) && size > VaultFiles.MaxNote) continue;
                    long ticks = file.LastWriteTimeUtc.Ticks;
                    if (old.TryGetValue(path, out var cached) && cached.Ticks == ticks && cached.Size == size)
                        notes.Add(cached);
                    else
                    {
                        var (item, body) = Extract(path, ticks, size);
                        write.Parameters["$path"].Value = path;
                        write.Parameters["$title"].Value = item.Entry.Title;
                        write.Parameters["$ticks"].Value = ticks;
                        write.Parameters["$size"].Value = size;
                        write.Parameters["$aliases"].Value = string.Join('\n', item.Aliases);
                        write.Parameters["$targets"].Value = string.Join('\n', item.Targets);
                        write.Parameters["$tags"].Value = string.Join('\n', item.Tags);
                        write.Parameters["$body"].Value = body;
                        write.ExecuteNonQuery();
                        notes.Add(item);
                    }
                    notes[^1].Entry.Created = new DateTimeOffset(file.CreationTimeUtc).ToUnixTimeMilliseconds();
                    old.Remove(path);
                }
                catch (Exception ex) when (VaultFiles.Skippable(ex)) { continue; }
                if (notes.Count % 64 == 0) progress?.Invoke(notes.Count);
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
            _catalog = next;
            lock(recentQueries)recentQueries.Clear();
            progress?.Invoke(notes.Count);
        }
    }

    private static Dictionary<string, IndexedNote> LoadMetadata(SqliteConnection db, SqliteTransaction tx, CancellationToken token)
    {
        var old = new Dictionary<string, IndexedNote>(StringComparer.Ordinal);
        using var cmd = db.CreateCommand();
        cmd.Transaction = tx;
        cmd.CommandText = "SELECT path,title,ticks,size,aliases,targets,tags FROM notes";
        using var rows = cmd.ExecuteReader();
        while (rows.Read())
        {
            token.ThrowIfCancellationRequested();
            long ticks = rows.GetInt64(2);
            var entry = new Entry(rows.GetString(0), rows.GetString(1), new DateTimeOffset(ticks, TimeSpan.Zero).ToUnixTimeMilliseconds());
            old.Add(entry.Path, new IndexedNote(entry, ticks, rows.GetInt64(3),
                rows.GetString(4).Split('\n', StringSplitOptions.RemoveEmptyEntries),
                rows.GetString(5).Split('\n', StringSplitOptions.RemoveEmptyEntries),
                rows.GetString(6).Split('\n', StringSplitOptions.RemoveEmptyEntries)));
        }
        return old;
    }

    public IReadOnlyList<Hit> Search(string query, int limit = 80)
    {
        ObjectDisposedException.ThrowIf(_disposed, this);
        if (_catalog is null || limit <= 0 || string.IsNullOrWhiteSpace(query)) return [];
        string q = query.Trim();
        if (q.Contains('\0')) return [];
        bool useFts = q.EnumerateRunes().Take(3).Count() == 3;
        using var db = Connect(true);
        using var cmd = db.CreateCommand();
        // A trigram index cannot represent single characters or two-character Chinese words.
        // INSTR also treats punctuation such as % and _ literally, like the quoted FTS phrase.
        string source = useFts ? "notes n JOIN tri ON tri.rowid=n.id" : "notes n";
        string condition = useFts ? "tri MATCH $phrase" :
            "instr(lower(n.title),lower($q)) OR instr(lower(n.path),lower($q)) OR instr(lower(n.aliases),lower($q)) OR instr(lower(n.body),lower($q))";
        string rank = useFts ? "tri.rank," : "";
        cmd.CommandText = $"""
            SELECT n.path, n.title, substr(n.body, max(1, instr(lower(n.body), lower($q))-36), 120)
            FROM {source} WHERE {condition}
            ORDER BY CASE WHEN n.title=$q COLLATE NOCASE THEN 0
                          WHEN instr(lower(n.title),lower($q)) THEN 1
                          WHEN instr(lower(n.aliases),lower($q)) THEN 2 ELSE 3 END,
                     {rank} n.ticks DESC, n.path
            LIMIT $limit
            """;
        cmd.Parameters.AddWithValue("$q", q);
        cmd.Parameters.AddWithValue("$limit", limit);
        if (useFts) cmd.Parameters.AddWithValue("$phrase", "\"" + q.Replace("\"", "\"\"") + "\"");
        using var rows = cmd.ExecuteReader();
        var results = new List<Hit>();
        while (rows.Read())
        {
            string preview = rows.GetString(2).Replace('\r', ' ').Replace('\n', ' ').Trim();
            results.Add(new Hit(rows.GetString(0), rows.GetString(1), preview));
        }
        return results;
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
            targets TEXT NOT NULL, body TEXT NOT NULL, tags TEXT NOT NULL
        );
        CREATE VIRTUAL TABLE IF NOT EXISTS tri USING fts5(
            title, path, aliases, body, content='notes', content_rowid='id', tokenize='trigram'
        );
        CREATE TRIGGER IF NOT EXISTS notes_add AFTER INSERT ON notes BEGIN
            INSERT INTO tri(rowid,title,path,aliases,body) VALUES(new.id,new.title,new.path,new.aliases,new.body);
        END;
        CREATE TRIGGER IF NOT EXISTS notes_remove AFTER DELETE ON notes BEGIN
            INSERT INTO tri(tri,rowid,title,path,aliases,body) VALUES('delete',old.id,old.title,old.path,old.aliases,old.body);
        END;
        CREATE TRIGGER IF NOT EXISTS notes_update AFTER UPDATE ON notes BEGIN
            INSERT INTO tri(tri,rowid,title,path,aliases,body) VALUES('delete',old.id,old.title,old.path,old.aliases,old.body);
            INSERT INTO tri(rowid,title,path,aliases,body) VALUES(new.id,new.title,new.path,new.aliases,new.body);
        END;
        """;
}
