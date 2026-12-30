# Markdown 离线回归测试

在 Windows x64 上从 Pageleaf 源码目录运行。需要 .NET 10 SDK，复用主项目的 NuGet 依赖。测试本身无需网络、测试框架、WebView 窗口或真实笔记库。

已有完整离线包缓存时，将下面的路径替换为本机的 NuGet 包目录。若已还原测试项目，可直接执行第二条命令。

```powershell
dotnet restore .\Tests\Render\Render.csproj --source C:\OfflinePackages -p:NuGetAudit=false
dotnet run --project .\Tests\Render\Render.csproj --configuration Release --no-restore
```

程序在临时目录中创建一个中文示例库和独立的 SQLite 缓存，完成后清理。检查失败时会打印具体项目并返回非零退出码。覆盖 Markdown、Obsidian 内链及嵌入、被动 HTML、图片路径、公式与高亮所需的标记、并发渲染一致性。图片解码、KaTeX 排版和界面交互由宿主程序另行测试。
