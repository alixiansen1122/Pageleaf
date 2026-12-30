using System.Net;
using System.Text.Json;
using HtmlAgilityPack;
using Pageleaf.Core;
using Pageleaf.Render;
using Pageleaf.Tests.Render;

using var sample = new SampleLibrary();
sample.Create();
using var vault = new Vault(sample.VaultPath, sample.CachePath);
vault.Index(CancellationToken.None);
var renderer = new PageRenderer(vault);
var html = renderer.Render("索引.md");
var doc = new HtmlDocument();
doc.LoadHtml(html);
var errors = new List<string>();
int checkedCount = 0;

void Check(string name, bool condition)
{
    checkedCount++;
    if (!condition) errors.Add(name);
}

HtmlNode? Node(string xpath) => doc.DocumentNode.SelectSingleNode(xpath);
bool Has(string xpath) => Node(xpath) != null;
string Text(string xpath) => WebUtility.HtmlDecode(Node(xpath)?.InnerText ?? "").Trim();

// Assert behavior and DOM contracts rather than HTML serialization or attribute order.
const string chapter = "//a[@data-path='子页.md' and @data-anchor='章节']";
Check("Wiki 别名与章节", Has(chapter + "[text()='中文别名']"));
Check("Markdown 文件链接", Has(chapter + "[text()='文字']"));
Check("当前文档锚点", Has("//a[@data-path='索引.md' and @data-anchor='自链']"));
Check("属性别名", Has("//a[@data-path='子页.md' and text()='测试的别名']"));
Check("中文 URL 及空格", Has("//a[@data-path='A/中 文.md']"));
Check("百分号只解码一次", Has("//a[@data-path='A/test%20.md']"));
Check("缺失链接降级", Has("//span[@class='unresolved' and text()='名字']"));
string choices = WebUtility.HtmlDecode(Node("//*[@data-choices]")?.GetAttributeValue("data-choices", "") ?? "");
Check("同名多解时给出两个候选", choices.Length > 0 &&
    JsonSerializer.Deserialize<string[]>(choices) is ["A/歧义.md", "B/歧义.md"]);

Check("章节嵌入", Has("//section[@class='embed']//h1[text()='章节']"));
Check("嵌入在同级标题前结束", !html.Contains("SHOULD_NOT_APPEAR"));
Check("同一文档可嵌入不循环的其他章节", Has("//section[@class='embed']//h1[text()='新章节']"));
Check("块嵌入", Has("//section[@class='embed'][.//a[@data-anchor='^a']]//*[@data-block='a']"));
Check("嵌入循环保护", html.Contains("此处存在循环嵌入"));

Check("前置属性使用折叠面板", Has("//details[@class='frontmatter' and not(@open)]//dt[text()='tags']"));
Check("标签与多层标签", Has("//span[@class='tag' and text()='#a']") &&
    Has("//span[@class='tag' and text()='#中文/路径']"));
Check("Callout 的类型、标题和正文", Text("//aside[@data-type='warning']/div[@class='callout-title']") == "我的提醒" &&
    Text("//aside[@data-type='warning']//strong") == "加粗");
Check("可折叠 Callout", Has("//details[@data-type='tip' and not(@open)]/summary"));
Check("任务清单一律只读", Has("//input[@type='checkbox' and @checked]") &&
    Has("//input[@type='checkbox' and not(@checked)]") && !Has("//input[not(@disabled)]"));
Check("高亮及删除线", Text("//mark") == "标记" && Text("//del") == "删除");
Check("表格内转义的 Wiki 别名", Text("//table//td/a[@data-path='子页.md']") == "标题");
Check("脚注双向跳转", Has("//a[@data-anchor='fn:1' and @id='fnref:1']") &&
    Has("//li[@id='fn:1']//a[@data-anchor='fnref:1']"));
Check("行内代码保留 Wiki 原文", Text("//p/code") == "[[子页]]");
Check("围栏代码保留语言和原文", Text("//pre/code[@class='language-python']").StartsWith("[[链接]]"));
Check("中文紧邻公式", Has("//span[contains(@class,'math-inline') and text()='x^2']"));
Check("单行展示公式", Has("//span[contains(@class,'math-display') and text()='x^4']"));
Check("多行展示公式", Text("//span[contains(@class,'math-display')]") == @"\int_0^1 x^2 dx");

const string localImage = "//img[@src='https://assets.pageleaf.invalid/%E5%9B%BE.png']";
Check("本地图片与尺寸", Has(localImage + "[@width='300' and @height='220']"));
Check("Markdown 图片替代文字", Has(localImage + "[@alt='Alt']"));
Check("不允许加载远程图片", html.Contains("远程图片已阻止") &&
    !Has("//img[not(starts-with(@src,'https://assets.pageleaf.invalid/'))]"));
Check("外链交给宿主处理", Has("//a[@data-url='https://example.org/a' and @href='#']") &&
    !Has("//a[@href and @href!='#']"));
Check("拒绝脚本和数据链接", !html.Contains("javascript:", StringComparison.OrdinalIgnoreCase) &&
    !html.Contains("data:text/html", StringComparison.OrdinalIgnoreCase));
Check("不执行 HTML 或注入事件处理器", !Has("//script|//iframe|//*[@onerror]"));
Check("拒绝越界链接", Has("//span[@class='unresolved' and text()='出界']"));

int mismatches = 0;
Parallel.For(0, 40, _ =>
{
    if (renderer.Render("索引.md") != html) Interlocked.Increment(ref mismatches);
});
Check("40 次并发渲染结果一致", mismatches == 0);
foreach (string error in errors) Console.Error.WriteLine("FAIL  " + error);
Console.WriteLine($"Markdown regression: {checkedCount - errors.Count}/{checkedCount} passed");
return errors.Count == 0 ? 0 : 1;
