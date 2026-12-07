#ifndef AppVersion
  #error AppVersion must be supplied by build-release.ps1
#endif
#ifndef PayloadDir
  #error PayloadDir must be supplied by build-release.ps1
#endif
#ifndef OutputDir
  #error OutputDir must be supplied by build-release.ps1
#endif

#define MyAppName "NewzDeck"
#define MyAppExeName "NewzDeck.exe"
#define MyPublisher "NewzDeck"
#define MyURL "https://www.newzdeck.com"

[Setup]
; Stable product identity from the proven v3.5.31+ installer. Never change this.
AppId={{A84C814C-704C-4C7D-A20B-BA5DD83F9429}
AppName={#MyAppName}
AppVersion={#AppVersion}
AppVerName={#MyAppName} v{#AppVersion}
AppPublisher={#MyPublisher}
AppPublisherURL={#MyURL}
AppSupportURL={#MyURL}
AppUpdatesURL={#MyURL}
DefaultDirName={code:InstallDirectory}
DefaultGroupName=NewzDeck
DisableProgramGroupPage=yes
AllowNoIcons=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
SetupArchitecture=x64
MinVersion=10.0
OutputDir={#OutputDir}
OutputBaseFilename=NewzDeck_v{#AppVersion}_Setup
SetupIconFile={#PayloadDir}\NewzDeck.ico
UninstallDisplayName=NewzDeck
UninstallDisplayIcon={app}\NewzDeck.ico
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no
CloseApplicationsFilter=NewzDeck.exe,NewzDeckService.exe,NewzDeckTray.exe,NewzDeckPicker.exe,NewzDeckThumb.exe,NewzDeckYenc.exe
UsePreviousAppDir=yes
UsePreviousTasks=yes
VersionInfoVersion={#AppVersion}.0
VersionInfoCompany=NewzDeck
VersionInfoDescription=NewzDeck Setup
VersionInfoProductName=NewzDeck
VersionInfoProductVersion={#AppVersion}

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[InstallDelete]
; Deterministic release timestamps can make an old same-size Python bytecode cache
; look current to CPython. Remove only NewzDeck's adjacent application cache on upgrade.
Type: filesandordirs; Name: "{app}\__pycache__"
; v3.6.50 removes only known retired NewzDeck binaries left by older overlays.
Type: files; Name: "{app}\NewzDeckBootstrap.exe"
Type: files; Name: "{app}\NewzDeckCore.exe"

[Files]
; Overlay the exact source-built payload. Extra/generated files in the install
; directory are deliberately not purged during upgrades.
Source: "{#PayloadDir}\*"; DestDir: "{app}"; Excludes: "\NewzDeck.portable"; Flags: ignoreversion recursesubdirs createallsubdirs

Source: "{#RuntimeDir}\*"; DestDir: "{app}\runtime"; Check: IsAdminInstallMode; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#PayloadDir}\NewzDeckService.exe"; DestName: "NewzDeckSetupService.exe"; Flags: dontcopy

[UninstallDelete]
Type: dirifempty; Name: "{app}"; Check: IsAdminInstallMode
Type: dirifempty; Name: "{commonpf64}\NewzDeck"; Check: IsAdminInstallMode

[Icons]
Name: "{group}\NewzDeck"; Filename: "{app}\NewzDeck.exe"; WorkingDir: "{app}"; IconFilename: "{app}\NewzDeck.ico"
Name: "{autodesktop}\NewzDeck"; Filename: "{app}\NewzDeck.exe"; WorkingDir: "{app}"; IconFilename: "{app}\NewzDeck.ico"; Tasks: desktopicon

; Normal installs are not auto-launched. The verified About & Updates /SILENT
; /update path is coordinated in [Code] and relaunches only after service/tray restoration.

[Code]
const
  ServiceRegKey = 'SYSTEM\CurrentControlSet\Services\NewzDeckService';
  TrayRunKey = 'Software\Microsoft\Windows\CurrentVersion\Run';
  TrayRunValue = 'NewzDeckTray';
  WM_CLOSE = $0010;
  PROCESS_TERMINATE = $0001;
  SYNCHRONIZE = $00100000;
  WAIT_OBJECT_0 = 0;
  WAIT_TIMEOUT = 258;

var
  ServiceWasInstalled: Boolean;
  TrayAutostartWasEnabled: Boolean;
  TrayWasRunning: Boolean;
  UpdateMode: Boolean;
  ManagedSilentUpdate: Boolean;

function GetWindowThreadProcessId(hWnd: HWND; var ProcessId: DWORD): DWORD;
  external 'GetWindowThreadProcessId@user32.dll stdcall';
function OpenProcess(DesiredAccess: DWORD; InheritHandle: Integer; ProcessId: DWORD): THandle;
  external 'OpenProcess@kernel32.dll stdcall';
function WaitForSingleObject(Handle: THandle; Milliseconds: DWORD): DWORD;
  external 'WaitForSingleObject@kernel32.dll stdcall';
function TerminateProcess(Handle: THandle; ExitCode: DWORD): Integer;
  external 'TerminateProcess@kernel32.dll stdcall';
function CloseHandle(Handle: THandle): Integer;
  external 'CloseHandle@kernel32.dll stdcall';

function InstallDirectory(Param: String): String;
begin
  if IsAdminInstallMode then
    Result := ExpandConstant('{commonpf64}\NewzDeck\Service')
  else
    Result := ExpandConstant('{localappdata}\Programs\NewzDeck');
end;

function ServiceInstalled(): Boolean;
begin
  Result := RegKeyExists(HKLM, ServiceRegKey);
end;

function IsUpdateMode(): Boolean;
var
  I: Integer;
begin
  Result := False;
  for I := 1 to ParamCount do
  begin
    if Lowercase(ParamStr(I)) = '/update' then
    begin
      Result := True;
      Exit;
    end;
  end;
end;

function IsManagedSilentUpdate(): Boolean;
var
  I: Integer;
begin
  Result := False;
  if not IsUpdateMode() then
    Exit;
  for I := 1 to ParamCount do
  begin
    { About & Updates deliberately uses /SILENT. CI upgrade smoke tests use
      /VERYSILENT, so they stay non-relaunching and do not spawn the app. }
    if Lowercase(ParamStr(I)) = '/silent' then
    begin
      Result := True;
      Exit;
    end;
  end;
end;

function QuoteArg(const S: String): String;
begin
  Result := '"' + S + '"';
end;

function CloseExistingTrayForUpgrade(): String;
var
  TrayWindow: HWND;
  TrayProcess: THandle;
  TrayPid: DWORD;
  WaitResult: DWORD;
  Attempt: Integer;
  Poll: Integer;
begin
  Result := '';

  { A hidden window can disappear before the owning Go process has finished
    unwinding and released NewzDeckTray.exe. Capture the process handle BEFORE
    WM_CLOSE, then wait on the process itself. }
  for Attempt := 1 to 4 do
  begin
    TrayWindow := FindWindowByClassName('NewzDeckTrayWindow');
    if TrayWindow = 0 then
    begin
      Sleep(250);
      TrayWindow := FindWindowByClassName('NewzDeckTrayWindow');
      if TrayWindow = 0 then
      begin
        Sleep(300);
        Exit;
      end;
    end;

    TrayPid := 0;
    GetWindowThreadProcessId(TrayWindow, TrayPid);
    TrayProcess := 0;
    if TrayPid <> 0 then
      TrayProcess := OpenProcess(SYNCHRONIZE or PROCESS_TERMINATE, 0, TrayPid);

    PostMessage(TrayWindow, WM_CLOSE, 0, 0);

    if TrayProcess <> 0 then
    begin
      WaitResult := WaitForSingleObject(TrayProcess, 10000);
      if WaitResult = WAIT_TIMEOUT then
      begin
        Log('NewzDeck tray did not exit after WM_CLOSE; using bounded forced termination.');
        if TerminateProcess(TrayProcess, 0) = 0 then
        begin
          CloseHandle(TrayProcess);
          Result := 'NewzDeck Setup could not close the existing tray companion. Setup stopped before replacing application files. Exit NewzDeck from the notification area or restart Windows, then run Setup again.';
          Exit;
        end;
        WaitResult := WaitForSingleObject(TrayProcess, 5000);
      end;

      CloseHandle(TrayProcess);
      if WaitResult <> WAIT_OBJECT_0 then
      begin
        Result := 'NewzDeck Setup could not confirm that the existing tray companion exited. Setup stopped before replacing application files. Exit NewzDeck from the notification area or restart Windows, then run Setup again.';
        Exit;
      end;
    end
    else
    begin
      for Poll := 1 to 50 do
      begin
        if FindWindowByClassName('NewzDeckTrayWindow') = 0 then
        begin
          Sleep(750);
          Break;
        end;
        Sleep(100);
      end;

      if FindWindowByClassName('NewzDeckTrayWindow') <> 0 then
      begin
        Result := 'NewzDeck Setup could not close the existing tray companion. Setup stopped before replacing application files. Exit NewzDeck from the notification area or restart Windows, then run Setup again.';
        Exit;
      end;
    end;
  end;

  Sleep(300);
end;

procedure InitializeWizard();
begin
  { Keep the installer visible above ordinary application windows. }
  WizardForm.FormStyle := fsStayOnTop;
end;

function StopExistingServiceForUpgrade(): String;
var
  Helper: String;
  ResultCode: Integer;
begin
  Result := '';
  if not ServiceWasInstalled then
    Exit;

  Helper := ExpandConstant('{tmp}\NewzDeckSetupService.exe');
  if not Exec(Helper, 'stop', ExpandConstant('{tmp}'), SW_HIDE, ewWaitUntilTerminated, ResultCode) then
  begin
    Result := 'Setup could not stop the existing NewzDeck service.';
    Exit;
  end;

  if ResultCode <> 0 then
  begin
    Result := 'The existing NewzDeck background service did not stop cleanly (error ' + IntToStr(ResultCode) + '). Setup stopped before replacing any application files. Try again after closing NewzDeck, or restart Windows if the service remains stuck.';
    Exit;
  end;

  { The helper process itself has now exited, so its executable handle is gone.
    Give filesystem filter drivers a brief scheduling turn before file overlay. }
  Sleep(300);
end;

procedure TerminateUpgradeNativeHelper(const ImageName: String);
var
  Locator, Processes, Process: Variant;
  InstalledPath: String;
  ProcessHandle: THandle;
  I: Integer;
begin
  InstalledPath := ExpandConstant('{app}\') + ImageName;
  try
    Locator := CreateOleObject('WbemScripting.SWbemLocator');
    Processes := Locator.ConnectServer('.', 'root\CIMV2').ExecQuery(
      'SELECT ProcessId, ExecutablePath FROM Win32_Process WHERE Name=''' + ImageName + '''');
    for I := 0 to Processes.Count - 1 do
    begin
      Process := Processes.ItemIndex(I);
      if not VarIsNull(Process.ExecutablePath) then
      begin
        if CompareText(Process.ExecutablePath, InstalledPath) = 0 then
        begin
          ProcessHandle := OpenProcess(PROCESS_TERMINATE or SYNCHRONIZE, 0, Process.ProcessId);
          if ProcessHandle <> 0 then
          begin
            try
              if TerminateProcess(ProcessHandle, 0) <> 0 then
                WaitForSingleObject(ProcessHandle, 2500);
            finally
              CloseHandle(ProcessHandle);
            end;
          end;
        end;
      end;
    end;
  except
    Log('Could not enumerate installed ' + ImageName + '; Restart Manager will check its file.');
  end;
end;

procedure StopUpgradeNativeHelpers();
begin
  { v3.6.8 can leave NewzDeckPicker.exe alive for the old taskbar-fix path.
    Persistent native thumbnail/yEnc workers can also briefly outlive their
    backend owner. Stop only helpers from this installation after the
    tray/service handoff, then give Windows time to release executable maps. }
  TerminateUpgradeNativeHelper('NewzDeckPicker.exe');
  TerminateUpgradeNativeHelper('NewzDeckThumb.exe');
  TerminateUpgradeNativeHelper('NewzDeckYenc.exe');
  Sleep(750);
end;

procedure CloseInstalledAppWindowForUpdate();
var
  AppExe: String;
  ResultCode: Integer;
begin
  if not UpdateMode then
    Exit;

  { The launcher owns bounded Chromium NewzDeck-window discovery. In the managed
    About & Updates path this runs before file overlay so the visible app closes
    before Setup stops/restores the tray and service. A post-install safety call
    remains harmless if no NewzDeck browser window is left. }
  AppExe := ExpandConstant('{app}\NewzDeck.exe');
  if not FileExists(AppExe) then
  begin
    Log('Updated NewzDeck.exe is unavailable; the stale browser-hosted app window could not be closed by Setup.');
    Exit;
  end;

  if not ExecAsOriginalUser(AppExe, '--close-app-windows', ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, ResultCode) then
    Log('Setup could not launch NewzDeck.exe to close the browser-hosted app window.')
  else
    Log('NewzDeck browser-window close mode exit=' + IntToStr(ResultCode));

  Sleep(300);
end;

function RegValueEqualsServiceAccount(): Boolean;
var
  Account: String;
begin
  Result := RegQueryStringValue(HKLM, ServiceRegKey, 'ObjectName', Account) and
            (CompareText(Account, 'NT SERVICE\NewzDeckService') = 0);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ResultCode: Integer;
begin
  Result := '';
  if IsAdminInstallMode then
  begin
    if CompareText(ExpandConstant('{app}'), InstallDirectory('')) <> 0 then
    begin
      Result := 'The all-users installation requires ' + InstallDirectory('') + '.';
      Exit;
    end;
    ExtractTemporaryFile('NewzDeckSetupService.exe');
    if not Exec(ExpandConstant('{tmp}\NewzDeckSetupService.exe'), 'prepare-install-target',
                ExpandConstant('{tmp}'), SW_HIDE, ewWaitUntilTerminated, ResultCode) or (ResultCode <> 0) then
    begin
      Result := 'Unsafe Program Files installation directory. Ask an administrator to repair its ownership and permissions.';
      Exit;
    end;
  end;
  if FileExists(ExpandConstant('{app}\NewzDeck.portable')) then
  begin
    Result := 'Choose a different installation folder. This folder contains NewzDeck Portable.';
    Exit;
  end;
  UpdateMode := IsUpdateMode();
  ManagedSilentUpdate := IsManagedSilentUpdate();
  ServiceWasInstalled := ServiceInstalled();
  if ServiceWasInstalled and not IsAdminInstallMode then
  begin
    if not RegValueEqualsServiceAccount() then
    begin
      Result := 'Run Setup for all users to replace the legacy background service.';
      Exit;
    end;
    ServiceWasInstalled := False;
  end;
  TrayWasRunning := FindWindowByClassName('NewzDeckTrayWindow') <> 0;
  TrayAutostartWasEnabled := RegValueExists(HKCU, TrayRunKey, TrayRunValue);

  { The one-click About & Updates path closes the browser-hosted UI before
    any application file is overlaid. }
  if ManagedSilentUpdate and not IsAdminInstallMode then
    CloseInstalledAppWindowForUpdate();

  { Close the signed-in-user tray companion and wait for the real process to
    exit before Inno's Restart Manager/file overlay work begins. }
  Result := CloseExistingTrayForUpgrade();
  if Result <> '' then
    Exit;

  if ServiceWasInstalled then
  begin
    Result := StopExistingServiceForUpgrade();
    if Result <> '' then
      Exit;
  end;

  if ServiceWasInstalled and not RegValueEqualsServiceAccount() then
  begin
    if not Exec(ExpandConstant('{tmp}\NewzDeckSetupService.exe'), 'uninstall',
                ExpandConstant('{tmp}'), SW_HIDE, ewWaitUntilTerminated, ResultCode) or (ResultCode <> 0) then
    begin
      Result := 'Could not remove the legacy service registration.';
      Exit;
    end;
    ServiceWasInstalled := False;
    MsgBox('After Setup, open Settings as your desktop user and install the protected background service.', mbInformation, MB_OK);
  end;
  StopUpgradeNativeHelpers();
end;

procedure RepairAndStartExistingService();
var
  Helper: String;
  ResultCode: Integer;
begin
  if not ServiceWasInstalled then Exit;
  Helper := ExpandConstant('{app}\NewzDeckService.exe');
  if Exec(Helper, 'verify-registration', ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, ResultCode) and (ResultCode = 0) then
  begin
    if not Exec(Helper, 'start', ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, ResultCode) or (ResultCode <> 0) then
      MsgBox('The protected service could not start. Open Background Service settings to repair it.', mbError, MB_OK);
  end
  else
  begin
    if not Exec(Helper, 'uninstall', ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, ResultCode) or (ResultCode <> 0) then
      RaiseException('Could not remove the unsafe legacy service registration.');
    MsgBox('The legacy service was removed. Open NewzDeck as the desktop user and install the background service in Settings to authorize access to that profile.', mbInformation, MB_OK);
  end;
end;

procedure RefreshTrayAutostart();
var
  Cmd: String;
begin
  if not TrayAutostartWasEnabled then
    Exit;

  Cmd := QuoteArg(ExpandConstant('{app}\NewzDeckTray.exe')) +
         ' --app-dir ' + QuoteArg(ExpandConstant('{app}')) +
         ' --user-root ' + QuoteArg(ExpandConstant('{localappdata}\NewzDeck')) +
         ' --version {#AppVersion}';
  RegWriteStringValue(HKCU, TrayRunKey, TrayRunValue, Cmd);
end;

procedure RestoreTrayAfterInstall();
var
  Tray, Params: String;
  ResultCode: Integer;
begin
  if not (ServiceWasInstalled or TrayWasRunning or TrayAutostartWasEnabled) then
    Exit;

  Tray := ExpandConstant('{app}\NewzDeckTray.exe');
  if not FileExists(Tray) then
    Exit;

  Params := '--app-dir ' + QuoteArg(ExpandConstant('{app}')) +
            ' --user-root ' + QuoteArg(ExpandConstant('{localappdata}\NewzDeck')) +
            ' --version {#AppVersion}';

  if not ExecAsOriginalUser(Tray, Params, ExpandConstant('{app}'), SW_HIDE, ewNoWait, ResultCode) then
    Log('Setup could not restore the NewzDeck tray companion.')
  else
    Log('Setup restored the NewzDeck tray companion.');
end;

procedure RelaunchAppAfterUpdate();
var
  AppExe: String;
  ResultCode: Integer;
begin
  if not UpdateMode then
    Exit;
  if WizardSilent and not ManagedSilentUpdate then
    Exit;

  AppExe := ExpandConstant('{app}\NewzDeck.exe');
  if not FileExists(AppExe) then
    Exit;

  if not ExecAsOriginalUser(AppExe, '', ExpandConstant('{app}'), SW_SHOWNORMAL, ewNoWait, ResultCode) then
    MsgBox('NewzDeck was updated successfully, but Setup could not reopen the application. Start NewzDeck from the Start menu.', mbInformation, MB_OK)
  else
    Log('Setup relaunched NewzDeck after the successful update.');
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  ResultCode: Integer;
begin
  if CurStep = ssPostInstall then
  begin
    if IsAdminInstallMode then
    begin
      if not Exec(ExpandConstant('{tmp}\NewzDeckSetupService.exe'), 'verify-install-target',
                  ExpandConstant('{tmp}'), SW_HIDE, ewWaitUntilTerminated, ResultCode) or (ResultCode <> 0) then
        RaiseException('The installed service runtime failed its ownership and permissions check. Repair the protected installation before starting the service.');
    end
    else
      CloseInstalledAppWindowForUpdate();
    RepairAndStartExistingService();
    RefreshTrayAutostart();
    RestoreTrayAfterInstall();
  end
  else if CurStep = ssDone then
    RelaunchAppAfterUpdate();
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  { Reassert foreground/topmost state after page changes so folder/UAC handoffs
    cannot leave the main installer hidden behind other windows. }
  WizardForm.FormStyle := fsStayOnTop;
  WizardForm.BringToFront;
end;

function InitializeUninstall(): Boolean;
var
  Helper, ImagePath: String;
  OwnsService: Boolean;
  ResultCode: Integer;
begin
  Result := True;
  OwnsService := IsAdminInstallMode;
  if not OwnsService and RegQueryStringValue(HKLM, ServiceRegKey, 'ImagePath', ImagePath) then
    OwnsService := Pos(Lowercase(QuoteArg(ExpandConstant('{app}\NewzDeckService.exe')) + ' '), Lowercase(ImagePath)) = 1;
  if OwnsService and ServiceInstalled() then
  begin
    Helper := ExpandConstant('{sys}\sc.exe');
    ShellExec('runas', Helper, 'stop NewzDeckService', ExpandConstant('{sys}'), SW_HIDE, ewWaitUntilTerminated, ResultCode);
    if not ShellExec('runas', Helper, 'delete NewzDeckService', ExpandConstant('{sys}'), SW_HIDE, ewWaitUntilTerminated, ResultCode) or (ResultCode <> 0) then
    begin
      Result := False;
      MsgBox('Windows could not remove the service. Uninstall was cancelled.', mbError, MB_OK);
      Exit;
    end;
  end;

  { The tray autostart command points into the application directory and must not
    survive uninstall. Persistent user data remains untouched. }
  RegDeleteValue(HKCU, TrayRunKey, TrayRunValue);
end;
