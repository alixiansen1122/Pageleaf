using System.Diagnostics;
using System.Text.Json;
using System.Windows;
using System.Windows.Media;
using System.IO.Pipes;
using System.Windows.Media.Imaging;
using System.Text;
using Pageleaf.Core;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using Microsoft.Win32;

namespace Pageleaf;

public static class Program
{
    [STAThread]
    public static void Main(string[] args)
    {
        var selected=args.Length==2 && args[0]=="--vault" && Path.IsPathFullyQualified(args[1]) ? args[1]:"";
        var preview=args.Length==2&&args[0]=="--preview"?args[1]:args.Length==1&&Path.IsPathFullyQualified(args[0])?args[0]:"";
        if(!Path.IsPathFullyQualified(preview))preview="";
        var another=args.Length==1&&args[0]=="--new-window";
        var portable=File.Exists(Path.Combine(AppContext.BaseDirectory,"portable.flag"));
        string data=portable?Path.Combine(AppContext.BaseDirectory,"PageleafData"):Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Pageleaf");
        string channel="Pageleaf.Reader."+Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(Encoding.UTF8.GetBytes(data)))[..20];
        using var mutex=new Mutex(true,@"Local\Pageleaf.Reader.v1",out var first);
        if(!first){
            try{
                using var pipe=new NamedPipeClientStream(".",channel,PipeDirection.Out,PipeOptions.CurrentUserOnly);
                pipe.Connect(1200);
                using var writer=new StreamWriter(pipe);writer.WriteLine(preview.Length>0?"--preview "+preview:another?"--new-window":selected);
            }catch(IOException){MessageBox.Show("已有页间窗口在运行。请切换到该窗口打开笔记库。","页间");}
            catch(TimeoutException){MessageBox.Show("请关闭其他版本的页间后重试。","页间");}
            return;
        }
        try{
            var app=new Application();
            var main=new ReaderWindow(data){MainReader=true};
            main.Store.InitialRoot=selected;
            if(preview.Length>0)main.Store.Preview(preview);
            if(another)main.Store.Launch=new{shelf=true};
            _=ReaderWindow.Listen(channel);
            app.Run(main);
        }
        catch(Exception e){MessageBox.Show(e.Message,"页间未能启动",MessageBoxButton.OK,MessageBoxImage.Error);}
    }
}

public sealed partial class ReaderWindow : Window
{
    internal readonly WebView2 Web=new();
    internal readonly ReaderStore Store;
    internal readonly List<string> Errors=[];
    internal TaskCompletionSource<bool> Started=new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly string profile;
    private bool closed, full, closing, flushed, initialized;
    private WindowState savedState;
    private const string Base="https://app.pageleaf.invalid/";
    private const string Home=Base+"index.html";
    private const string Policy="default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://assets.pageleaf.invalid; media-src blob: https://assets.pageleaf.invalid; font-src 'self' data: blob:; connect-src 'self' https://assets.pageleaf.invalid; object-src 'none'";
    private readonly Dictionary<string,string> staticFiles;

    public ReaderWindow(string data):this(new ReaderProfile(data),false) {}
    private ReaderWindow(ReaderProfile group,bool startPrivate)
    {
        Title="页间  ·  Pageleaf";
        Width=Math.Min(1350,SystemParameters.WorkArea.Width*.92);
        Height=Math.Min(895,SystemParameters.WorkArea.Height*.92);
        MinHeight=500; MinWidth=740;
        WindowStartupLocation=WindowStartupLocation.CenterScreen;
        Background=new SolidColorBrush(Color.FromRgb(247,249,247));
        Content=Web;
        profile=Path.Combine(group.DirectoryPath,"BrowserProfile");
        InitFrame();
        Store=new ReaderStore(group,(evt,detail)=> {
            if(!closed)Dispatcher.BeginInvoke(()=>Send(new{ @event=evt,detail }));
        },startPrivate);
        var dir=Path.Combine(AppContext.BaseDirectory,"Web");
        staticFiles=Directory.EnumerateFiles(dir,"*",SearchOption.AllDirectories)
            .ToDictionary(file=>Path.GetRelativePath(dir,file).Replace('\\','/'),file=>file,StringComparer.Ordinal);
        Loaded+=Start;
        Closing+=async (_,e)=>{
            if(flushed||!ShowActivated||Web.CoreWebView2==null)return;
            e.Cancel=true;
            if(closing)return;
            closing=true;
            try{
                await Web.CoreWebView2.ExecuteScriptAsync("window.dispatchEvent(new Event('flushPosition'))").WaitAsync(TimeSpan.FromMilliseconds(600));
                await Task.Delay(70);
            } catch(Exception) { /* A stopped WebView must not prevent closing. */ }
            flushed=true;
            await Dispatcher.InvokeAsync(Close);
        };
        Closed+=(_,_)=>{closed=true;ReleaseWindowOptions();Store.Dispose();Web.Dispose();};
    }

