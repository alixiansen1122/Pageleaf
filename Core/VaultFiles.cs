using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace Pageleaf.Core;

// All vault I/O comes through this class. Nothing here opens a source file for writing.
internal sealed class VaultFiles
{
    private const FileAttributes Excluded = FileAttributes.ReparsePoint | FileAttributes.Hidden |
                                            FileAttributes.System | FileAttributes.Offline;
    internal const int MaxNote = 32 * 1024 * 1024;
    private const int MaxAsset = 64 * 1024 * 1024;
    private static readonly string[] ImageExtensions = [".png", ".jpg", ".jpeg", ".gif", ".bmp", ".webp", ".avif"];
    internal static bool IsMedia(string path) => Path.GetExtension(path).ToLowerInvariant() is
        ".pdf" or ".mp3" or ".mp4" or ".m4a" or ".wav" or ".ogg" or ".webm" or ".flac";
    internal static bool IsDocument(string path) => IsNote(path) || IsMedia(path) ||
        Path.GetExtension(path).ToLowerInvariant() is ".canvas" or ".excalidraw" or ".base" or ".epub"
            or ".docx" or ".csv" or ".tsv" or ".xlsx" or ".mmd" or ".mermaid"
            or ".txt" or ".json" or ".xml" or ".yaml" or ".yml" or ".opml" or ".fb2" or ".tex" or ".svg"
            or ".html" or ".htm" or ".ipynb" or ".bib" or ".ris" or ".mm" or ".drawio" or ".puml"
            or ".pptx" or ".odt" or ".zip" or ".cbz" or ".xmind";
    internal static bool IsImage(string path) => ImageExtensions.Contains(Path.GetExtension(path), StringComparer.OrdinalIgnoreCase);
    internal static bool IsNote(string path) => path.EndsWith(".md", StringComparison.OrdinalIgnoreCase);
    internal static bool Skippable(Exception e) => e is IOException or UnauthorizedAccessException or DecoderFallbackException;
    internal string Root { get; }
    internal string? SingleFile {get;set;}

    internal VaultFiles(string root)
    {
        Root = LocalPath(root);
        CheckDirectories(Root);
    }

    internal string PrepareCache(string directory, string name)
    {
        string cache = LocalPath(directory);
        if (Within(Root, cache))
            throw new ArgumentException("为保护原笔记，请将缓存目录设在笔记库之外。");
        CheckDirectories(cache, allowMissing: true);
        Directory.CreateDirectory(cache);
        CheckDirectories(cache);
        string db = Path.Combine(cache, name);
        foreach (string suffix in new[] { "", "-wal", "-shm", "-journal" })
        {
            try { RejectLink(File.GetAttributes(db + suffix)); }
            catch (FileNotFoundException) { }
        }
        return db;
    }

    private static string LocalPath(string value)
    {
        if (string.IsNullOrWhiteSpace(value) || !Path.IsPathFullyQualified(value)
            || (OperatingSystem.IsWindows() && (value[1] != ':' || value.AsSpan(2).Contains(':'))))
            throw new ArgumentException("请选择本地磁盘上的完整文件夹路径。");
        var path = Path.TrimEndingDirectorySeparator(Path.GetFullPath(value));
        if (OperatingSystem.IsWindows() &&
            new DriveInfo(Path.GetPathRoot(path)!).DriveType is not (DriveType.Fixed or DriveType.Removable or DriveType.Ram))
            throw new ArgumentException("请使用本地磁盘或移动硬盘。");
        return path;
    }

    private static bool Within(string parent, string path)
    {
        string relative = Path.GetRelativePath(parent, path);
        return !Path.IsPathRooted(relative) && relative != ".." &&
               !relative.StartsWith(".." + Path.DirectorySeparatorChar, StringComparison.Ordinal);
    }

    private static void RejectLink(FileAttributes attr)
    {
        if ((attr & FileAttributes.ReparsePoint) != 0)
            throw new UnauthorizedAccessException("不允许通过目录联接或符号链接访问笔记。");
    }

