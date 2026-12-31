using System.Diagnostics;
using System.Text;
using Pageleaf.Core;

namespace Pageleaf.Tests.Core;

internal static class Program
{
    private static int passed;
    private static int skipped;
    private static bool strict;

    internal static void Assert(bool condition, string label)
    {
        if (!condition) throw new InvalidOperationException("FAIL " + label);
        passed++;
    }

    internal static void Skip(string reason)
    {
        if (strict) throw new InvalidOperationException("Required test unavailable: " + reason);
        Console.WriteLine("[SKIP] " + reason);
        skipped++;
    }

    private static void Reject(Action action, string label)
    {
        try { action(); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException)
        {
            passed++;
            return;
        }
        throw new InvalidOperationException("Unexpected access: " + label);
    }

    private static string Write(string root, string relative, string text)
    {
        var name = Path.Combine(root, relative);
        Directory.CreateDirectory(Path.GetDirectoryName(name)!);
        File.WriteAllText(name, text, new UTF8Encoding(false));
        return name;
    }

    private static int Main(string[] args)
    {
        strict = args.Contains("--strict");
        bool large = args.Contains("--large");
        if (args.Contains("--quick") && large)
        {
            Console.Error.WriteLine("Choose --quick or --large, not both.");
            return 2;
        }
        var scratch = Directory.CreateTempSubdirectory("Pageleaf-Core-");
        try
        {
            if (!large || strict) RunChecks(scratch.FullName);
            if (large) LargeLibrary.Run(scratch.FullName);
            else if (!args.Contains("--quick")) Benchmark(scratch.FullName);
            Console.WriteLine($"PASS   {passed} checks, {skipped} skipped");
            return 0;
        }
        catch (Exception e) { Console.Error.WriteLine(e); return 1; }
        finally
        {
            // No user-provided source or output path is accepted by this harness.
            if (scratch.Name.StartsWith("Pageleaf-Core-", StringComparison.Ordinal)
                && Path.TrimEndingDirectorySeparator(Path.GetFullPath(Path.GetTempPath()))
                    .Equals(scratch.Parent!.FullName, StringComparison.OrdinalIgnoreCase)
                && !scratch.Attributes.HasFlag(FileAttributes.ReparsePoint))
                scratch.Delete(recursive: true);
        }
    }