    internal static async Task Listen(string channel)
    {
        while(!Application.Current.Dispatcher.HasShutdownStarted){
            try {
                using var pipe=new NamedPipeServerStream(channel,PipeDirection.In,1,PipeTransmissionMode.Byte,PipeOptions.Asynchronous|PipeOptions.CurrentUserOnly);
                await pipe.WaitForConnectionAsync();
                using var reader=new StreamReader(pipe);
                string root=await reader.ReadLineAsync().WaitAsync(TimeSpan.FromSeconds(3))??"";
                var list=Application.Current.Windows.OfType<ReaderWindow>().Where(w=>!w.closed).ToArray();
                var target=list.FirstOrDefault(w=>w.IsActive)??list.LastOrDefault();
                if(target==null)continue;
                if(root.StartsWith("--preview ",StringComparison.Ordinal)){target.OpenPreview(root[10..]);continue;}
                if(root=="--new-window"){target.NewWindow(target.Store.ActiveRoot);continue;}
                target.RestoreVisible();
                if(root.Length>0 && Path.IsPathFullyQualified(root)){
                    if(target.Store.ActiveRoot!=null)target.NewWindow(root);
                    else if(!target.Started.Task.IsCompleted)target.Store.InitialRoot=root;
                    else target.Send(new{@event="openRoot",detail=new{root}});
                }
            }catch(Exception){await Task.Delay(500);}
        }
    }

