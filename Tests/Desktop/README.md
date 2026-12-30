# 桌面集成测试

在 Windows x64、WebView2 和 .NET 10 SDK 环境下，从项目根目录执行。

~~~powershell
dotnet run --project Tests/Desktop/Desktop.csproj -c Release -- ..\tmp\pageleaf-desktop-checks
~~~

程序使用临时配置，通过 WPF 和 WebView2 载入实际桌面界面。它会生成少量 Markdown 示例和截图，并在输出目录下保留本次临时配置。测试还会切换窄窗口，检查命令面板、工作区、工具栏排序、右键菜单和减少动效。测试覆盖欢迎页、打开示例、中文全文搜索、内链跳转、前进后退、正文和图片、大纲与反链、KaTeX、代码着色、主题、查找、专注阅读、书签、重启恢复、清除记录和外部修改触发的刷新。无需打开个人笔记库。

第二个可选参数指向 Tests/Formats 生成的合成样例目录。提供该目录后也会测试 PDF 分页、文字层选取、划线回跳、文档与图示等格式。在持续集成下可设置环境变量 `PAGELEAF_QUICK=1` 跳过大部分截图，仍执行相同的交互检查。导出测试在测试窗口中代替另存为对话框，用内存流检查 EPUB 与 PDF，并以应用自带的 PDF.js 逐页读回标题。
