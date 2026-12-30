using System.Diagnostics;
using System.Text;
using Pageleaf.Core;
using static Pageleaf.Tests.Core.Program;

namespace Pageleaf.Tests.Core;

internal static class LargeLibrary
{
    private const int Count = 100_000;
    private const int FolderCount = 100;
    private const int Seed = 20261230;
    private static readonly string[] Words = (
        "季节 恒星 行星 月光 星空 晚霞 夜间 行走 镜头 方向 银河 河流 湖泊 森林 山谷 树林 留意 细节 " +
        "云层 海拔 风向 大气 日落 日出 视野 远方 等待 露水 记录 小路 研究 分享 读书 笔记 周末 系列 " +
        "时间 空间 测量 观测 亮度 反射 轨道 运动 位置 高度 纬度 经度 坐标 距离 数值 光年 深空 水星 " +
        "晨星 地球 土星 木星 火星 彗星 星系 星云 星团 星座 月球 极光 物质 光谱 尘埃 气体 中心 结构 " +
        "相邻 分布 照片 颜色 过程 结果 样本 方法 规律 特征 发光 自转 周期 对比 晴朗 山顶 远眺 拍摄 " +
        "星图 手册 日期 条件 观察 计划 资料 目录 标签 整理 阅读 回顾 星河 体验 白昼 天文 光线 稳定 " +
        "焦点 参数 变化 调整 移动 设备 角度 对焦 影像 清晰 边缘 天体 夜空 暗区 明亮 小组 目标 望远"
    ).Split(' ', StringSplitOptions.RemoveEmptyEntries);

    private static string Name(int i) => $"星空日志{i:D6}";

    public static void Run(string scratch)
    {
        string root = Path.Combine(scratch, "随机中文笔记"), cache = Path.Combine(scratch, "index");
        var random = new Random(Seed);
        var text = new StringBuilder(1024);
        var timer = Stopwatch.StartNew();
        var folders = Enumerable.Range(0, FolderCount)
            .Select(n => Directory.CreateDirectory(Path.Combine(root, $"专题{n:D3}")).FullName).ToArray();
        long bytes = 0;
        Console.WriteLine($"Synthetic Markdown notes={Count}, folders={FolderCount}, seed={Seed}, 800 random Han characters per note");
        for (int i = 0; i < Count; i++)
        {
            text.Clear();
            text.Append("# ").Append(Name(i)).Append("\n\n#专题/").Append(i % FolderCount).Append("\n\n");
            text.Append("[[").Append(Name((i + 1) % Count)).Append("]] ");
            text.Append("[[").Append(Name(random.Next(Count))).Append("]] ");
            text.Append("[[").Append(Name(random.Next(Count))).Append("]]\n\n");
            for (int line = 0; line < 20; line++)
            {
                for (int w = 0; w < 20; w++) text.Append(Words[random.Next(Words.Length)]);
                text.Append(line % 4 == 3 ? "。\n\n" : "，");
            }
            if (i % 100 == 0) text.Append("朔望周期精选。\n");
            if (i == Count - 1) text.Append("无风小径九十七。\n");
            string body = text.ToString();
            bytes += Encoding.UTF8.GetByteCount(body);
            File.WriteAllText(Path.Combine(folders[i % FolderCount], Name(i) + ".md"), body);
            if ((i + 1) % 25_000 == 0) Console.WriteLine($"Generated {i + 1} notes, {timer.ElapsedMilliseconds} ms");
        }
        Console.WriteLine($"Generation {timer.ElapsedMilliseconds} ms; source {bytes:N0} bytes");
        timer.Restart();
        using (var first = new Vault(root, cache))
        {
            int visible = first.Preview(default).Count;
            Console.WriteLine($"First directory listing {timer.ElapsedMilliseconds} ms");
            Assert(visible == Count, "preview count");
            timer.Restart();
            first.Index(default, n =>
            {
                if (n % 16000 == 0) Console.WriteLine($"Indexed {n} notes, {timer.ElapsedMilliseconds} ms");
            });
            Console.WriteLine($"First full index after preview {timer.ElapsedMilliseconds} ms");
            Assert(first.Files().Count == Count && first.Links().Count == Count, "cold note and graph counts");
            Assert(first.Backlinks($"专题000/{Name(0)}.md").Count > 0, "round-trip link");
        }
        long dbSize = Directory.EnumerateFiles(cache).Sum(p => new FileInfo(p).Length);
        Console.WriteLine($"Index files {dbSize:N0} bytes");
        timer.Restart();
        using var repeat = new Vault(root, cache);
        int listed = repeat.Preview(default).Count;
        long preview = timer.ElapsedMilliseconds;
        Assert(listed == Count, "warm listing count");
        repeat.Index(default);
        long warm = timer.ElapsedMilliseconds;
        Console.WriteLine($"Warm reopen {warm} ms, including directory listing {preview} ms and index refresh {warm - preview} ms");
        Assert(repeat.Files().Count == Count, "warm index count");
        foreach (var (term, expected) in new[] { ("轨道", 80), ("星空日志", 80), ("朔望周期精选", 80),
                 ("无风小径九十七", 1), ("不存在的关键词", 0) })
        {
            var times = new long[3];
            for (int i = 0; i < times.Length; i++)
            {
                timer.Restart();
                int hits = repeat.Search(term).Count;
                times[i] = timer.ElapsedMilliseconds;
                Assert(hits == expected, $"query {term} expected {expected} hits, got {hits}");
            }
            Console.WriteLine($"Query {term}   {string.Join(" / ", times)} ms, median {times.Order().ElementAt(1)} ms, hits {expected}");
        }
        using var process = Process.GetCurrentProcess();
        Console.WriteLine($"Peak test process working set {process.PeakWorkingSet64:N0} bytes");
    }
}
