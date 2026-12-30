# 1.5.0 测试记录

## 回归测试

| 环境与项目 | 结果 |
| --- | --- |
| Windows x64、.NET 10 Release 构建 | 0 个错误，0 个警告 |
| [索引与只读](../Tests/Core/README.md) | 严格模式 59 项通过，0 项跳过。监测 19 个路径，0 次文件变动事件 |
| [Markdown 渲染](../Tests/Render/README.md) | 34 项通过，包括双链、别名、转义、嵌入和并发 |
| [附件与数据视图](../Tests/Formats/README.md) | 46 项通过，包括纯内存索引、查询与文档解析 |
| [桌面集成](../Tests/Desktop/README.md) | WPF 与 WebView2 真实窗口通过。覆盖三种书架、两种分页、双链叠放、图谱路径、摘录、复习、隐私模式、外部刷新及 11 个格式样例 |
| 十万篇基准 | 20 项通过。仅测索引核心 |

桌面测试可选第二个参数为 Formats 生成的样例目录。请将两个输出目录放在源码与个人笔记之外。

~~~powershell
dotnet run --project Tests/Core -c Release -- --strict
dotnet run --project Tests/Render -c Release
dotnet run --project Tests/Formats -c Release -- --fixtures ..\sample-vault
dotnet run --project Tests/Desktop -c Release -- ..\desktop-check ..\sample-vault
dotnet run --project Tests/Core -c Release -- --large
~~~

## 十万篇中文笔记

使用独立临时目录生成 100 个文件夹，每篇包含约 800 个汉字、3 个链接和 1 个标签。样例合计 257,412,025 字节。下列数据是一次开发机实测，磁盘性能、缓存、杀毒软件和文本分布都可能影响结果。

| 操作 | 实测 |
| --- | ---: |
| 首次目录预览 | 703 毫秒 |
| 随后首次完整索引 | 249.274 秒 |
| 重新打开并核对增量 | 2.362 秒 |
| 索引文件 | 948,838,400 字节 |
| 测试进程峰值工作集 | 389,316,608 字节 |

每组查询执行三次，取中位数，最多返回 80 项。高频词「轨道」为 1,066 毫秒，「星空日志」为 836 毫秒。约千条命中的「朔望周期精选」为 25 毫秒。单条和无命中为 3 毫秒和 2 毫秒。

以上数据不计入生成样例和 WebView2 排版时间。超过 500 个条目的笔记库先显示目录，在后台完成正文索引。索引期间可按标题和路径查找。索引完成后，搜索框自动刷新全文结果。

## 验证边界

真实窗口的格式样例使用小型合成文档，无法覆盖任意复杂的 Office、EPUB 或 Obsidian 插件库。安装包支持 `/EXTRACTONLY=1` 仅展开文件，便于逐项比较 SHA-256。解包校验无法代替在全新 Windows 环境中验证安装、WebView2 首次部署及卸载。