    private static void CheckDirectories(string directory, bool allowMissing = false)
    {
        string current = Path.GetPathRoot(directory)!;
        foreach (var segment in directory[current.Length..].Split(Path.DirectorySeparatorChar, StringSplitOptions.RemoveEmptyEntries))
        {
            if (segment.EndsWith(' ') || segment.EndsWith('.'))
                throw new UnauthorizedAccessException("无效目录路径。");
            current = Path.Combine(current, segment);
            try
            {
                var attr = File.GetAttributes(current);
                RejectLink(attr);
                if (!attr.HasFlag(FileAttributes.Directory)) throw new DirectoryNotFoundException(current);
            }
            catch (FileNotFoundException) when (allowMissing) { return; }
            catch (DirectoryNotFoundException) when (allowMissing) { return; }
        }
    }

    internal IEnumerable<(string Path, FileInfo Info)> Scan(CancellationToken token)
    {
        CheckDirectories(Root);
        if(SingleFile is string name){
            if(Path.GetFileName(name)!=name||!IsDocument(name))yield break;
            var file=new FileInfo(Path.Combine(Root,name));
            if(file.Exists&&!file.Name.StartsWith('.')&&(file.Attributes&Excluded)==0)
                yield return (name,file);
            yield break;
        }
        var todo = new Stack<DirectoryInfo>();
        todo.Push(new DirectoryInfo(Root));
        var options = new EnumerationOptions { AttributesToSkip = Excluded, IgnoreInaccessible = false };
        while (todo.TryPop(out var dir))
        {
            token.ThrowIfCancellationRequested();
            FileSystemInfo[] items;
            try
            {
                RejectLink(File.GetAttributes(dir.FullName));
                items = dir.GetFileSystemInfos("*", options);
            }
            catch (Exception ex) when (dir.FullName != Root && Skippable(ex)) { continue; }
            foreach (var item in items)
            {
                token.ThrowIfCancellationRequested();
                if (item.Name.StartsWith('.') || (item.Attributes & Excluded) != 0) continue;
                if (item is DirectoryInfo child)
                {
                    if (!child.Name.Equals("node_modules", StringComparison.OrdinalIgnoreCase)) todo.Push(child);
                }
                else if (item is FileInfo file && (IsImage(item.Name) || IsDocument(item.Name)))
                    yield return (Path.GetRelativePath(Root, file.FullName).Replace('\\', '/'), file);
            }
        }
    }

    internal string ReadNote(string path)
    {
        if (!IsNote(path)) throw new UnauthorizedAccessException("仅可打开 Markdown 笔记。");
        using var file = Open(path, MaxNote);
        byte[] bytes = new byte[checked((int)file.Length)];
        file.ReadExactly(bytes);
        ReadOnlySpan<byte> text = bytes;
        if (text.StartsWith(Encoding.UTF8.Preamble)) text = text[3..];
        return StrictUtf8.GetString(text);
    }

    private static readonly UTF8Encoding StrictUtf8 = new(false, true);

    internal string Excerpt(string path, int maxLength)
    {
        if (!IsNote(path)) throw new UnauthorizedAccessException("只能预览笔记。");
        using var reader = new StreamReader(Open(path, MaxNote));
        char[] buffer = new char[Math.Clamp(maxLength, 1, 8192)];
        return new string(buffer, 0, reader.ReadBlock(buffer, 0, buffer.Length));
    }

    // Do not give the WebView general file access. Only the media handler may
    // obtain a range-capable stream, and it can never open a note or directory.
    internal Stream OpenMedia(string path)
    {
        if (!IsMedia(path)) throw new UnauthorizedAccessException("不是可播放的本地附件。");
        return Open(path, long.MaxValue);
    }

    internal Stream OpenDocument(string path)
    {
        if (!IsDocument(path) || IsMedia(path) || IsNote(path))
            throw new UnauthorizedAccessException("不支持此文档类型。");
        long max = Path.GetExtension(path).ToLowerInvariant() is ".docx" or ".epub" or ".xlsx" or ".pptx" or ".odt" or ".zip" or ".cbz" or ".xmind"
            ? 256L * 1024 * 1024 : MaxNote;
        return Open(path, max);
    }

