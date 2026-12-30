# 多格式离线回归

在 Windows x64 上使用 .NET 10 SDK，从 Pageleaf 项目目录运行。依赖同主程序，可指定本机离线 NuGet 源。

```powershell
dotnet restore .\Tests\Formats\Formats.csproj --source C:\OfflinePackages -p:NuGetAudit=false
dotnet run --project .\Tests\Formats\Formats.csproj -c Release --no-restore
```

测试会在系统临时目录中创建合成文件，分别验证持久化和纯内存 SQLite、目录预览、附件链接、图谱、文档解析、查询结果和媒体流边界。程序退出时清理自己创建的临时目录。返回非零状态表示检查失败。

## 手动界面检查

下面的命令将样例另存到一个**尚不存在**的文件夹，方便在页间或 Desktop 测试中反复打开。

```powershell
dotnet run --project .\Tests\Formats\Formats.csproj -c Release --no-restore -- --fixtures D:\PageleafFormatSamples
```

- `example.pdf` 有两页。检索 `searchterm` 应跳至第二页并标示文字。打开 `attachments.md` 时 PDF 嵌入应从第二页开始。
- `board.canvas` 和 `drawing.excalidraw` 可平移缩放，画布中的文件卡片可打开对应笔记。
- `diagram.mmd` 展示 Mermaid 流程图，展开源码后仍能复制原文。
- `queries.md` 包含 Dataview 表格、列表、未完成任务和禁用的 DataviewJS。打开 `library.base` 可切换表格和卡片。
- `book.epub` 可用章节列表和书中链接翻章。测试内容里的脚本和远程图片不会进入阅读 DOM。
- `sample.xlsx` 可切换工作表，`sample.csv` 保留引号内逗号、换行。可搜索、排序和按页浏览。`sample.docx` 含一级标题、粗体和表格。
- `silence.wav` 是 1 秒静音 PCM，用来检查本地媒体流和进度控件。

这些都是覆盖特定解析路径的极小合成输入。它们不代表完整的 Office 或 EPUB 兼容性测试。音视频解码、Mermaid 图像、PDF 像素、交互操作另由真实 WebView2 或手动验证。
