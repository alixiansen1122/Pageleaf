# 页间 Pageleaf

一款给 Windows 10 / 11 x64 的独立 Obsidian 只读阅读器。把文件夹当作一本书，沿着双链读下去。无需安装 Obsidian、启动服务器或登录账号。

[下载 Windows 版](https://github.com/alixiansen1122/Pageleaf/releases/latest) · [界面设计](docs/design.md) · [测试与性能](docs/testing.md) · [MIT 许可](LICENSE)

![阅读页，正文左右分别是文件树与大纲](docs/images/reader.png)

## 1.6 的窗口与标签

使用 Ctrl+T 在当前库新建标签，Ctrl+单击或中键打开双链，Ctrl+Tab 切换，Ctrl+W 关闭，Ctrl+Shift+T 恢复刚关闭的标签。可拖动排序或右键复制。每个标签保留独立的阅读位置和前后导航记录。在设置里可关闭启动时恢复标签。每库最多恢复最近保存的一组标签，多窗口合并收藏、摘录及阅读时长。

Ctrl+N 新建窗口，Ctrl+Shift+N 在新窗口阅读当前文章。窗口可以置顶，侧栏可拖动调宽，双击分隔线恢复。可在设置中开启静读时淡出工具栏或减少动效。窗口标题栏使用 Windows 原生拖动区域，支持的系统采用 Mica 背景，其他系统使用主题色。

## 从这里开始

- **离线安装包**　下载以 `Setup.exe` 结尾的文件。内含 .NET 桌面运行时和 Microsoft Edge WebView2 离线安装程序。安装时可勾选资源管理器文件夹右键菜单。
- **便携版**　解压 `Pageleaf-1.6.0-win-x64.zip` 到可写目录，保持整个目录完整，运行 `Pageleaf.exe`。此版本需要电脑已有 WebView2。请把程序与数据放在笔记库外。
- 首次运行，点击封面试读内置的 19 篇自然观察笔记，或按 **Ctrl+O** 选择自己的本地库。无需导入，原有文件夹结构保持不变。打开新库后，点封面进入文件夹，点“整目录阅读”按章节浏览。
- 程序和安装包目前没有 Windows Authenticode 发行者签名。发行页附有 SHA-256 摘要与独立的 ECDSA 签名清单。“设置 → 关于页间”中可手动检查发行版本或校验下载文件。检查时从 GitHub 读取最新清单，不会自动安装。

## 从书架到正文

![文件夹书架，显示七本示例读物与继续阅读位置](docs/images/shelf.png)

书架提供网格、列表和瀑布流。可按最近阅读、名称、添加、修改、阅读次数或进度排序。最近添加取本地文件创建时间。目录可用 `cover.jpg`、`cover.png` 或起始笔记 YAML 中的本地封面，自动匹配优先扫描前 350 个 Markdown 目录。也可从书籍详情自选，其他封面按书名路径绘制。

阅读页有连续滚动、单页、双页、翻页效果、自动阅读和进度拖动。可以单独调整字体、字号、行距、段距、边距和版心。内置纸白、暖纸、森林、藕粉、水墨、学术、夜蓝和纯黑，并支持受限正文 CSS。正文内悬停双链可预览，开启叠放阅读后可对照两篇笔记。

| 双页阅读 | 双链叠放 |
| --- | --- |
| ![双页](docs/images/double.png) | ![双链叠放](docs/images/stack.png) |

## 找到关联，记下想法

- **图谱**　全库与局部视图支持二维和三维投影、旋转、缩放、按文件夹／首个标签／聚类着色，局部可看一至三层。选择起点后点击另一篇，按双向连接寻找最短路径。大库最多绘制 1,200 个节点及 9,000 条边，路径搜索使用全图。
- **摘录**　选中文字后用四色划线，添加批注或生成问答卡片。可定位原文、筛选、编辑、删除，导出 Markdown 到库外。定位依赖片段与上下文，原文改动过大时可能需要重新定位。
- **阅读记录**　查看时长、篇数、日历热图、目录统计、阅读轨迹与进度。可随机读一篇、查看每日推荐、回顾旧文，或按卡片评分安排下次复习。

![关系图谱与笔记预览](docs/images/graph.png)

## 能打开什么

| 内容 | 支持范围 |
| --- | --- |
| Markdown 与 Obsidian | 双链、别名、标题与块定位、反向链接、同名候选、嵌入、标签、常用属性、提示块、只读任务、脚注、公式和代码高亮 |
| PDF 与图示 | PDF 翻页、缩放、文字搜索、`![[文档.pdf#page=2]]`、Mermaid、可平移缩放的 Canvas、Excalidraw 常用图形 |
| 数据库 | Bases 表格、卡片、列表及部分条件与排序。Dataview 支持 TABLE、LIST、TASK 和常用 FROM、WHERE、SORT、LIMIT 组合 |
| 文档和媒体 | EPUB、DOCX 的常用正文和插图，CSV、TSV、XLSX 表格，MP3、MP4、WAV、WebM 等本地媒体。播放能力取决于系统和 WebView2 解码器 |

DOCX、EPUB、Canvas、Excalidraw 与查询语言采用只读子集，复杂布局和插件扩展可能有差异。表格读取保存值，不计算公式，上限为每表 2 万行、256 列，单文件共 20 万个单元格。禁用 DataviewJS、笔记中的脚本、远程图片和第三方插件。

## 数据存放与隐私

- 只读访问本地库，跳过隐藏目录、`.obsidian`、联接、符号链接及仅联机文件。同步盘请先下载到本地。单篇 UTF-8 Markdown 上限为 32 MiB。文件变化触发自动刷新。
- 安装版使用 `%LOCALAPPDATA%\Pageleaf`，便携版由同目录的 `portable.flag` 启用，使用程序目录内的 `PageleafData`。请勿将该数据目录加入版本控制或分享。
- `reader.json` 保存本机设置、路径、进度、收藏、封面、摘录和复习记录。**Search 目录下的 SQLite 索引包含笔记正文，未单独加密。** 可从设置清除本机记录和索引，此操作涉及所有已打开过的库，卸载默认保留本机数据。
- 隐私阅读使用内存索引和临时记录。退出时丢弃本次记录，之前保存的数据保持不变。WebView2 有独立的浏览器配置目录，隐私阅读不保证系统零痕迹。需要留存摘录时请先导出。
- 阅读和检索可离线完成。外部网站经确认后在系统浏览器打开。应用不集成 AI 服务。

## 常用快捷键

| 按键 | 功能 |
| --- | --- |
| Ctrl+O / Ctrl+Shift+H | 选择库 / 切换书架与正文 |
| Ctrl+K / Ctrl+F / F3 | 全库搜索 / 页内查找 / 下一处 |
| Alt+← 或 → | 后退或前进 |
| Ctrl+Shift+L / Ctrl+J | 双链叠放 / 自动阅读 |
| Ctrl+← 或 → | 上一章或下一章 |
| Ctrl+D / F11 | 收藏 / 专注阅读 |
| Ctrl+B / Ctrl+Shift+B | 收起或展开左栏 / 右栏 |
| Ctrl+/ | 查看快捷键 |

## 从源码构建

使用 Windows x64、.NET 10 SDK、PowerShell 7 和 WebView2。在仓库根目录运行以下命令。

~~~powershell
dotnet restore Pageleaf.csproj --locked-mode -r win-x64
dotnet publish Pageleaf.csproj --no-restore -c Release -r win-x64 --self-contained true -o ..\out\Pageleaf
~~~

Web 依赖和示例随仓库提供。完整安装包使用 Inno Setup 6.7 和带 Microsoft 签名的 Evergreen Standalone x64 安装程序。传入本机路径运行 `Package.ps1 -Iscc ... -WebViewInstaller ... -Output ...`，请选择空输出目录。普通构建无需签名密钥。`SignRelease.ps1` 仅供发行维护者使用，使用 Windows 密钥库中对应的私钥签署清单。分支项目如需自行发行，请同时更换公钥和更新地址。

页间是独立开发的非官方项目。原创应用代码采用 MIT 许可，随附依赖和运行时遵循各自许可，详见 [ThirdParty](ThirdParty/README.txt)。
