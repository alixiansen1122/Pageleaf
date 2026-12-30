using System.Runtime.InteropServices;
using System.Text.Json;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Shell;
using System.Windows.Threading;
using Pageleaf.Core;

namespace Pageleaf;

public sealed partial class ReaderWindow
{
    // Coordinates are native, physical screen pixels, including negative secondary-monitor offsets.
    [StructLayout(LayoutKind.Sequential)]
    private struct PixelBox { public int Left,Top,Right,Bottom; }
    [StructLayout(LayoutKind.Sequential)]
    private struct DisplayInfo { public int Size; public PixelBox Bounds,Area; public uint Flags; }
    [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]
    private struct TrayData
    {
        public uint Size;
        public IntPtr Window;
        public uint Id,Flags,Message;
        public IntPtr Icon;
        [MarshalAs(UnmanagedType.ByValTStr,SizeConst=128)] public string? Tip;
        public uint State,Mask;
        [MarshalAs(UnmanagedType.ByValTStr,SizeConst=256)] public string? Info;
        public uint Version;
        [MarshalAs(UnmanagedType.ByValTStr,SizeConst=64)] public string? InfoTitle;
        public uint InfoFlags;
        public Guid Guid;
        public IntPtr Balloon;
    }
    [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr window,out PixelBox rectangle);
    [DllImport("user32.dll")] private static extern IntPtr MonitorFromRect(ref PixelBox rectangle,uint flags);
    [DllImport("user32.dll")] private static extern bool GetMonitorInfoW(IntPtr monitor,ref DisplayInfo info);
    [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr window,IntPtr before,int x,int y,int width,int height,uint flags);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] private static extern uint RegisterWindowMessageW(string name);
    [DllImport("shell32.dll",CharSet=CharSet.Unicode)] private static extern bool Shell_NotifyIconW(uint message,ref TrayData data);
    [DllImport("shell32.dll",CharSet=CharSet.Unicode)] private static extern uint ExtractIconExW(string path,int index,IntPtr large,out IntPtr small,uint count);
    [DllImport("user32.dll")] private static extern bool DestroyIcon(IntPtr icon);
    [DllImport("user32.dll")] private static extern IntPtr LoadIconW(IntPtr module,IntPtr name);
    private const int TrayClick=0x8000+117;
    internal bool MainReader {get;init;}
    private HwndSource? optionSource;
    private uint shellRestart;
    private bool minimizeToTray,rememberBounds,trayVisible,placementRestored,miniMode,miniTop;
    private PixelBox preMini,normalBounds;
    private Size preMiniSize;
    private WindowState preMiniState;
    private IntPtr ownedIcon;
    private DispatcherTimer? geometryTimer;
    private void InitWindowOptions()
    {
        optionSource=HwndSource.FromHwnd(new WindowInteropHelper(this).Handle);
        optionSource?.AddHook(ShellHook);
        shellRestart=RegisterWindowMessageW("TaskbarCreated");
    }
    private void ReleaseWindowOptions()
    {
        geometryTimer?.Stop();
        SetTray(false);
        optionSource?.RemoveHook(ShellHook);
        if(ownedIcon!=IntPtr.Zero){DestroyIcon(ownedIcon);ownedIcon=IntPtr.Zero;}
    }
    private void ResetWindowOptions()
    {
        minimizeToTray=rememberBounds=false;
        geometryTimer?.Stop();
        if(miniMode)SetMini(false);
    }
    private void RestoreVisible()
    {
        if(closed)return;
        if(!IsVisible)Show();
        if(WindowState==WindowState.Minimized)WindowState=WindowState.Normal;
        SetTray(false);Activate();
    }
    private IntPtr ShellHook(IntPtr hwnd,int msg,IntPtr wp,IntPtr lp,ref bool handled)
    {
        if(closed)return IntPtr.Zero;
        if(msg==TrayClick){
            if(lp.ToInt64() is 0x202 or 0x205 or 0x203){
                Dispatcher.BeginInvoke(RestoreVisible);handled=true;
            }
        }else if(shellRestart!=0&&msg==shellRestart&&trayVisible){
            trayVisible=false;
            if(!SetTray(true))Dispatcher.BeginInvoke(RestoreVisible);
        }else if(msg==0x232)QueueGeometry(); // WM_EXITSIZEMOVE
        else if(msg==0x7e&&ShowActivated&&!full&&WindowState==WindowState.Normal){
            Dispatcher.BeginInvoke(()=>{
                if(!closed&&GetWindowRect(hwnd,out var bounds))PlaceVisible(bounds);
            });
        }
        return IntPtr.Zero;
    }
    private bool SetTray(bool enabled)
    {
        if(trayVisible==enabled)return true;
        if(optionSource==null)return false;
        if(enabled&&ownedIcon==IntPtr.Zero&&Environment.ProcessPath is string exe)
            ExtractIconExW(exe,0,IntPtr.Zero,out ownedIcon,1);
        var data=new TrayData{
            Size=(uint)Marshal.SizeOf<TrayData>(),Window=optionSource.Handle,Id=1,Message=TrayClick,Flags=7,
            Icon=ownedIcon!=IntPtr.Zero?ownedIcon:LoadIconW(IntPtr.Zero,new IntPtr(32512)),
            Tip="页间 Pageleaf · 单击恢复窗口"
        };
        bool ok=Shell_NotifyIconW(enabled?0u:2u,ref data);
        trayVisible=enabled&&ok;
        return ok;
    }
    private void WindowStateUpdated()
    {
        if(closed||!ShowActivated)return;
        if(WindowState==WindowState.Minimized&&minimizeToTray){
            Dispatcher.BeginInvoke(()=>{
                if(!closed&&minimizeToTray&&WindowState==WindowState.Minimized&&IsVisible&&SetTray(true))Hide();
            });
        }else if(WindowState!=WindowState.Minimized){
            if(trayVisible)SetTray(false);
            QueueGeometry();
        }
    }
    private bool CanRemember=>MainReader&&ShowActivated&&rememberBounds&&!Store.PrivateActive&&!closed&&!closing&&
        !full&&!miniMode&&optionSource!=null&&WindowState!=WindowState.Minimized;
    private void QueueGeometry()
    {
        if(!CanRemember)return;
        if(geometryTimer==null){
            geometryTimer=new DispatcherTimer{Interval=TimeSpan.FromMilliseconds(340)};
            geometryTimer.Tick+=(_,_)=>{geometryTimer.Stop();SaveGeometry();};
        }
        geometryTimer.Stop();geometryTimer.Start();
    }
    private void SaveGeometry()
    {
        if(!CanRemember)return;
        if(WindowState==WindowState.Normal)GetWindowRect(optionSource!.Handle,out normalBounds);
        if(normalBounds.Right<=normalBounds.Left||normalBounds.Bottom<=normalBounds.Top)return;
        Send(new{@event="rememberWindow",detail=new{left=normalBounds.Left,top=normalBounds.Top,
            width=normalBounds.Right-normalBounds.Left,height=normalBounds.Bottom-normalBounds.Top,
            maximized=WindowState==WindowState.Maximized}});
    }
    private void PlaceVisible(PixelBox rect)
    {
        if(optionSource==null||!ShowActivated)return;
        var display=new DisplayInfo{Size=Marshal.SizeOf<DisplayInfo>()};
        if(!GetMonitorInfoW(MonitorFromRect(ref rect,2),ref display))return;
        var area=display.Area;
        int w=Math.Min(rect.Right-rect.Left,area.Right-area.Left),h=Math.Min(rect.Bottom-rect.Top,area.Bottom-area.Top);
        if(w<1||h<1)return;
        int x=Math.Clamp(rect.Left,area.Left,area.Right-w),y=Math.Clamp(rect.Top,area.Top,area.Bottom-h);
        SetWindowPos(optionSource.Handle,IntPtr.Zero,x,y,w,h,0x14);
    }
    private void ConfigureOptions(JsonElement data)
    {
        static bool On(JsonElement obj,string key)=>obj.TryGetProperty(key,out var x)&&x.ValueKind==JsonValueKind.True;
        minimizeToTray=On(data,"tray");
        rememberBounds=On(data,"remember");
        if(!CanRemember)return;
        if(!placementRestored&&On(data,"initial")&&data.TryGetProperty("rect",out var r)&&r.ValueKind==JsonValueKind.Object){
            int Num(string key)=>r.TryGetProperty(key,out var n)&&n.ValueKind==JsonValueKind.Number&&n.TryGetInt32(out var i)?Math.Clamp(i,-100000,100000):0;
            int x=Num("left"),y=Num("top"),w=Num("width"),h=Num("height");
            if(w>=320&&h>=240&&w<=32768&&h<=32768){
                normalBounds=new PixelBox{Left=x,Top=y,Right=x+w,Bottom=y+h};
                PlaceVisible(normalBounds);
                if(On(r,"maximized"))WindowState=WindowState.Maximized;
            }
        }
        placementRestored=true;QueueGeometry();
    }
    // Explicit opt-in only. Use one private preview per entry and never add paths automatically.
    private int PublishJumpTasks(JsonElement data)
    {
        if(Store.PrivateActive||!ShowActivated||Environment.ProcessPath is not string exe)
            throw new IOException("隐私阅读和单文件预览不会更改任务栏。");
        var jump=new JumpList{ShowFrequentCategory=false,ShowRecentCategory=false};
        if(data.TryGetProperty("items",out var items)&&items.ValueKind==JsonValueKind.Array){
            if(Store.ActiveRoot is not string root)throw new IOException("请先打开笔记库。");
            var files=new VaultFiles(root);
            foreach(var entry in items.EnumerateArray().Take(10)){
                if(entry.ValueKind!=JsonValueKind.String||entry.GetString() is not string rel||
                    rel.Contains('"')||files.Identity(rel)==null)continue;
                string path=Path.GetFullPath(Path.Combine(root,rel));
                if(path.Length>245)continue;
                jump.JumpItems.Add(new JumpTask{
                    Title=Path.GetFileName(rel),Description=rel,ApplicationPath=exe,
                    Arguments="--preview \""+path+"\"",IconResourcePath=exe,IconResourceIndex=0
                });
            }
            if(jump.JumpItems.Count==0)throw new IOException("没有可加入的收藏，请检查文件是否可用。");
        }
        JumpList.SetJumpList(Application.Current,jump);
        return jump.JumpItems.Count;
    }
    private void SetMini(bool enabled)
    {
        if(closed||full||miniMode==enabled||optionSource==null)return;
        if(enabled){
            preMiniState=WindowState;miniTop=Topmost;
            WindowState=WindowState.Normal;
            if(!GetWindowRect(optionSource.Handle,out preMini))return;
            preMiniSize=new Size(Width,Height);
            miniMode=true;
            MinWidth=370;MinHeight=320;Width=460;Height=590;Topmost=ShowActivated;
            if(GetWindowRect(optionSource.Handle,out var r))PlaceVisible(r);
        }else{
            MinWidth=740;MinHeight=500;Topmost=miniTop;
            WindowState=WindowState.Normal;
            Width=preMiniSize.Width;Height=preMiniSize.Height;
            PlaceVisible(preMini);WindowState=preMiniState;
            miniMode=false;
        }
        FrameState();
    }
}
