; SPLATS installer (Inno Setup 7). Built by .github/workflows/build.yml from dist\SPLATS:
;   ISCC /DAppVersion=1.3.14 /DLangDir="<Inno Setup>\Languages" installer\splats.iss
; Installs for the current user only, in %LOCALAPPDATA%\Programs\SPLATS (no administrator rights, and the app can
; update itself there). Data stays in %LOCALAPPDATA%\SPLATS, also after uninstalling.
; The language follows Windows' display language among SPLATS' eleven; any other language gets English.
; Images: installer\art (scripts/installer_art.py renders them from installer\art\art.html).

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#ifndef LangDir
  #define LangDir CompilerPath + "Languages"
#endif

[Setup]
; Never change AppId: Windows and the launcher know an installed SPLATS by it (launcher.c UNINSTALL_KEY).
AppId={{B6F1F3A2-5C4D-4E8B-9A71-53504C415453}
AppName=SPLATS
AppVersion={#AppVersion}
AppVerName=SPLATS {#AppVersion}
AppPublisher=SPLATS
VersionInfoVersion={#AppVersion}
VersionInfoProductName=SPLATS
VersionInfoDescription=SPLATS - tracker Splatoon 3
DefaultDirName={userpf}\SPLATS
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
DisableWelcomePage=no
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
ShowLanguageDialog=no
LanguageDetectionMethod=uilanguage
CloseApplications=yes
RestartApplications=no
OutputDir=..\dist
OutputBaseFilename=SPLATS-{#AppVersion}-Setup
SetupIconFile=..\launcher\splats.ico
UninstallDisplayIcon={app}\SPLATS.exe
UninstallDisplayName=SPLATS
Compression=lzma2/max
SolidCompression=yes
; SPLATS' look: dark, its purple background with the four mode colours, its drop and wordmark.
WizardStyle=modern dark includetitlebar hidebevels
; Any colour but window lets the background image show through every panel.
WizardBackColor=#120e18
WizardBackImageFile=art\back-100.png,art\back-150.png,art\back-200.png
WizardImageFile=art\side-100.png,art\side-150.png,art\side-200.png
WizardSmallImageFile=art\small-100.png,art\small-150.png,art\small-200.png

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
#if FileExists(AddBackslash(LangDir) + "French.isl")
Name: "french"; MessagesFile: "compiler:Languages\French.isl"
#else
  #pragma message "SPLATS installer: French.isl not found, french falls back to English"
#endif
#if FileExists(AddBackslash(LangDir) + "German.isl")
Name: "german"; MessagesFile: "compiler:Languages\German.isl"
#else
  #pragma message "SPLATS installer: German.isl not found, german falls back to English"
#endif
#if FileExists(AddBackslash(LangDir) + "Spanish.isl")
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"
#else
  #pragma message "SPLATS installer: Spanish.isl not found, spanish falls back to English"
#endif
#if FileExists(AddBackslash(LangDir) + "Italian.isl")
Name: "italian"; MessagesFile: "compiler:Languages\Italian.isl"
#else
  #pragma message "SPLATS installer: Italian.isl not found, italian falls back to English"
#endif
#if FileExists(AddBackslash(LangDir) + "Dutch.isl")
Name: "dutch"; MessagesFile: "compiler:Languages\Dutch.isl"
#else
  #pragma message "SPLATS installer: Dutch.isl not found, dutch falls back to English"
#endif
#if FileExists(AddBackslash(LangDir) + "Russian.isl")
Name: "russian"; MessagesFile: "compiler:Languages\Russian.isl"
#else
  #pragma message "SPLATS installer: Russian.isl not found, russian falls back to English"
#endif
#if FileExists(AddBackslash(LangDir) + "Japanese.isl")
Name: "japanese"; MessagesFile: "compiler:Languages\Japanese.isl"
#else
  #pragma message "SPLATS installer: Japanese.isl not found, japanese falls back to English"
#endif
#if FileExists(AddBackslash(LangDir) + "Korean.isl")
Name: "korean"; MessagesFile: "compiler:Languages\Korean.isl"
#else
  #pragma message "SPLATS installer: Korean.isl not found, korean falls back to English"
#endif
#if FileExists(AddBackslash(LangDir) + "ChineseSimplified.isl")
Name: "chinesesimplified"; MessagesFile: "compiler:Languages\ChineseSimplified.isl"
#else
  #pragma message "SPLATS installer: ChineseSimplified.isl not found, chinesesimplified falls back to English"
#endif
#if FileExists(AddBackslash(LangDir) + "ChineseTraditional.isl")
Name: "chinesetraditional"; MessagesFile: "compiler:Languages\ChineseTraditional.isl"
#else
  #pragma message "SPLATS installer: ChineseTraditional.isl not found, chinesetraditional falls back to English"
#endif

[Messages]
english.WelcomeLabel1=Welcome to the SPLATS setup
english.WelcomeLabel2=SPLATS tracks your Splatoon 3 matches: your X Power, Anarchy points, maps, weapons and sessions, on your PC.%n%nIt takes a few seconds, with no administrator rights.
english.WizardSelectTasks=Your preferences
english.SelectTasksDesc=You can change everything later in the SPLATS settings.
english.SelectTasksLabel2=Choose how SPLATS opens and starts, then start the installation.
english.WizardInstalling=Installing
english.InstallingLabel=SPLATS is getting ready, this only takes a few seconds.
english.FinishedHeadingLabel=SPLATS is installed
english.FinishedLabel=On first launch, connect your Nintendo account: SPLATS fetches your latest matches and everything fills in.%n%nYou'll find it in the Start menu, and next to the clock while it runs.
english.FinishedLabelNoIcons=On first launch, connect your Nintendo account: SPLATS fetches your latest matches and everything fills in.%n%nYou'll find it in the Start menu, and next to the clock while it runs.
#if FileExists(AddBackslash(LangDir) + "French.isl")
french.WelcomeLabel1=Bienvenue dans l'installation de SPLATS
french.WelcomeLabel2=SPLATS suit tes matchs Splatoon 3 : ta cote X, tes points Anarchie, tes maps, tes armes et tes sessions, sur ton PC.%n%nQuelques secondes suffisent, sans droits administrateur.
french.WizardSelectTasks=Tes préférences
french.SelectTasksDesc=Tu pourras tout changer ensuite dans les réglages de SPLATS.
french.SelectTasksLabel2=Choisis comment SPLATS s'ouvre et démarre, puis lance l'installation.
french.WizardInstalling=Installation en cours
french.InstallingLabel=SPLATS se met en place, ça ne prend que quelques secondes.
french.FinishedHeadingLabel=SPLATS est installé
french.FinishedLabel=Au premier lancement, connecte ton compte Nintendo : SPLATS récupère tes derniers matchs et tout se remplit.%n%nTu le retrouves dans le menu Démarrer, et près de l'horloge quand il tourne.
french.FinishedLabelNoIcons=Au premier lancement, connecte ton compte Nintendo : SPLATS récupère tes derniers matchs et tout se remplit.%n%nTu le retrouves dans le menu Démarrer, et près de l'horloge quand il tourne.
#endif
#if FileExists(AddBackslash(LangDir) + "German.isl")
german.WelcomeLabel1=Willkommen bei der Installation von SPLATS
german.WelcomeLabel2=SPLATS verfolgt deine Splatoon 3-Matches: deine X-Macht, Anarchie-Punkte, Arenen, Waffen und Sessions, auf deinem PC.%n%nEs dauert nur Sekunden, ohne Administratorrechte.
german.WizardSelectTasks=Deine Einstellungen
german.SelectTasksDesc=Du kannst später alles in den Einstellungen von SPLATS ändern.
german.SelectTasksLabel2=Wähle, wie SPLATS sich öffnet und startet, und starte dann die Installation.
german.WizardInstalling=Installation läuft
german.InstallingLabel=SPLATS wird eingerichtet, das dauert nur ein paar Sekunden.
german.FinishedHeadingLabel=SPLATS ist installiert
german.FinishedLabel=Verbinde beim ersten Start dein Nintendo-Konto: SPLATS lädt deine letzten Matches und alles füllt sich.%n%nDu findest es im Startmenü und neben der Uhr, solange es läuft.
german.FinishedLabelNoIcons=Verbinde beim ersten Start dein Nintendo-Konto: SPLATS lädt deine letzten Matches und alles füllt sich.%n%nDu findest es im Startmenü und neben der Uhr, solange es läuft.
#endif
#if FileExists(AddBackslash(LangDir) + "Spanish.isl")
spanish.WelcomeLabel1=Bienvenido a la instalación de SPLATS
spanish.WelcomeLabel2=SPLATS sigue tus combates de Splatoon 3: tu poder X, tus puntos de Caótico, tus escenarios, tus armas y tus sesiones, en tu PC.%n%nTarda unos segundos, sin permisos de administrador.
spanish.WizardSelectTasks=Tus preferencias
spanish.SelectTasksDesc=Podrás cambiarlo todo después en los ajustes de SPLATS.
spanish.SelectTasksLabel2=Elige cómo se abre y se inicia SPLATS, y después inicia la instalación.
spanish.WizardInstalling=Instalando
spanish.InstallingLabel=SPLATS se está preparando, solo tarda unos segundos.
spanish.FinishedHeadingLabel=SPLATS está instalado
spanish.FinishedLabel=La primera vez, conecta tu cuenta Nintendo: SPLATS recupera tus últimos combates y todo se rellena.%n%nLo encontrarás en el menú Inicio, y junto al reloj mientras funciona.
spanish.FinishedLabelNoIcons=La primera vez, conecta tu cuenta Nintendo: SPLATS recupera tus últimos combates y todo se rellena.%n%nLo encontrarás en el menú Inicio, y junto al reloj mientras funciona.
#endif
#if FileExists(AddBackslash(LangDir) + "Italian.isl")
italian.WelcomeLabel1=Benvenuto nell'installazione di SPLATS
italian.WelcomeLabel2=SPLATS segue le tue partite di Splatoon 3: il tuo potere X, i punti Anarchica, le mappe, le armi e le sessioni, sul tuo PC.%n%nBastano pochi secondi, senza diritti di amministratore.
italian.WizardSelectTasks=Le tue preferenze
italian.SelectTasksDesc=Potrai cambiare tutto dopo nelle impostazioni di SPLATS.
italian.SelectTasksLabel2=Scegli come SPLATS si apre e si avvia, poi avvia l'installazione.
italian.WizardInstalling=Installazione in corso
italian.InstallingLabel=SPLATS si sta preparando, ci vogliono solo pochi secondi.
italian.FinishedHeadingLabel=SPLATS è installato
italian.FinishedLabel=Al primo avvio collega il tuo account Nintendo: SPLATS recupera le tue ultime partite e tutto si riempie.%n%nLo trovi nel menu Start e accanto all'orologio quando è attivo.
italian.FinishedLabelNoIcons=Al primo avvio collega il tuo account Nintendo: SPLATS recupera le tue ultime partite e tutto si riempie.%n%nLo trovi nel menu Start e accanto all'orologio quando è attivo.
#endif
#if FileExists(AddBackslash(LangDir) + "Dutch.isl")
dutch.WelcomeLabel1=Welkom bij de installatie van SPLATS
dutch.WelcomeLabel2=SPLATS volgt je Splatoon 3-matches: je X-kracht, Chaos-punten, arena's, wapens en sessies, op je pc.%n%nHet duurt maar een paar seconden, zonder beheerdersrechten.
dutch.WizardSelectTasks=Jouw voorkeuren
dutch.SelectTasksDesc=Je kunt later alles wijzigen in de instellingen van SPLATS.
dutch.SelectTasksLabel2=Kies hoe SPLATS opent en start, en start dan de installatie.
dutch.WizardInstalling=Bezig met installeren
dutch.InstallingLabel=SPLATS wordt klaargezet, dit duurt maar een paar seconden.
dutch.FinishedHeadingLabel=SPLATS is geïnstalleerd
dutch.FinishedLabel=Koppel bij de eerste start je Nintendo-account: SPLATS haalt je laatste matches op en alles vult zich.%n%nJe vindt het in het startmenu, en naast de klok zolang het draait.
dutch.FinishedLabelNoIcons=Koppel bij de eerste start je Nintendo-account: SPLATS haalt je laatste matches op en alles vult zich.%n%nJe vindt het in het startmenu, en naast de klok zolang het draait.
#endif
#if FileExists(AddBackslash(LangDir) + "Russian.isl")
russian.WelcomeLabel1=Добро пожаловать в установку SPLATS
russian.WelcomeLabel2=SPLATS следит за твоими матчами в Splatoon 3: X-сила, очки стихийных боёв, карты, оружие и сессии — на твоём ПК.%n%nЭто займёт несколько секунд, без прав администратора.
russian.WizardSelectTasks=Твои настройки
russian.SelectTasksDesc=Всё можно изменить позже в настройках SPLATS.
russian.SelectTasksLabel2=Выбери, как SPLATS открывается и запускается, затем начни установку.
russian.WizardInstalling=Установка
russian.InstallingLabel=SPLATS готовится, это займёт всего несколько секунд.
russian.FinishedHeadingLabel=SPLATS установлен
russian.FinishedLabel=При первом запуске подключи учётную запись Nintendo: SPLATS загрузит твои последние матчи, и всё заполнится.%n%nОн есть в меню «Пуск» и рядом с часами, пока работает.
russian.FinishedLabelNoIcons=При первом запуске подключи учётную запись Nintendo: SPLATS загрузит твои последние матчи, и всё заполнится.%n%nОн есть в меню «Пуск» и рядом с часами, пока работает.
#endif
#if FileExists(AddBackslash(LangDir) + "Japanese.isl")
japanese.WelcomeLabel1=SPLATSのセットアップへようこそ
japanese.WelcomeLabel2=SPLATSはスプラトゥーン3の試合を記録します。Xパワー、バンカラのポイント、ステージ、ブキ、セッションをPCで。%n%n数秒で完了し、管理者権限は不要です。
japanese.WizardSelectTasks=設定
japanese.SelectTasksDesc=あとからSPLATSの設定ですべて変更できます。
japanese.SelectTasksLabel2=SPLATSの開き方と起動方法を選んで、インストールを開始してください。
japanese.WizardInstalling=インストール中
japanese.InstallingLabel=SPLATSを準備しています。数秒で終わります。
japanese.FinishedHeadingLabel=SPLATSのインストールが完了しました
japanese.FinishedLabel=初回起動時にニンテンドーアカウントを連携すると、SPLATSが最近の試合を取得して表示します。%n%nスタートメニューから起動でき、動作中は時計の横に表示されます。
japanese.FinishedLabelNoIcons=初回起動時にニンテンドーアカウントを連携すると、SPLATSが最近の試合を取得して表示します。%n%nスタートメニューから起動でき、動作中は時計の横に表示されます。
#endif
#if FileExists(AddBackslash(LangDir) + "Korean.isl")
korean.WelcomeLabel1=SPLATS 설치를 시작합니다
korean.WelcomeLabel2=SPLATS는 스플래툰 3 경기를 기록합니다: X파워, 카오폴리스 포인트, 스테이지, 무기, 세션을 PC에서.%n%n몇 초면 끝나며 관리자 권한이 필요 없습니다.
korean.WizardSelectTasks=환경 설정
korean.SelectTasksDesc=나중에 SPLATS 설정에서 모두 바꿀 수 있습니다.
korean.SelectTasksLabel2=SPLATS를 여는 방식과 시작 방식을 고른 뒤 설치를 시작하세요.
korean.WizardInstalling=설치 중
korean.InstallingLabel=SPLATS를 준비하고 있습니다. 몇 초면 됩니다.
korean.FinishedHeadingLabel=SPLATS 설치 완료
korean.FinishedLabel=처음 실행할 때 닌텐도 어카운트를 연결하면 SPLATS가 최근 경기를 가져와 모든 화면이 채워집니다.%n%n시작 메뉴에서 찾을 수 있고, 실행 중에는 시계 옆에 표시됩니다.
korean.FinishedLabelNoIcons=처음 실행할 때 닌텐도 어카운트를 연결하면 SPLATS가 최근 경기를 가져와 모든 화면이 채워집니다.%n%n시작 메뉴에서 찾을 수 있고, 실행 중에는 시계 옆에 표시됩니다.
#endif
#if FileExists(AddBackslash(LangDir) + "ChineseSimplified.isl")
chinesesimplified.WelcomeLabel1=欢迎安装 SPLATS
chinesesimplified.WelcomeLabel2=SPLATS 记录你的《斯普拉遁3》对战：X战力、蛮颓分数、场地、武器和场次，就在你的电脑上。%n%n只需几秒，无需管理员权限。
chinesesimplified.WizardSelectTasks=你的偏好
chinesesimplified.SelectTasksDesc=之后可以在 SPLATS 的设置中随时更改。
chinesesimplified.SelectTasksLabel2=选择 SPLATS 的打开和启动方式，然后开始安装。
chinesesimplified.WizardInstalling=正在安装
chinesesimplified.InstallingLabel=SPLATS 正在准备，只需几秒。
chinesesimplified.FinishedHeadingLabel=SPLATS 已安装
chinesesimplified.FinishedLabel=首次启动时连接你的任天堂账号：SPLATS 会获取你最近的对战，所有内容随之填充。%n%n可在“开始”菜单中找到它，运行时显示在时钟旁边。
chinesesimplified.FinishedLabelNoIcons=首次启动时连接你的任天堂账号：SPLATS 会获取你最近的对战，所有内容随之填充。%n%n可在“开始”菜单中找到它，运行时显示在时钟旁边。
#endif
#if FileExists(AddBackslash(LangDir) + "ChineseTraditional.isl")
chinesetraditional.WelcomeLabel1=歡迎安裝 SPLATS
chinesetraditional.WelcomeLabel2=SPLATS 記錄你的《斯普拉遁3》對戰：X戰力、蠻頹分數、場地、武器和場次，就在你的電腦上。%n%n只需幾秒，無需系統管理員權限。
chinesetraditional.WizardSelectTasks=你的偏好
chinesetraditional.SelectTasksDesc=之後可以在 SPLATS 的設定中隨時變更。
chinesetraditional.SelectTasksLabel2=選擇 SPLATS 的開啟和啟動方式，然後開始安裝。
chinesetraditional.WizardInstalling=正在安裝
chinesetraditional.InstallingLabel=SPLATS 正在準備，只需幾秒。
chinesetraditional.FinishedHeadingLabel=SPLATS 已安裝
chinesetraditional.FinishedLabel=首次啟動時連結你的任天堂帳號：SPLATS 會取得你最近的對戰，所有內容隨之填滿。%n%n可在「開始」功能表中找到它，執行時顯示在時鐘旁邊。
chinesetraditional.FinishedLabelNoIcons=首次啟動時連結你的任天堂帳號：SPLATS 會取得你最近的對戰，所有內容隨之填滿。%n%n可在「開始」功能表中找到它，執行時顯示在時鐘旁邊。
#endif

[CustomMessages]
english.TaskWindow=Open SPLATS in its own window (no tabs or address bar)
english.TaskAutostart=Start SPLATS with Windows
english.TaskDesktop=Create a desktop shortcut
english.RunNow=Launch SPLATS now
#if FileExists(AddBackslash(LangDir) + "French.isl")
french.TaskWindow=Ouvrir SPLATS dans sa propre fenêtre (sans onglets ni barre d'adresse)
french.TaskAutostart=Lancer SPLATS au démarrage de Windows
french.TaskDesktop=Créer un raccourci sur le bureau
french.RunNow=Lancer SPLATS maintenant
#endif
#if FileExists(AddBackslash(LangDir) + "German.isl")
german.TaskWindow=SPLATS in einem eigenen Fenster öffnen (ohne Tabs und Adressleiste)
german.TaskAutostart=SPLATS mit Windows starten
german.TaskDesktop=Desktop-Verknüpfung erstellen
german.RunNow=SPLATS jetzt starten
#endif
#if FileExists(AddBackslash(LangDir) + "Spanish.isl")
spanish.TaskWindow=Abrir SPLATS en su propia ventana (sin pestañas ni barra de direcciones)
spanish.TaskAutostart=Iniciar SPLATS con Windows
spanish.TaskDesktop=Crear un acceso directo en el escritorio
spanish.RunNow=Abrir SPLATS ahora
#endif
#if FileExists(AddBackslash(LangDir) + "Italian.isl")
italian.TaskWindow=Apri SPLATS nella sua finestra (senza schede né barra degli indirizzi)
italian.TaskAutostart=Avvia SPLATS con Windows
italian.TaskDesktop=Crea un collegamento sul desktop
italian.RunNow=Avvia SPLATS ora
#endif
#if FileExists(AddBackslash(LangDir) + "Dutch.isl")
dutch.TaskWindow=SPLATS in een eigen venster openen (zonder tabbladen of adresbalk)
dutch.TaskAutostart=SPLATS starten met Windows
dutch.TaskDesktop=Snelkoppeling op het bureaublad maken
dutch.RunNow=SPLATS nu starten
#endif
#if FileExists(AddBackslash(LangDir) + "Russian.isl")
russian.TaskWindow=Открывать SPLATS в отдельном окне (без вкладок и адресной строки)
russian.TaskAutostart=Запускать SPLATS вместе с Windows
russian.TaskDesktop=Создать ярлык на рабочем столе
russian.RunNow=Запустить SPLATS сейчас
#endif
#if FileExists(AddBackslash(LangDir) + "Japanese.isl")
japanese.TaskWindow=SPLATSを専用ウィンドウで開く（タブやアドレスバーなし）
japanese.TaskAutostart=Windowsの起動時にSPLATSを起動する
japanese.TaskDesktop=デスクトップにショートカットを作成する
japanese.RunNow=今すぐSPLATSを起動する
#endif
#if FileExists(AddBackslash(LangDir) + "Korean.isl")
korean.TaskWindow=SPLATS를 전용 창에서 열기 (탭과 주소창 없이)
korean.TaskAutostart=Windows 시작 시 SPLATS 실행
korean.TaskDesktop=바탕 화면 바로 가기 만들기
korean.RunNow=지금 SPLATS 실행
#endif
#if FileExists(AddBackslash(LangDir) + "ChineseSimplified.isl")
chinesesimplified.TaskWindow=在独立窗口中打开 SPLATS（没有标签页和地址栏）
chinesesimplified.TaskAutostart=随 Windows 启动 SPLATS
chinesesimplified.TaskDesktop=创建桌面快捷方式
chinesesimplified.RunNow=立即启动 SPLATS
#endif
#if FileExists(AddBackslash(LangDir) + "ChineseTraditional.isl")
chinesetraditional.TaskWindow=在獨立視窗中開啟 SPLATS（沒有分頁和網址列）
chinesetraditional.TaskAutostart=隨 Windows 啟動 SPLATS
chinesetraditional.TaskDesktop=建立桌面捷徑
chinesetraditional.RunNow=立即啟動 SPLATS
#endif

[Tasks]
Name: "window"; Description: "{cm:TaskWindow}"
Name: "autostart"; Description: "{cm:TaskAutostart}"
Name: "desktopicon"; Description: "{cm:TaskDesktop}"

[Files]
Source: "..\dist\SPLATS\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\SPLATS"; Filename: "{app}\SPLATS.exe"
Name: "{userdesktop}\SPLATS"; Filename: "{app}\SPLATS.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\SPLATS.exe"; Description: "{cm:RunNow}"; Flags: postinstall nowait skipifsilent

[UninstallDelete]
; Updates SPLATS installed by itself added files the uninstaller does not know: the whole folder goes.
Type: filesandordirs; Name: "{app}"
; 1.9.1: the matches stay, but nothing that can listen (downloaded on demand in the settings).
Type: filesandordirs; Name: "{localappdata}\SPLATS\micro"

[Code]
const
  WM_ENDSESSION = $0016;

{ Quits a running SPLATS (the zip's or this one) the way Windows does at sign-out: its tray window stops the engine
  and exits. Then its files can be replaced or removed. }
procedure QuitSplats();
var
  Wnd: HWND;
  I: Integer;
begin
  Wnd := FindWindowByClassName('SPLATSTray');
  if Wnd = 0 then Exit;
  SendMessage(Wnd, WM_ENDSESSION, 1, 0);
  for I := 1 to 40 do
  begin
    if FindWindowByClassName('SPLATSTray') = 0 then
    begin
      Sleep(500); { the engine's process ends right after }
      Exit;
    end;
    Sleep(250);
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  QuitSplats();
  Result := '';
end;

function InitializeUninstall(): Boolean;
begin
  QuitSplats();
  Result := True;
end;

{ The choices go where SPLATS.exe and the settings page read them: %LOCALAPPDATA%\SPLATS\run. }
procedure WriteChoice(const Name, Value: String);
var
  Dir: String;
begin
  Dir := ExpandConstant('{localappdata}\SPLATS\run');
  ForceDirectories(Dir);
  SaveStringToFile(Dir + '\' + Name, Value + #13#10, False);
end;

function ReadChoice(const Name: String): String;
var
  S: AnsiString;
begin
  Result := '';
  if LoadStringFromFile(ExpandConstant('{localappdata}\SPLATS\run\') + Name, S) then Result := Trim(String(S));
end;

var
  ChoicesShown: Boolean;

{ Already chosen in SPLATS (an earlier install, or its settings): the boxes start as they are now. The task list
  is filled when its page opens, so this runs there, once. }
procedure CurPageChanged(CurPageID: Integer);
begin
  if (CurPageID <> wpSelectTasks) or ChoicesShown then Exit;
  ChoicesShown := True;
  if ReadChoice('window') = 'browser' then WizardSelectTasks('!window');
  if ReadChoice('window') = 'app' then WizardSelectTasks('window');
  if ReadChoice('autostart') = '0' then WizardSelectTasks('!autostart');
  if ReadChoice('autostart') = '1' then WizardSelectTasks('autostart');
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
  begin
    if WizardIsTaskSelected('window') then WriteChoice('window', 'app') else WriteChoice('window', 'browser');
    if WizardIsTaskSelected('autostart') then WriteChoice('autostart', '1') else WriteChoice('autostart', '0');
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usPostUninstall then
    RegDeleteValue(HKEY_CURRENT_USER, 'Software\Microsoft\Windows\CurrentVersion\Run', 'SPLATS');
end;