    internal byte[] ReadImage(string path)
    {
        if (!IsImage(path)) throw new UnauthorizedAccessException("仅可打开本地图片。");
        using var file = Open(path, MaxAsset);
        byte[] image = new byte[checked((int)file.Length)];
        file.ReadExactly(image);
        return image;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct FileInformation
    {
        public uint Attributes,CreationLow,CreationHigh,AccessLow,AccessHigh,WriteLow,WriteHigh;
        public uint Volume,SizeHigh,SizeLow,Links,IndexHigh,IndexLow;
    }

    [DllImport("kernel32.dll",ExactSpelling=true)]
    private static extern bool GetFileInformationByHandle(SafeFileHandle handle,out FileInformation info);

    internal string? Identity(string path)
    {
        if(!OperatingSystem.IsWindows()||!IsDocument(path))return null;
        try{
            using var stream=Open(path,long.MaxValue);
            if(!GetFileInformationByHandle(stream.SafeFileHandle,out var info)||info.Links!=1||
               (info.IndexHigh==0&&info.IndexLow==0))return null;
            return $"{info.Volume:X8}{info.IndexHigh:X8}{info.IndexLow:X8}{info.CreationHigh:X8}{info.CreationLow:X8}";
        }catch(IOException){return null;}catch(UnauthorizedAccessException){return null;}
    }

    internal string Fingerprint(string path,long limit)
    {
        if(!IsDocument(path)&&!IsImage(path))throw new InvalidDataException();
        using var stream=Open(path,limit);
        return Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(stream));
    }

    internal string Configuration(string file)
    {
        if(SingleFile!=null)return "";
        if(file is not ("appearance.json" or "bookmarks.json" or "plugins/obsidian-icon-folder/data.json" or "plugins/colored-folders/data.json")
            && !System.Text.RegularExpressions.Regex.IsMatch(file,@"^snippets/[\p{L}\p{N} _-]{1,80}\.css$"))return "";
        try{
            using var reader=new StreamReader(Open(".obsidian/"+file,524288,true));
            return reader.ReadToEnd();
        }catch(Exception ex)when(Skippable(ex)){return "";}
    }
    private FileStream Open(string path, long limit,bool config=false)
    {
        if(SingleFile!=null&&!path.Equals(SingleFile,StringComparison.OrdinalIgnoreCase))
            throw new UnauthorizedAccessException("单文件预览不能读取相邻文件。");
        if (string.IsNullOrWhiteSpace(path) || Path.IsPathRooted(path) || path.Contains(':') || path.Contains('\\'))
            throw new UnauthorizedAccessException("无效的笔记路径。");
        CheckDirectories(Root);
        var current = Root;
        foreach (string segment in path.Split('/'))
        {
            if (segment.Length == 0 || (segment.StartsWith('.')&&!(config&&current==Root&&segment==".obsidian")) || segment.EndsWith(' ') || segment.EndsWith('.') ||
                segment.Equals("node_modules", StringComparison.OrdinalIgnoreCase) ||
                segment.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0)
                throw new UnauthorizedAccessException("无效的笔记路径。");
            current = Path.Combine(current, segment);
            if ((File.GetAttributes(current) & Excluded) != 0)
                throw new UnauthorizedAccessException("不允许访问隐藏文件、联接或符号链接。");
        }
        if (!Within(Root, current)) throw new UnauthorizedAccessException("路径位于笔记库之外。");
        var stream = new FileStream(current, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete,
                                    4096, FileOptions.SequentialScan);
        try
        {
            // Also verify the opened handle. A directory could be replaced between stat and open.
            if (OperatingSystem.IsWindows())
            {
                var final = new StringBuilder(current.Length + 32);
                uint length = GetFinalPathNameByHandleW(stream.SafeFileHandle, final, (uint)final.Capacity, 0);
                if (length == 0 || length >= final.Capacity ||
                    !string.Equals(final.ToString(), @"\\?\" + current, StringComparison.OrdinalIgnoreCase))
                    throw new UnauthorizedAccessException("无法确认文件位于笔记库内。");
            }
            if (stream.Length > limit) throw new IOException($"文件超过 {limit / 1048576} MB，无法预览。");
            return stream;
        }
        catch { stream.Dispose(); throw; }
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, ExactSpelling = true, SetLastError = true)]
    private static extern uint GetFinalPathNameByHandleW(SafeFileHandle file, [Out] StringBuilder path, uint length, uint flags);
}