    private static void RunChecks(string scratch)
    {
        var root = Path.Combine(scratch, "monitored", "样例笔记库");
        var cache = Path.Combine(scratch, "cache");
        var outside = Path.Combine(scratch, "外部");
        Write(outside, "目录外.md", "越界不可见");
        var source = Write(root, "资料/宽基指数.md",
            "---\naliases: [组合, \"指数基金\"]\ntitle: 投资词典\n---\n\n# 标题\n内容：估值变化率。搜索引号\"百分比\"。\n参见[[../首页]]与[[指数目录]]。");
        Write(root, "首页.md", "# 页首\n[[组合|投资]]\n[查看](资料/宽基指数.md#标题)\n![[示例图.png]]\n[[待定]]\n~~~\n[[没有反链]]\n~~~\n`[[没有反链]]`");
        Write(root, "没有反链.md", "| [[汇总/目录.MD\\|表格标题]] |");
        Write(root, "资料/指数目录.md", "---\naliases:\n  - 示例目录\n---\n[[宽基指数#标题]]");
        Write(root, "汇总/目录.MD", "[链接](../资料/宽基指数.md).\n[[资料/指数目录]]\n[[待定]]");
        Write(root, "汇总/待定.MD", "同名一");
        Write(root, "资料/待定.md", "同名二");
        Write(root, ".obsidian/秘密.md", "不应读到");
        Write(root, ".other/秘密.md", "不可读");
        Write(root, "node_modules/秘密.md", "不可读");
        File.WriteAllBytes(Path.Combine(root, "资料", "示例图.png"), Convert.FromBase64String(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="));
        Write(root, "资料/图像.svg", "<svg />");
        File.SetAttributes(Write(root, "秘密.md", "不可读"), FileAttributes.Hidden);

        Reject(() => new Vault(root, Path.Combine(root, "cache")), "cache in vault");
        Reject(() => new Vault(@"\\invalid\share", cache), "network root");
        // Check the junction separately, before setting any ACLs on its former parent.
        ReadOnlyChecks.Junction(root, outside, cache);
        ReadOnlyChecks.Run(root, source, () =>
        {
            using (var v = new Vault(root, cache))
            {
                v.Index(default);
                Assert(v.Files().Count == 8 && v.Files().Count(f=>f.Path.EndsWith(".md",StringComparison.OrdinalIgnoreCase))==7, "seven visible Markdown notes and one vector document");
                Assert(v.Resolve("首页.md","资料/图像.svg")=="资料/图像.svg","SVG links use the sanitized document viewer");
                Assert(v.Resolve("首页.md", "组合") == "资料/宽基指数.md", "alias");
                Assert(v.Resolve("首页.md", "指数基金") == "资料/宽基指数.md", "quoted alias");
                Assert(v.Resolve("首页.md", "示例目录") == "资料/指数目录.md", "multiline alias");
                Assert(v.Resolve("资料/宽基指数.md", "../首页") == "首页.md", "relative link");
                Assert(v.Resolve("首页.md", "待定") == null, "ambiguity");
                Assert(v.Candidates("首页.md", "待定").Count == 2, "ambiguity choices");
                Assert(v.Resolve("汇总/目录.MD", "待定") == "汇总/待定.MD", "same folder wins");
                Assert(v.Resolve("首页.md", "示例图.png") == "资料/示例图.png", "image");
                foreach (var target in new[] { "../../资料/宽基指数.md", "%2e%2e%2f资料%2f宽基指数.md",
                    "https://external/资料/宽基指数.md", "../外部/图像.svg" })
                    Assert(v.Resolve("首页.md", target) == null, "unsafe target " + target);
                Assert(v.Read("资料/宽基指数.md").Contains("估值"), "read");
                Assert(v.Asset("资料/示例图.png").Length > 0, "image bytes");
                foreach (var target in new[] { "../秘密.md", ".obsidian/秘密.md", "秘密.md", "node_modules/秘密.md",
                    "首页.md:stream.md", Path.Combine(outside, "目录外.md") })
                    Reject(() => v.Read(target), target);
                Reject(() => v.Asset("资料/图像.svg"), "SVG");
                Reject(() => v.Asset("首页.md"), "Markdown as image");
                foreach (var text in new[] { "估值变化", "估值", "估", "\"百分比\"" })
                    Assert(v.Search(text).Single().Path == "资料/宽基指数.md", "query " + text);
                Assert(v.Search("不应读到").Count == 0, "hidden excluded");
                Assert(v.Search("汇总").Count == 3, "folder and body");
                Assert(v.Search("同名", 1).Count == 1, "search limit");
                Assert(v.Backlinks("资料/宽基指数.md").Count == 3, "deduplicated backlinks");
                Assert(v.Backlinks("没有反链.md").Count == 0, "ignore code examples");
                Assert(v.Backlinks("汇总/目录.MD").Count == 1, "table alias");
            }
            using var warm = new Vault(root, cache);
            warm.Index(default);
            Assert(warm.Backlinks("资料/宽基指数.md").Count == 3, "cached backlinks");
        });

        // These are deliberate test fixture changes outside the read-only observation window.
        using var vault = new Vault(root, cache);
        vault.Index(default);
        Write(root, "首页.md", "中间修改。");
        File.Move(Path.Combine(root, "汇总/待定.MD"), Path.Combine(root, "汇总/非原名.md"));
        vault.Index(default);
        Assert(vault.Resolve("首页.md", "待定") == "资料/待定.md", "disambiguated after rename");
        Assert(vault.Backlinks("资料/宽基指数.md").Count == 2, "backlinks after edits");
        Assert(vault.Search("中间修改").Count == 1, "updated text");
        Assert(vault.Search("页首").Count == 0, "obsolete text");
        Assert(vault.Search("非原名").Count == 1, "new filename");
        File.Delete(Path.Combine(root, "汇总/非原名.md"));
        vault.Index(default);
        Assert(vault.Files().Count == 7 && vault.Search("非原名").Count == 0, "delete");

        for (int i = 0; i < 90; i++) Write(root, $"取消/{i}.md", "取消刷新");
        using var cts = new CancellationTokenSource();
        try
        {
            vault.Index(cts.Token, n => { if (n >= 64) cts.Cancel(); });
            throw new InvalidOperationException("cancellation not observed");
        }
        catch (OperationCanceledException) when (cts.IsCancellationRequested) { }
        Assert(vault.Search("取消刷新").Count == 0 && vault.Files().Count == 7, "cancel rolls back index and graph");
        vault.Index(default);
        Assert(vault.Search("取消刷新", 100).Count == 90, "successful retry");
        SearchChecks(scratch);
    }

    private static void SearchChecks(string scratch)
    {
        string root=Path.Combine(scratch,"queries"),cache=Path.Combine(scratch,"query-cache");
        Write(root,"星云.md","---\nauthor: 林晓\nyear: 2026\n---\n看见星云。[[观测记录]]\nAaBb🌟");
        Write(root,"观测记录.md","星云在这里。星河、河岸、岸边。");
        using var v=new Vault(root,cache);
        v.Index(default);
        var marks=new HashSet<string>{"星云.md"};
        var comments=new Dictionary<string,string>{{"星云.md","复查照片"}};
        Assert(v.Search("星云").First().Path=="星云.md","exact title first");
        Assert(v.Search("aAbB🌟").Count==1,"mixed case and surrogate pairs");
        Assert(v.Search("星河岸边").Count==0,"filter candidates must contain the full phrase");
        Assert(v.Find("author:林晓 AND year:2026",marks).Single().Path=="星云.md","frontmatter filters");
        Assert(v.Find("links:观测记录 AND is:orphan",marks).Count==1,"reference filters");
        Assert(v.Find("comment:照片 AND is:read",marks,marks,comments).Count==1,"comment and read filters");
        Assert(v.Find("near:观测纪录",marks).Count==1,"title edit distance");
        Assert(v.Find("星云",marks).Count==2,"populate query cache");
        Write(root,"观测记录.md","修订内容。");
        v.Index(default);
        Assert(v.Find("星云",marks).Count==1 && v.ParsedCount==1,"invalidate query cache on edit");

        string many=Path.Combine(scratch,"resume");
        for(int i=0;i<4200;i++)Write(many,$"样本{i}.md","断点测试");
        using(var first=new Vault(many,cache)){
            using var token=new CancellationTokenSource();
            try{
                first.Index(token.Token,n=>{if(n>=4160)token.Cancel();});
                throw new InvalidOperationException("checkpoint cancellation not observed");
            }catch(OperationCanceledException)when(token.IsCancellationRequested){}
        }
        using var second=new Vault(many,cache);
        second.Index(default);
        Assert(second.ParsedCount==104 && second.Files().Count==4200,"reopen after first complete 4096-note checkpoint");
        Assert(second.Search("断点测试",4200).Count==4200,"checkpoint and remaining notes searchable");
    }

    private static void Benchmark(string scratch)
    {
        const int count = 10_000;
        string library = Path.Combine(scratch, "benchmark");
        var random = new Random(42);
        for (int i = 0; i < count; i++)
        {
            var text = new StringBuilder($"# 我的笔记 {i}\n\n[[首页]] [[第{random.Next(count)}篇]] [[第{random.Next(count)}篇]]\n\n");
            for (int j = 0; j < 55; j++) text.Append($"深度阅读中文内容，天气晴朗。{random.Next(10000)}。");
            Write(library, $"目录{i % 40}/第{i}篇.md", text.ToString());
        }
        using var v = new Vault(library, Path.Combine(scratch, "cache"));
        var watch = Stopwatch.StartNew();
        v.Index(default);
        Console.WriteLine($"10,000 synthetic notes, cold index {watch.ElapsedMilliseconds} ms");
        Assert(v.Files().Count == count, "benchmark count");
        watch.Restart();
        v.Index(default);
        Console.WriteLine($"Warm rescan {watch.ElapsedMilliseconds} ms");
        foreach (var term in new[] { "天气", "天气晴朗", "不存在该词", "首页", "晴" })
        {
            watch.Restart();
            int hits = v.Search(term).Count;
            Console.WriteLine($"Query {term}   {watch.ElapsedMilliseconds} ms   {hits} hits");
            Assert(hits == (term == "不存在该词" ? 0 : 80), "benchmark query " + term);
        }
    }
}
