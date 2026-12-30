# 把注意力留给阅读

![第一次打开页间](images/welcome.png)

## 让封面承担视觉识别

首次启动只提供打开本地库和试读示例两个主要入口。示例封面的星图呼应正文插画。书架采用书脊、书名字阶和路径决定的线绘图案，同一目录再次打开时保持一致。正文与工具区域减少渐变、阴影和成片的装饰卡片。设计时参考了 [Anthropic 对生成界面常见审美趋同的分析](https://claude.com/resources/articles/improving-frontend-design-through-skills)。

## 给中文阅读留出合适的行宽

工具栏以 Segoe UI Variable 和微软雅黑作为系统字体回退。字号和字重表达层级，颜色标出当前选择和可操作链接。正文默认字号 18 px，版心上限 720 px，约 40 个全角字。版心可调。窄窗口收起侧栏，分页内容切换为适合当前宽度的布局。中英文混排保留自然分行，允许长网址和代码独立换行或滚动。

参照 [Microsoft Windows 排版指南](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/typography)、[W3C 中文排版需求](https://www.w3.org/TR/clreq/) 和 [WCAG 关于可调行宽的说明](https://www.w3.org/WAI/WCAG20/Understanding/visual-presentation.html)。这些规范用来指导取舍，项目尚未做完整的无障碍合规审计。

## 需要时才显示操作

导航、书签、查找、排版和专注保留在阅读页。图谱、统计与复习在工具菜单中，只有选中文字时才出现批注工具。点击图谱节点先显示摘要，确认后再离开正文。参考 [Nielsen Norman Group 的可用性原则](https://www.nngroup.com/articles/ten-usability-heuristics/) 中关于状态反馈、用户控制和减少无关信息的建议。

## 看清一条双链的来处

展开双链后，左边留住原来的段落，右边承接目标文章。再进入下一篇时，可以从顶部路径或前一栏回到上文。标签页留给彼此独立的阅读任务。

![三篇双链笔记并排阅读](images/trail.png)

想从一类笔记开始阅读时，可以在知识地图中选择目录、标签、日期或链接状态，再从右边的列表进入笔记。

![按目录筛选知识地图](images/atlas.png)

## 常用操作随手可达

命令面板仅列出当前可用的命令。搜索笔记继续使用 Ctrl+K。阅读工具栏中间的按钮可以调整，左右两侧保留书架、前后导航、侧栏与更多工具。窄窗口根据可用宽度容纳按钮，超出的操作移到更多菜单。文件树和大纲也会根据正文所需宽度切换为临时侧栏。

在 Windows 11 上，活动窗口外框跟随主题，非活动窗口与系统高对比模式沿用系统边框。减少动效同时影响面板与翻页。静读隐藏工具栏时保留版面尺寸，避免正文因鼠标移动而反复重新分页。

![窄窗口书架](images/narrow.png)

## 截图来源

本页及仓库首页的截图均由 Windows 桌面测试程序从实际 WebView2 窗口捕获。展示内容来自随程序分发的自然观察示例库。
