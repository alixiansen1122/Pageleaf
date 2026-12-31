#ifndef Payload
  #define Payload "..\outputs\Pageleaf-4.0\Pageleaf"
#endif
#ifndef Destination
  #define Destination "..\outputs\Pageleaf-4.0"
#endif
#ifndef RuntimeFile
  #define RuntimeFile "..\tmp\pageleaf-next\WebView2-x64.exe"
#endif
[Setup]
AppId={{CDC22101-0A65-42EC-B462-BF65236984DC}
AppName=页间 Pageleaf
AppVersion=4.0.0
AppPublisher=Pageleaf
DefaultDirName={localappdata}\Programs\Pageleaf
DisableDirPage=yes
DefaultGroupName=页间
DisableProgramGroupPage=yes
UsePreviousAppDir=no
UsePreviousTasks=no
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
PrivilegesRequired=lowest
WizardStyle=modern
SetupIconFile=Assets\Pageleaf.ico
UninstallDisplayIcon={app}\Pageleaf.exe
Uninstallable=not ExtractOnly
CreateUninstallRegKey=not ExtractOnly
OutputDir={#Destination}
OutputBaseFilename=Pageleaf-4.0.0-win-x64-Setup
Compression=lzma2/fast
SolidCompression=yes
CloseApplications=no
RestartApplications=no
ChangesAssociations=yes
[Languages]
Name: "zh"; MessagesFile: "Assets\ChineseSimplified.isl"
[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式"; Flags: unchecked; Check: not ExtractOnly
Name: "contextmenu"; Description: "在文件夹右键菜单中添加“用页间阅读”"; Flags: unchecked; Check: not ExtractOnly
Name: "preview"; Description: "在文件右键菜单中添加“页间快速预览”"; Flags: unchecked; Check: not ExtractOnly
[Registry]
Root: HKCU; Subkey: "Software\Classes\*\shell\PageleafPreview"; ValueType: string; ValueData: "页间快速预览"; Flags: uninsdeletekey; Tasks: preview; Check: not ExtractOnly
Root: HKCU; Subkey: "Software\Classes\*\shell\PageleafPreview"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\Pageleaf.exe"""; Tasks: preview; Check: not ExtractOnly
Root: HKCU; Subkey: "Software\Classes\*\shell\PageleafPreview\command"; ValueType: string; ValueData: """{app}\Pageleaf.exe"" --preview ""%1"""; Tasks: preview; Check: not ExtractOnly
Root: HKCU; Subkey: "Software\Classes\Applications\Pageleaf.exe\shell\open\command"; ValueType: string; ValueData: """{app}\Pageleaf.exe"" --preview ""%1"""; Flags: uninsdeletekey; Tasks: preview; Check: not ExtractOnly
Root: HKCU; Subkey: "Software\Classes\Directory\shell\Pageleaf"; ValueType: string; ValueData: "用页间阅读"; Flags: uninsdeletekey; Tasks: contextmenu; Check: not ExtractOnly
Root: HKCU; Subkey: "Software\Classes\Directory\shell\Pageleaf"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\Pageleaf.exe"""; Tasks: contextmenu; Check: not ExtractOnly
Root: HKCU; Subkey: "Software\Classes\Directory\shell\Pageleaf\command"; ValueType: string; ValueData: """{app}\Pageleaf.exe"" --vault ""%1"""; Tasks: contextmenu; Check: not ExtractOnly
[Files]
Source: "{#Payload}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#RuntimeFile}"; DestDir: "{tmp}"; DestName: "Pageleaf-WebView2-x64.exe"; Flags: deleteafterinstall nocompression; Check: NeedsRuntime
[Icons]
Name: "{userprograms}\页间 Pageleaf"; Filename: "{app}\Pageleaf.exe"; Check: not ExtractOnly
Name: "{userdesktop}\页间 Pageleaf"; Filename: "{app}\Pageleaf.exe"; Tasks: desktopicon; Check: not ExtractOnly
[Run]
Filename: "{tmp}\Pageleaf-WebView2-x64.exe"; Parameters: "/silent /install"; StatusMsg: "正在准备 Microsoft Edge WebView2 离线运行环境…"; Flags: waituntilterminated; Check: NeedsRuntime
Filename: "{app}\Pageleaf.exe"; Description: "启动页间"; Flags: nowait postinstall skipifsilent; Check: not ExtractOnly
[Code]
function ExtractOnly: Boolean;
begin
  Result := ExpandConstant('{param:EXTRACTONLY|0}') = '1';
end;

function RuntimePresent(RootKey: Integer): Boolean;
var
  Version: String;
begin
  Result := RegQueryStringValue(RootKey, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', Version)
    and (Version <> '') and (Version <> '0.0.0.0');
end;

function NeedsRuntime: Boolean;
begin
  Result := (not ExtractOnly) and (not RuntimePresent(HKLM32)) and (not RuntimePresent(HKCU32));
end;

function InitializeSetup: Boolean;
begin
  Result := True;
  if (not ExtractOnly) and CheckForMutexes('Local\Pageleaf.Reader.v1') then begin
    MsgBox('请先退出正在运行的页间，再打开安装包。', mbInformation, MB_OK);
    Result := False;
  end;
end;