    private async void Start(object sender,RoutedEventArgs args)
    {
        Loaded-=Start;
        try
        {
            var environment=await CoreWebView2Environment.CreateAsync(null,profile,
                new CoreWebView2EnvironmentOptions(language:"zh-CN"));
            if(closed)return;
            await Web.EnsureCoreWebView2Async(environment);
            if(closed)return;
            var core=Web.CoreWebView2;
            var settings=core.Settings;
            if(backdrop)Web.DefaultBackgroundColor=System.Drawing.Color.Transparent;
            try{settings.IsNonClientRegionSupportEnabled=true;nativeDrag=settings.IsNonClientRegionSupportEnabled;}
            catch(NotImplementedException){nativeDrag=false;}
            settings.AreDefaultContextMenusEnabled=false;
            settings.AreBrowserAcceleratorKeysEnabled=false;
            settings.AreDefaultScriptDialogsEnabled=false;
            settings.AreDevToolsEnabled=false;
            settings.IsGeneralAutofillEnabled=false;
            settings.IsPasswordAutosaveEnabled=false;
            settings.IsStatusBarEnabled=false;
            settings.IsZoomControlEnabled=false;
            settings.AreHostObjectsAllowed=false;
            settings.IsWebMessageEnabled=true;
            core.PermissionRequested+=(_,e)=>e.State=CoreWebView2PermissionState.Deny;
            core.NewWindowRequested+=(_,e)=>e.Handled=true;
            core.DownloadStarting+=(_,e)=>e.Cancel=true;
            core.FrameNavigationStarting+=(_,e)=>e.Cancel=true;
            core.NavigationStarting+=(_,e)=>e.Cancel=!e.Uri.Equals(Home,StringComparison.Ordinal);
            core.WebMessageReceived+=OnMessage;
            core.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All,CoreWebView2WebResourceRequestSourceKinds.All);
            core.WebResourceRequested+=Requested;
            core.NavigationCompleted+=(_,e)=>{
                if(e.IsSuccess){Started.TrySetResult(true);Web.Focus();}
                else if(!Started.Task.IsCompleted)Started.TrySetException(new IOException(e.WebErrorStatus.ToString()));
            };
            core.ProcessFailed+=(_,e)=>{
                if(!closed&&e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited)core.Reload();
            };
            core.Navigate(Home);
        }
        catch(Exception e)
        {
            Started.TrySetException(e);
            if(!closed && ShowActivated){
                MessageBox.Show(this,"请检查 WebView2 运行时，或使用完整离线安装包重新安装。\n"+e.Message,"页间启动失败",MessageBoxButton.OK,MessageBoxImage.Error);
                Close();
            }
        }
    }

    private static string Mime(string path)=>Path.GetExtension(path).ToLowerInvariant() switch{
        ".html"=>"text/html; charset=utf-8",".js" or ".mjs"=>"text/javascript; charset=utf-8",".css"=>"text/css; charset=utf-8",
        ".pdf"=>"application/pdf",".wasm"=>"application/wasm",".mp4"=>"video/mp4",".webm"=>"video/webm",
        ".mp3"=>"audio/mpeg",".m4a"=>"audio/mp4",".ogg"=>"audio/ogg",".wav"=>"audio/wav",".flac"=>"audio/flac",
        ".woff2"=>"font/woff2",".woff"=>"font/woff",".ttf"=>"font/ttf",
        ".svg"=>"image/svg+xml",".jpg" or ".jpeg"=>"image/jpeg",".gif"=>"image/gif",".bmp"=>"image/bmp",
        ".avif"=>"image/avif",".webp"=>"image/webp",".png"=>"image/png",".ico"=>"image/x-icon",_=>"application/octet-stream"
    };

    private async void Requested(object? sender,CoreWebView2WebResourceRequestedEventArgs e)
    {
        var deferral=e.GetDeferral();
        try
        {
            var uri=new Uri(e.Request.Uri);
            byte[]? bytes=null;
            var path=Uri.UnescapeDataString(uri.AbsolutePath.TrimStart('/'));
            if(uri.Scheme=="https" && uri.IsDefaultPort && uri.Host=="assets.pageleaf.invalid" && VaultFiles.IsMedia(path)
                && (e.Request.Method=="GET"||e.Request.Method=="HEAD")){
                var source=Store.Media(path);
                long length=source.Length,first=0,last=length-1;
                bool partial=false;
                var headers="Content-Type: "+Mime(path)+"\r\nAccess-Control-Allow-Origin: https://app.pageleaf.invalid\r\nAccess-Control-Expose-Headers: Accept-Ranges, Content-Length, Content-Range\r\nAccept-Ranges: bytes\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff";
                if(e.Request.Headers.Contains("Range")){
                    var range=e.Request.Headers.GetHeader("Range");
                    if(System.Net.Http.Headers.RangeHeaderValue.TryParse(range,out var parsed)&& parsed.Unit=="bytes"&&parsed.Ranges.Count==1){
                        var section=parsed.Ranges.First();
                        first=section.From??Math.Max(0,length-section.To.GetValueOrDefault());
                        if(section.From.HasValue && section.To.HasValue) last=Math.Min(last,section.To.Value);
                        partial=true;
                    }
                    if(!partial||first>last){
                        source.Dispose();
                        e.Response=Web.CoreWebView2.Environment.CreateWebResourceResponse(null,416,"Range Not Satisfiable",headers+"\r\nContent-Range: bytes */"+length);
                        return;
                    }
                    headers+=$"\r\nContent-Range: bytes {first}-{last}/{length}";
                }
                var stream=new ResourceSegment(source,first,last-first+1);
                bool head=e.Request.Method=="HEAD";
                e.Response=Web.CoreWebView2.Environment.CreateWebResourceResponse(head?null:stream,partial?206:200,partial?"Partial Content":"OK",headers+"\r\nContent-Length: "+stream.Length);
                if(head)stream.Dispose();
                return;
            }
            if(uri.Scheme=="https" && uri.IsDefaultPort && e.Request.Method=="GET")
            {
                if(uri.Host=="app.pageleaf.invalid" && staticFiles.TryGetValue(path,out string? file))
                    bytes=File.ReadAllBytes(file);
                else if(uri.Host=="assets.pageleaf.invalid" && (e.ResourceContext==CoreWebView2WebResourceContext.Image||e.ResourceContext==CoreWebView2WebResourceContext.Fetch))
                    bytes=await Task.Run(()=>Store.Image(path));
            }
            if(!closed)
            {
                var headers="Content-Type: "+Mime(path)+"\r\nAccess-Control-Allow-Origin: https://app.pageleaf.invalid\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nContent-Security-Policy: "+Policy;
                e.Response=Web.CoreWebView2.Environment.CreateWebResourceResponse(bytes==null?null:new MemoryStream(bytes,false),
                    bytes==null?404:200,bytes==null?"Not Found":"OK",headers);
            }
        }
        catch(Exception){
            if(!closed)e.Response=Web.CoreWebView2.Environment.CreateWebResourceResponse(null,404,"Not Found","");
        }
        finally{deferral.Complete();}
    }

    private void Send(object message)
    {
        if(!closed)Web.CoreWebView2?.PostWebMessageAsJson(JsonSerializer.Serialize(message,ReaderStore.Json));
    }

    private async void OnMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if(closed || e.Source!=Home)return;
        int id=0;
        try
        {
            using var doc=JsonDocument.Parse(e.WebMessageAsJson);
            var request=doc.RootElement;
            id=request.GetProperty("id").GetInt32();
            var method=ReaderStore.Param(request,"method");
            var data=request.GetProperty("params");
            object? value;
            switch(method)
            {
                case "copyText":
                    var textToCopy=ReaderStore.Param(data,"text");
                    if(textToCopy.Length is 0 or > 4_000_000)throw new IOException("请复制较短的文字。");
                    try{System.Windows.Clipboard.SetText(textToCopy);}
                    catch(System.Runtime.InteropServices.ExternalException){throw new IOException("剪贴板正忙，请稍后再试。");}
                    value=true;
                    break;
                case "drop":
                    var drop=e.AdditionalObjects.OfType<CoreWebView2File>().FirstOrDefault();
                    if(drop!=null){
                        if(Directory.Exists(drop.Path))NewWindow(drop.Path);
                        else OpenPreview(drop.Path);
                    }
                    return;
                case "quickFile":
                    var pick=new OpenFileDialog{Title="快速预览单个文件",AddToRecent=false,Filter="阅读文件|*.md;*.pdf;*.epub;*.txt;*.docx;*.xlsx;*.csv;*.canvas;*.pptx|所有文件|*.*"};
                    if(pick.ShowDialog(this)==true)OpenPreview(pick.FileName);
                    value=true;break;
                case "hotkey":
                    value=Hotkey(data.GetProperty("enabled").GetBoolean());break;
                case "frame":
                    FrameTheme(data);value=WindowInfo();break;
                case "switchWindow":
                    var dest=ReaderStore.Param(data,"root");
                    var peer=Application.Current.Windows.OfType<ReaderWindow>().FirstOrDefault(x=>x.Store.Profile==Store.Profile&&!x.Store.PrivateActive&&x.Store.ActiveRoot==dest);
                    if(peer==null||Store.PrivateActive)throw new IOException("对应窗口已关闭。");
                    peer.RestoreVisible();peer.Send(new{@event="openPeer",detail=new{root=dest,path=ReaderStore.Param(data,"path")}});
                    value=true;break;
                case "windowOptions":
                    ConfigureOptions(data);value=WindowInfo();break;
                case "publishJumpTasks":
                    value=PublishJumpTasks(data);break;
                case "window":
                    value=WindowCommand(data);break;
                case "fonts":
                    value=Fonts.SystemFontFamilies.Select(f=>f.FamilyNames.Values.FirstOrDefault(n=>n.Any(c=>c>=0x4e00 && c<=0x9fff))??f.Source).Distinct().OrderBy(s=>s).ToArray();break;
                case "cover":
                    value=ChooseCover();break;
                case "publish":
                    value=await Publish(data);break;
                case "importJSON":
                    var restorePicker=new OpenFileDialog{Title="打开本地 JSON 文件",Filter="JSON|*.json",AddToRecent=false};
                    value=null;
                    if(restorePicker.ShowDialog(this)==true){
                        using var file=File.OpenRead(restorePicker.FileName);
                        if(file.Length>32*1024*1024)throw new IOException("文件过大，最多支持 32 MiB。");
                        value=await JsonSerializer.DeserializeAsync<JsonElement>(file);
                    }
                    break;
                case "export":
                    value=Export(ReaderStore.Param(data,"text"));break;
                case "updates":
                    value=await Releases.Check();break;
                case "verify":
                    var select=new OpenFileDialog{Title="选择下载的页间安装包或压缩包",Filter="页间发行文件|*.exe;*.zip",AddToRecent=false};
                    value=select.ShowDialog(this)==true ? await Releases.VerifyFile(select.FileName):null;
                    break;
                case "uiError":
                    if(Errors.Count<12)Errors.Add(ReaderStore.Param(data,"message"));return;
                case "fullscreen":
                    FullScreen(data.GetProperty("enabled").GetBoolean());value=full;break;
                case "external":
                    value=false;
                    if(Uri.TryCreate(ReaderStore.Param(data,"url"),UriKind.Absolute,out var uri)
                        && uri.Scheme is "https" or "http" && string.IsNullOrEmpty(uri.UserInfo)
                        && MessageBox.Show(this,"在系统浏览器中打开以下外部网址？\n\n"+uri.AbsoluteUri,"离开本地阅读器",MessageBoxButton.YesNo,MessageBoxImage.Question,MessageBoxResult.No)==MessageBoxResult.Yes)
                    {
                        Process.Start(new ProcessStartInfo(uri.AbsoluteUri){UseShellExecute=true});value=true;
                    }
                    break;
                case "open":
                    string path=ReaderStore.Param(data,"root");
                    if(path.Length==0)
                    {
                        var picker=new OpenFolderDialog{Title="选择 Obsidian 笔记库文件夹",Multiselect=false,AddToRecent=false};
                        if(picker.ShowDialog(this)!=true){Send(new{id,value=(object?)null});return;}
                        path=picker.FolderName;
                    }
                    value=await Store.CallAsync(method,data,path);
                    if(!closed)Title=Path.GetFileName(Path.TrimEndingDirectorySeparator(path==":demo:"?"观星笔记":path))+"  ·  页间";
                    break;
                default:
                    if(method=="clear"){CloseSiblings();ResetWindowOptions();}
                    value=await Store.CallAsync(method,data);
                    if(method is "clear" or "home")Title="页间  ·  Pageleaf";
                    if(method=="clear"&&!closed)await Web.CoreWebView2.Profile.ClearBrowsingDataAsync(CoreWebView2BrowsingDataKinds.AllProfile);
                    break;
            }
            Send(new{id,value});
            if(method=="init"&&!closed){
                Send(new{@event="shellReady",detail=new{primary=MainReader&&!Store.PrivateActive,interactive=ShowActivated,first=!initialized}});
                initialized=true;
            }
        }
        catch(Exception ex)
        {
            if(!closed)Send(new{id,error=ex is OperationCanceledException?"操作已取消。":ex.Message});
        }
    }

    private string? ChooseCover()
    {
        var picker=new OpenFileDialog{Title="选择书册封面",Filter="图像|*.png;*.jpg;*.jpeg;*.bmp",AddToRecent=false};
        if(picker.ShowDialog(this)!=true)return null;
        using var input=File.OpenRead(picker.FileName);
        if(input.Length>24*1024*1024)throw new IOException("请选择小于 24 MB 的图片。");
        var bitmap=new BitmapImage();bitmap.BeginInit();bitmap.StreamSource=input;
        bitmap.CacheOption=BitmapCacheOption.OnLoad;bitmap.DecodePixelWidth=420;bitmap.EndInit();
        if(bitmap.PixelHeight>2800)throw new IOException("请使用常规纵横比的封面。");
        var encoder=new JpegBitmapEncoder{QualityLevel=86};encoder.Frames.Add(BitmapFrame.Create(bitmap));
        using var output=new MemoryStream();encoder.Save(output);
        return "data:image/jpeg;base64,"+Convert.ToBase64String(output.ToArray());
    }

    private bool Export(string text)
    {
        var picker=new SaveFileDialog{FileName="页间摘录-"+DateTime.Now.ToString("yyyyMMdd-HHmm"),DefaultExt=".md",
            Title="导出到笔记库外的新 Markdown 文件",Filter="Markdown|*.md",AddToRecent=false,AddExtension=true,CreateTestFile=false};
        if(picker.ShowDialog(this)!=true)return false;
        string path=Path.GetFullPath(picker.FileName);
        if(!path.EndsWith(".md",StringComparison.OrdinalIgnoreCase)||Store.ProtectedDestination(path)||
            path.StartsWith(@"\\")||path.AsSpan(2).Contains(':'))throw new IOException("请在已打开的库和程序目录之外选择新的本地 .md 文件。");
        for(var d=new DirectoryInfo(Path.GetDirectoryName(path)!);d!=null;d=d.Parent)
            if(d.Attributes.HasFlag(FileAttributes.ReparsePoint))throw new IOException("请选择不含目录联接的本地文件夹。");
        using var f=new FileStream(path,FileMode.CreateNew,FileAccess.Write,FileShare.None);
        using var sw=new StreamWriter(f,new UTF8Encoding(false));sw.Write(text);
        return true;
    }

    private void FullScreen(bool state)
    {
        if(state==full)return;
        if(state&&miniMode)SetMini(false);
        full=state;
        if(state){
            savedState=WindowState;WindowState=WindowState.Normal;WindowChromeOff();WindowStyle=WindowStyle.None;
            ResizeMode=ResizeMode.NoResize;WindowState=WindowState.Maximized;
        }else{
            WindowState=WindowState.Normal;WindowStyle=WindowStyle.SingleBorderWindow;ResizeMode=ResizeMode.CanResize;
            ConfigureFrame();WindowState=savedState;
        }
        FrameState();Web.Focus();
    }
    private void WindowChromeOff()=>System.Windows.Shell.WindowChrome.SetWindowChrome(this,null);
}
