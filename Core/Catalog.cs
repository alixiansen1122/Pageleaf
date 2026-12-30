namespace Pageleaf.Core;

// Construct off the UI thread, publish as a unit. Readers never observe a half-rebuilt graph.
internal sealed class Catalog
{
    private static readonly StringComparer IgnoreCase = StringComparer.OrdinalIgnoreCase;
    private readonly Dictionary<string, string> _files = new(IgnoreCase);
    private readonly Dictionary<string, List<string>> _names = new(IgnoreCase);
    private readonly Dictionary<string, List<string>> _aliases = new(IgnoreCase);
    private readonly Dictionary<string, List<Entry>> _incoming = new(IgnoreCase);
    internal IReadOnlyList<Entry> Entries { get; }
    internal IReadOnlyList<GraphNode> Links { get; }

    internal Catalog(IReadOnlyCollection<IndexedNote> notes, IEnumerable<string> images, CancellationToken token)
    {
        Entries = notes.Select(n => n.Entry).OrderBy(n => n.Path, IgnoreCase).ToArray();
        foreach (var note in notes)
        {
            token.ThrowIfCancellationRequested();
            AddFile(note.Entry.Path);
            foreach (var alias in note.Aliases) Add(_aliases, alias, note.Entry.Path);
        }
        foreach (string image in images) AddFile(image);
        var nodes = new List<GraphNode>(notes.Count);
        foreach (var note in notes)
        {
            token.ThrowIfCancellationRequested();
            var linked = new HashSet<string>(IgnoreCase);
            var missing = new List<string>();
            foreach (var target in note.Targets)
            {
                var options = Candidates(note.Entry.Path, target);
                if(options.Count==0)missing.Add(target);
                if (options.Count == 1 && VaultFiles.IsDocument(options[0]) &&
                    !IgnoreCase.Equals(options[0], note.Entry.Path) && linked.Add(options[0]))
                    Add(_incoming, options[0], note.Entry);
            }
            nodes.Add(new GraphNode(note.Entry.Path, linked.ToArray(), note.Tags,missing.ToArray()));
        }
        Links = nodes;
        foreach (var incoming in _incoming.Values)
            incoming.Sort((a, b) => IgnoreCase.Compare(a.Path, b.Path));
    }

    private static void Add<T>(Dictionary<string, List<T>> map, string key, T value)
    {
        if (!map.TryGetValue(key, out var values)) map.Add(key, values = []);
        values.Add(value);
    }

    private void AddFile(string path)
    {
        _files[path] = path;
        Add(_names, Path.GetFileName(path), path);
        if (VaultFiles.IsNote(path)) Add(_names, Path.GetFileNameWithoutExtension(path), path);
    }

    internal IReadOnlyList<Entry> Backlinks(string path) =>
        _incoming.TryGetValue(path, out var matches) ? matches.AsReadOnly() : [];

    private string? Exact(string name)
    {
        if (_files.TryGetValue(name, out string? direct)) return direct;
        return _files.GetValueOrDefault(name + ".md");
    }

    internal IReadOnlyList<string> Candidates(string from, string target)
    {
        if (string.IsNullOrWhiteSpace(target)) return _files.TryGetValue(from, out var self) ? [self] : [];
        string name = Uri.UnescapeDataString(target.Trim()).Replace('\\', '/');
        if (name.Length == 0 || name.StartsWith('/') || name.Contains(':') || name.Contains('\0')) return [];
        int slash = from.LastIndexOf('/');
        string folder = slash < 0 ? "" : from[..(slash + 1)];
        if (name.Split('/').Any(p => p is "." or ".."))
        {
            var parts = folder.Split('/', StringSplitOptions.RemoveEmptyEntries).ToList();
            foreach (var part in name.Split('/'))
            {
                if (part is "." or "") continue;
                if (part != "..") parts.Add(part);
                else if (parts.Count > 0) parts.RemoveAt(parts.Count - 1);
                else return [];
            }
            return Exact(string.Join('/', parts)) is string relative ? [relative] : [];
        }
        if (Exact(folder + name) is string local) return [local];
        if (name.Contains('/') && Exact(name) is string root) return [root];
        // Obsidian shortest-unique paths can be suffixes of a longer relative path.
        if (_names.TryGetValue(Path.GetFileName(name), out var files))
        {
            if (!name.Contains('/')) return files.Order(IgnoreCase).ToArray();
            var suffix = "/" + name;
            var matches = files.Where(p => p.EndsWith(suffix, StringComparison.OrdinalIgnoreCase)
                || p.EndsWith(suffix + ".md", StringComparison.OrdinalIgnoreCase)).Order(IgnoreCase).ToArray();
            if (matches.Length != 0) return matches;
        }
        return _aliases.TryGetValue(name, out var aliases) ? aliases.Order(IgnoreCase).ToArray() : [];
    }
}
