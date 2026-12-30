using System.Runtime.InteropServices;
using System.Text.Json;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Shell;

namespace Pageleaf;

public sealed partial class ReaderWindow
{
    [DllImport("user32.dll")] private static extern bool RegisterHotKey(IntPtr handle,int id,uint modifiers,uint key);
    [DllImport("user32.dll")] private static extern bool UnregisterHotKey(IntPtr handle,int id);
    private HwndSource? shortcut;
    private IntPtr ShortcutHook(IntPtr hwnd,int msg,IntPtr wParam,IntPtr lParam,ref bool handled){
        if(msg==0x312&&wParam.ToInt32()==71){
            RestoreVisible();Web.Focus();Send(new{@event="quickFind",detail=new{}});handled=true;
        }
        return IntPtr.Zero;
    }
    private bool Hotkey(bool enabled){
        if(shortcut!=null){
            UnregisterHotKey(shortcut.Handle,71);shortcut.RemoveHook(ShortcutHook);shortcut=null;
        }
        if(!enabled)return false;
        var source=HwndSource.FromHwnd(new WindowInteropHelper(this).Handle);
        if(source==null||!RegisterHotKey(source.Handle,71,0x4003,0x20))throw new IOException("Ctrl+Alt+空格 已被占用。");
        shortcut=source;source.AddHook(ShortcutHook);return true;
    }
    internal ReaderWindow OpenPreview(string path){
        var other=new ReaderWindow(Store.Profile,true){Width=940,Height=740,ShowActivated=ShowActivated,ShowInTaskbar=ShowInTaskbar};
        try{
            other.Store.Preview(path);
            if(!ShowActivated){other.WindowStartupLocation=WindowStartupLocation.Manual;other.Left=-4000;other.Top=-4000;}
            other.Show();return other;
        }catch{other.Close();throw;}
    }
    private static bool CanUseBackdrop => OperatingSystem.IsWindowsVersionAtLeast(10,0,22621)
        && !SystemParameters.HighContrast;
    private bool backdrop, dark, nativeDrag;
    private Color edge=Color.FromRgb(235,241,238);
    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd,int attribute,ref int value,int size);
    private bool SetAttribute(int attribute,int value)
    {
        var handle=new WindowInteropHelper(this).Handle;
        return handle!=IntPtr.Zero && DwmSetWindowAttribute(handle,attribute,ref value,sizeof(int))>=0;
    }

    private void InitFrame()
    {
        ConfigureFrame();
        Closing+=(_,_)=>Hotkey(false);
        SourceInitialized+=(_,_)=>{
            InitWindowOptions();
            if(OperatingSystem.IsWindowsVersionAtLeast(10,0,22000))SetAttribute(33,2);
            backdrop=CanUseBackdrop && SetAttribute(38,2);
            ConfigureFrame();
        };
        StateChanged+=(_,_)=>{FrameState();WindowStateUpdated();};
        Activated+=(_,_)=>FrameState();
        Deactivated+=(_,_)=>FrameState();
    }

    private void ConfigureFrame()
    {
        if(full)return;
        WindowChrome.SetWindowChrome(this,new WindowChrome {
            CaptionHeight=0, ResizeBorderThickness=new Thickness(5),
            GlassFrameThickness=backdrop?new Thickness(-1):new Thickness(0),
            CornerRadius=new CornerRadius(0),UseAeroCaptionButtons=false
        });
        Background=backdrop?Brushes.Transparent:new SolidColorBrush(edge);
        // The WebView owns a child HWND. Leave the native resize hit area uncovered.
        FrameState();
    }

    private object WindowInfo()=>new {maximized=WindowState==WindowState.Maximized,topmost=Topmost,
        active=IsActive,backdrop,full,nativeDrag,miniMode};
    private void TintFrame()
    {
        if(!OperatingSystem.IsWindowsVersionAtLeast(10,0,22000))return;
        // DWMWA_BORDER_COLOR uses COLORREF. Let Windows provide the inactive/high contrast border.
        int color=IsActive&&!SystemParameters.HighContrast&&!full
            ? edge.R | (edge.G<<8) | (edge.B<<16) : -1;
        SetAttribute(34,color);
    }
    private void FrameState()
    {
        if(closed)return;
        TintFrame();
        Web.Margin=new Thickness(full||WindowState==WindowState.Maximized?0:5);
        if(Started.Task.IsCompletedSuccessfully)Send(new{@event="windowState",detail=WindowInfo()});
    }
    private void FrameTheme(JsonElement data)
    {
        dark=data.TryGetProperty("dark",out var v)&&v.ValueKind==JsonValueKind.True;
        SetAttribute(20,dark?1:0);
        var hex=ReaderStore.Param(data,"edge");
        if(hex.Length==7 && hex[0]=='#'&&int.TryParse(hex.AsSpan(1),System.Globalization.NumberStyles.HexNumber,null,out int rgb)){
            edge=Color.FromRgb((byte)(rgb>>16),(byte)(rgb>>8),(byte)rgb);
            if(!backdrop)Background=new SolidColorBrush(edge);
            TintFrame();
        }
        var title=ReaderStore.Param(data,"title");
        Title=(title.Length>0?title[..Math.Min(180,title.Length)]:"Pageleaf")+"  ·  页间";
    }

    internal ReaderWindow NewWindow(string? root,string path="",string anchor="",double? ratio=null)
    {
        var other=new ReaderWindow(Store.Profile,Store.PrivateActive){
            ShowActivated=ShowActivated, ShowInTaskbar=ShowInTaskbar,
            WindowStartupLocation=WindowStartupLocation.Manual,
            Width=Math.Max(MinWidth,Math.Min(ActualWidth,SystemParameters.WorkArea.Width*.94)),
            Height=Math.Max(MinHeight,Math.Min(ActualHeight,SystemParameters.WorkArea.Height*.94)),
            Left=Left+30, Top=Top+30
        };
        other.Store.InitialRoot=root;
        other.Store.Launch=new {path,anchor,ratio,shelf=string.IsNullOrEmpty(path)};
        if(ShowActivated && (WindowState!=WindowState.Normal || !double.IsFinite(Left+Top)))
            other.WindowStartupLocation=WindowStartupLocation.CenterScreen;
        other.Show();
        return other;
    }
    private object WindowCommand(JsonElement data)
    {
        switch(ReaderStore.Param(data,"action")){
            case "minimize":WindowState=WindowState.Minimized;break;
            case "maximize":
                if(!full)WindowState=WindowState==WindowState.Maximized?WindowState.Normal:WindowState.Maximized;
                break;
            case "pin":Topmost=!Topmost;FrameState();break;
            case "mini":SetMini(!miniMode);break;
            case "close":Dispatcher.BeginInvoke(Close);break;
            case "drag":
                if(System.Windows.Input.Mouse.LeftButton==System.Windows.Input.MouseButtonState.Pressed)
                    DragMove();
                break;
            case "new":
                var path=ReaderStore.Param(data,"path");
                var anchor=ReaderStore.Param(data,"anchor");
                double? ratio=data.TryGetProperty("ratio",out var value)&&value.ValueKind==JsonValueKind.Number
                    &&value.TryGetDouble(out var n)&&double.IsFinite(n)?Math.Clamp(n,0,1):null;
                if(Store.PreviewFile is string preview && Store.PrivateActive &&
                    string.Equals(Store.ActiveRoot,Path.GetDirectoryName(preview),StringComparison.OrdinalIgnoreCase)){
                    if(path.Length>0)OpenPreview(preview);
                    else NewWindow(null);
                }else NewWindow(Store.ActiveRoot,path,anchor,ratio);
                break;
        }
        return WindowInfo();
    }
    private void CloseSiblings()
    {
        foreach(var w in Application.Current.Windows.OfType<ReaderWindow>().ToArray())
            if(w!=this&&w.Store.Profile==Store.Profile){w.flushed=true;w.Close();}
    }
}
