using System.Collections.Concurrent;
using System.Diagnostics;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using Pageleaf.Core;
using static Pageleaf.Tests.Core.Program;

namespace Pageleaf.Tests.Core;

internal static class ReadOnlyChecks
{
    internal static void Junction(string root, string outside, string cache)
    {
        string link = Path.Combine(root, "越界");
        // New-Item creates a local junction on NTFS without requiring developer mode.
        // All names come from our random temporary directory, never from command-line input.
        var psi = new ProcessStartInfo
        {
            FileName = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"),
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardError = true
        };
        psi.ArgumentList.Add("-NoProfile");
        psi.ArgumentList.Add("-NonInteractive");
        psi.ArgumentList.Add("-Command");
        psi.ArgumentList.Add("New-Item -ItemType Junction -Path $env:PAGELEAF_LINK -Target $env:PAGELEAF_OUTSIDE -ErrorAction Stop | Out-Null");
        psi.Environment["PAGELEAF_LINK"] = link;
        psi.Environment["PAGELEAF_OUTSIDE"] = outside;
        if (!File.Exists(psi.FileName)) { Skip("Windows PowerShell missing for junction fixture"); return; }
        using var process = Process.Start(psi)!;
        var errors = process.StandardError.ReadToEnd();
        process.WaitForExit();
        if (process.ExitCode != 0)
        {
            Skip("Cannot create junction. " + errors.Trim());
            return;
        }
        Assert(File.GetAttributes(link).HasFlag(FileAttributes.ReparsePoint), "real junction");
        try
        {
            using var v = new Vault(root, cache);
            v.Index(default);
            Assert(v.Search("越界不可见").Count == 0, "ignore junction when indexing");
            try { v.Read("越界/目录外.md"); throw new InvalidOperationException("Read through junction"); }
            catch (UnauthorizedAccessException) { Assert(true, "reject junction during read"); }
            try { using var other = new Vault(link, cache); throw new InvalidOperationException("Junction root accepted"); }
            catch (UnauthorizedAccessException) { Assert(true, "reject junction root"); }
        }
        finally { Directory.Delete(link, recursive: false); }
    }

    internal static void Run(string root, string readOnlyFile, Action exercise)
    {
        var dir = new DirectoryInfo(root);
        var previous = File.GetAttributes(readOnlyFile);
        var acl = dir.GetAccessControl(AccessControlSections.Access);
        FileSystemAccessRule? applied = null;
        try
        {
            File.SetAttributes(readOnlyFile, previous | FileAttributes.ReadOnly);
            Assert(File.GetAttributes(readOnlyFile).HasFlag(FileAttributes.ReadOnly), "read-only file attribute");
            using var identity = WindowsIdentity.GetCurrent();
            var denyWrite = new FileSystemAccessRule(identity.User!, FileSystemRights.Write |
                FileSystemRights.Delete | FileSystemRights.DeleteSubdirectoriesAndFiles,
                InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit,
                PropagationFlags.None, AccessControlType.Deny);
            try
            {
                acl.AddAccessRule(denyWrite);
                dir.SetAccessControl(acl);
                applied = denyWrite;
            }
            catch (Exception e) when (e is UnauthorizedAccessException or NotSupportedException or PrivilegeNotHeldException)
            {
                Skip("Temporary NTFS access rule unavailable. " + e.Message);
            }
            if (applied is not null)
            {
                // Verify that the ACL blocks opening a different file for write, before observing the app.
                bool rejected = false;
                try { using var probe = File.Open(Path.Combine(root, "首页.md"), FileMode.Open, FileAccess.Write); }
                catch (UnauthorizedAccessException) { rejected = true; }
                Assert(rejected, "temporary ACL denies writes to normal note");
            }
            Observe(dir, exercise);
        }
        finally
        {
            if (applied is not null)
            {
                var current = dir.GetAccessControl(AccessControlSections.Access);
                current.RemoveAccessRuleSpecific(applied);
                dir.SetAccessControl(current);
            }
            File.SetAttributes(readOnlyFile, previous);
        }
    }

    private static string[] Snapshot(DirectoryInfo source)
    {
        var options = new EnumerationOptions { AttributesToSkip = 0, RecurseSubdirectories = true, IgnoreInaccessible = false };
        return source.EnumerateFileSystemInfos("*", options).Prepend(source).OrderBy(i => i.FullName).Select(i =>
        {
            i.Refresh();
            string hash = i is FileInfo ? Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(i.FullName))) : "-";
            return $"{i.FullName}\t{i.Attributes}\t{i.LastWriteTimeUtc.Ticks}\t{hash}";
        }).ToArray();
    }

    private static void Observe(DirectoryInfo dir, Action exercise)
    {
        string parent = dir.Parent!.FullName;
        string prefix = dir.FullName + Path.DirectorySeparatorChar;
        var log = new ConcurrentQueue<string>();
        using var barrier = new ManualResetEventSlim(false);
        string marker = Path.Combine(parent, "events-complete.flag");
        // A sibling marker proves callbacks are arriving even when the library stays unchanged.
        using var monitor = new FileSystemWatcher(parent)
        {
            IncludeSubdirectories = true,
            NotifyFilter = NotifyFilters.Attributes | NotifyFilters.FileName | NotifyFilters.DirectoryName |
                           NotifyFilters.LastWrite | NotifyFilters.Size | NotifyFilters.Security
        };
        void Record(object sender, FileSystemEventArgs e)
        {
            if (e.FullPath.Equals(marker, StringComparison.OrdinalIgnoreCase))
            {
                if (e.ChangeType == WatcherChangeTypes.Created) barrier.Set();
                return;
            }
            if (e.FullPath.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) ||
                e.FullPath.Equals(dir.FullName, StringComparison.OrdinalIgnoreCase) ||
                (e is RenamedEventArgs r && r.OldFullPath.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)))
                log.Enqueue($"{DateTime.UtcNow:O}\t{e.ChangeType}\t{e.FullPath}");
        }
        monitor.Created += Record;
        monitor.Deleted += Record;
        monitor.Changed += Record;
        monitor.Renamed += Record;
        monitor.Error += (_, e) => log.Enqueue("Watcher error " + e.GetException());
        monitor.EnableRaisingEvents = true;
        var before = Snapshot(dir);
        exercise();
        var after = Snapshot(dir);
        File.WriteAllText(marker, "end");
        Assert(barrier.Wait(TimeSpan.FromSeconds(5)), "event log sentinel delivered");
        monitor.EnableRaisingEvents = false;
        Assert(log.IsEmpty, "unexpected file events\n" + string.Join("\n", log));
        Assert(before.SequenceEqual(after), "source paths / file attributes / timestamps / SHA-256");
        Console.WriteLine($"Read-only window: {before.Length} paths unchanged, {log.Count} file events, sentinel observed.");
    }
}
