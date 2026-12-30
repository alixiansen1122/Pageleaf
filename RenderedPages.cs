using Pageleaf.Core;
using Pageleaf.Render;

namespace Pageleaf;

internal sealed partial class ReaderStore
{
    // Access is serialized by the profile gate. A rescan also invalidates embeds and query results.
    private readonly Dictionary<string,(string Html,LinkedListNode<string> Node)> rendered=new();
    private readonly LinkedList<string> recency=new();
    private int characters;
    private int CacheLimit=>preferences.Settings["cacheMiB"] is System.Text.Json.Nodes.JsonValue v&&v.TryGetValue<int>(out var n)?Math.Clamp(n,0,96):24;
    private int MaxCharacters=>CacheLimit*512*1024;

    private void ResetRendered()
    {
        characters=0;
        rendered.Clear();recency.Clear();
    }

    private string RenderPage(Entry page,PageRenderer engine)
    {
        string path=page.Path;
        if(!VaultFiles.IsNote(path)||firstIndex is { IsCompleted:false })return engine.Render(path);
        if(rendered.TryGetValue(path,out var hit)){
            recency.Remove(hit.Node);recency.AddFirst(hit.Node);
            return hit.Html;
        }
        var html=engine.Render(path);
        if(html.Length>MaxCharacters/3)return html;
        while(recency.Last is { } last&&(characters+html.Length>MaxCharacters||rendered.Count>=48)){
            characters-=rendered[last.Value].Html.Length;
            rendered.Remove(last.Value);recency.RemoveLast();
        }
        characters+=html.Length;
        rendered[path]=(html,recency.AddFirst(path));
        return html;
    }
}
