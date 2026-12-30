# 桌面集成测试

在 Windows x64、WebView2 和 .NET 10 SDK 环境下，从项目根目录执行。

~~~powershell
dotnet run --project Tests/Desktop/Desktop.csproj -c Release -- ..\tmp\pageleaf-desktop-checks
~~~

程序使用临时配置，通过 WPF 和 WebView2 载入实际桌面界面。它会生成少量 Markdown 示例和截图，并在输出目录下保留本次临时配置。测试覆盖欢迎页、打开示例、中文全文搜索、内链跳转、前进后退、正文和图片、大纲与反链、KaTeX、代码着色、主题、查找、专注阅读、书签、重启恢复、清除记录和外部修改触发的刷新。无需打开个人笔记库。
