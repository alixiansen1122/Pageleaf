namespace Pageleaf.Tests.Render;

internal sealed class SampleLibrary : IDisposable
{
    private readonly DirectoryInfo root = Directory.CreateTempSubdirectory("Pageleaf-render-");
    public string VaultPath => Path.Combine(root.FullName, "中文测试库");
    public string CachePath => Path.Combine(root.FullName, "Cache");

    public void Create()
    {
        Directory.CreateDirectory(VaultPath);
        Directory.CreateDirectory(Path.Combine(VaultPath, "A"));
        Directory.CreateDirectory(Path.Combine(VaultPath, "B"));
        Write("索引.md", IndexNote);
        Write("子页.md", LinkedNote);
        Write("A/歧义.md");
        Write("B/歧义.md");
        Write("A/中 文.md");
        Write("A/test%20.md");
        // The renderer resolves only the path. Image decoding is a WebView test.
        Write("图.png");
    }

    private void Write(string path, string text = "") =>
        File.WriteAllText(Path.Combine(VaultPath, path), text);

    public void Dispose()
    {
        // Never accept a caller-supplied test directory or delete a source vault.
        if (root.Parent is null || !Path.TrimEndingDirectorySeparator(Path.GetTempPath())
            .Equals(root.Parent.FullName, StringComparison.OrdinalIgnoreCase)
            || !root.Name.StartsWith("Pageleaf-render-", StringComparison.Ordinal))
            throw new InvalidOperationException("测试临时目录不符合预期");
        root.Delete(recursive: true);
    }

    private const string LinkedNote = """
        ---
        aliases: [测试的别名]
        ---
        # 章节

        文本 ^a

        ![[索引]]

        # 非目标

        SHOULD_NOT_APPEAR
        """;

    private const string IndexNote = """
        ---
        tags: [a,b]
        aliases:
         - 小山
         - 海
        ---
        # 开始

        [[子页#章节|中文别名]] [文字](子页.md#章节) [域外](https://example.org/a) [[名字]] [[歧义]]
        [[#自链]]
        ![[图.png|300x220]]
        ![Alt](图.png)
        ![坏](https://example.org/image)
        [不良](javascript:alert%281%29)
        <script>alert(1)</script>

        > [!warning] 我的提醒
        > 注意 **加粗**
        >
        > [[子页]]

        - [x] 好
        - [ ] 坏

        **中** ==标记== ~~删除~~ #中文/路径

        数学$x^2$内联 $a < b$ $x_{0}$

        $$
        \int_0^1 x^2 dx
        $$

        $$x^4$$

        `[[子页]]`
        ```python
        [[链接]]
        print("<img src='x'>")
        ```
        |栏 | 值|
        |---|---|
        | [[子页\|标题]] | 123|

        脚注[^1]

        [^1]: 测试

        ![[子页#章节]]

        ![[子页#^a]]

        # 新章节

        一段自己的内容。

        # 其他

        ![[#新章节]]

        [[测试的别名]] [空格路径](A/%E4%B8%AD%20%E6%96%87.md) [百分号](A/test%2520.md)

        > [!tip]- 展开
        > 这是一个折叠块

        [[子页|<img onerror="console">]]
        <iframe src="https://example.com"></iframe>
        <img onerror="console.log('test')" src="remote">
        [未允许](data:text/html;base64,html)
        [出界](../../test.md)
        """;
}
