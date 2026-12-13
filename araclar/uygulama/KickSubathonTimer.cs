// Kick Subathon Timer — Windows uygulaması
// - Sunucuyu (node server.js) arka planda, siyah pencere olmadan çalıştırır.
// - Kontrol panelini tarayıcı sekmesi yerine kendi penceresinde açar (Chrome/Edge uygulama penceresi: adres çubuğu, sekme yok).
// - Saatin yanında simge gösterir: kalan süre, paneli aç, OBS adresi, kapat.
// - Panel penceresi kapansa da sayaç çalışmaya devam eder; tamamen kapatmak için simge → Kapat.
// Derleme: araclar\paketle.ps1 (Windows'un kendi C# derleyicisi csc.exe ile; C# 5 sözdizimi)
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Kick Subathon Timer")]
[assembly: AssemblyProduct("Kick Subathon Timer")]
[assembly: AssemblyDescription("Kick subathon sayacı")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

static class Program
{
    public const string Ad = "Kick Subathon Timer";

    [STAThread]
    static void Main(string[] args)
    {
        // --kaldir: Windows "Uygulamalar" listesinden kaldırma (--evet: soru sormadan, test için)
        if (Array.IndexOf(args, "--kaldir") >= 0)
        {
            Application.EnableVisualStyles();
            Kaldirici.Calistir(Array.IndexOf(args, "--evet") < 0);
            return;
        }
        // --sessiz: test için; panel penceresi ve bildirim açılmaz
        bool sessiz = Array.IndexOf(args, "--sessiz") >= 0;
        bool ilk;
        var kilit = new Mutex(true, "KickSubathonTimer_TekKopya", out ilk);
        if (!ilk)
        {
            // Zaten açık: sadece paneli öne getir ya da aç
            if (!sessiz) Pencere.PaneliGoster(Yollar.Port());
            return;
        }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        if (!File.Exists(Path.Combine(Yollar.Uygulama, "server.js")))
        {
            Kutu.Goster("Uygulama dosyaları bulunamadı.\n\nZip'in içinden çalıştırıyor olabilirsin. Önce zip'e sağ tıklayıp \"Tümünü ayıkla\" de, sonra çıkan klasördeki KickSubathonTimer uygulamasını aç.",
                MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return;
        }
        Application.Run(new TepsiUygulamasi(sessiz));
        GC.KeepAlive(kilit);
    }
}

static class Yollar
{
    public static string Kok { get { return AppDomain.CurrentDomain.BaseDirectory; } }
    // Paket düzeni: KickSubathonTimer.exe + uygulama\ ; geliştirme düzeni: exe proje klasöründe
    public static string Uygulama
    {
        get
        {
            var alt = Path.Combine(Kok, "uygulama");
            return File.Exists(Path.Combine(alt, "server.js")) ? alt : Kok;
        }
    }
    public static string Veri { get { return Path.Combine(Uygulama, "veri"); } }
    public static string Gunluk { get { return Path.Combine(Veri, "sunucu.log"); } }
    public static string Node
    {
        get
        {
            var n = Path.Combine(Uygulama, "node", "node.exe");
            return File.Exists(n) ? n : "node";
        }
    }
    public static int Port()
    {
        try
        {
            var m = Regex.Match(File.ReadAllText(Path.Combine(Veri, "ayarlar.json")), "\"port\"\\s*:\\s*(\\d+)");
            if (m.Success) return int.Parse(m.Groups[1].Value);
        }
        catch { }
        return 3737;
    }
}

// Mesaj kutusu her zaman öne gelsin diye görünmez, en üstte duran bir sahip pencereyle açılır
static class Kutu
{
    public static DialogResult Goster(string metin, MessageBoxButtons dugmeler, MessageBoxIcon simge)
    {
        return Goster(metin, dugmeler, simge, MessageBoxDefaultButton.Button1);
    }
    public static DialogResult Goster(string metin, MessageBoxButtons dugmeler, MessageBoxIcon simge, MessageBoxDefaultButton varsayilan)
    {
        using (var sahip = new Form { TopMost = true, ShowInTaskbar = false, FormBorderStyle = FormBorderStyle.None,
                                      StartPosition = FormStartPosition.Manual, Location = new Point(-3000, -3000), Size = new Size(1, 1) })
        {
            sahip.Show();
            sahip.Activate();
            return MessageBox.Show(sahip, metin, Program.Ad, dugmeler, simge, varsayilan);
        }
    }
}

// Paneli kendi penceresinde açar: Chrome ya da Edge "uygulama penceresi" (--app). İkisi de yoksa varsayılan tarayıcı.
static class Pencere
{
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int komut);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint mesaj, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(PencereSayici geri, IntPtr l);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder sb, int boyut);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder sb, int boyut);
    delegate bool PencereSayici(IntPtr h, IntPtr l);

    // Panelin uygulama pencereleri: Chrome/Edge penceresi, başlığı tam olarak sayfa başlığı ("Kick Subathon Timer").
    // Normal bir sekmede başlık "… - Google Chrome" olduğu için karışmaz. Gizlenmiş pencereler de bulunur.
    public static List<IntPtr> PanelPencereleri()
    {
        var liste = new List<IntPtr>();
        var sb = new StringBuilder(256);
        EnumWindows((h, l) =>
        {
            sb.Length = 0; GetClassName(h, sb, sb.Capacity);
            if (sb.ToString() != "Chrome_WidgetWin_1") return true;
            sb.Length = 0; GetWindowText(h, sb, sb.Capacity);
            if (sb.ToString() == Program.Ad) liste.Add(h);
            return true;
        }, IntPtr.Zero);
        return liste;
    }

    // Küçültülmüş panel penceresini görev çubuğundan kaldırıp saatin yanına gizler. Kaç pencere gizlendiğini döner.
    public static int KucultuleniGizle(List<IntPtr> pencereler)
    {
        int n = 0;
        foreach (var h in pencereler)
            if (IsWindowVisible(h) && IsIconic(h)) { ShowWindow(h, 0); n++; } // SW_HIDE
        return n;
    }

    // Uygulama kapanırken panel pencerelerini de kapat (gizli pencere ortada kalmasın)
    public static void PanelleriKapat()
    {
        foreach (var h in PanelPencereleri()) PostMessage(h, 0x0010, IntPtr.Zero, IntPtr.Zero); // WM_CLOSE
    }

    public static void PaneliGoster(int port)
    {
        // Panel zaten açıksa (gizli ya da küçültülmüş olsa da) geri getir
        var pencereler = PanelPencereleri();
        if (pencereler.Count > 0)
        {
            var h = pencereler[0];
            ShowWindow(h, 5);                  // SW_SHOW: gizliyse görünür yap
            if (IsIconic(h)) ShowWindow(h, 9); // SW_RESTORE
            SetForegroundWindow(h);
            return;
        }
        string adres = "http://localhost:" + port + "/";
        string tarayici = Bul("chrome.exe") ?? Bul("msedge.exe");
        if (tarayici != null)
        {
            try
            {
                // Panel kendi ayrı tarayıcı profilinde açılır. Eskiden kullanıcının kendi Chrome'u içinde açılıyordu: Chrome kapalıyken
                // panel açılınca bütün Chrome bu uygulamanın alt süreci oluyor, uygulama (ör. Görev Yöneticisi'nden) kapatılınca
                // kullanıcının bütün Chrome pencereleri de kapanıyordu. Ayrı profilde panel bağımsız bir Chrome'dur; kapanınca sadece o gider.
                string profil = Path.Combine(Yollar.Kok, "panel-tarayici");
                Process.Start(new ProcessStartInfo(tarayici, "--app=" + adres + " --user-data-dir=\"" + profil + "\" --window-size=1280,880 --no-first-run --no-default-browser-check") { UseShellExecute = false });
                return;
            }
            catch { }
        }
        try { Process.Start(adres); } catch { }
    }

    static string Ortam(string ad) { return Environment.GetEnvironmentVariable(ad) ?? ""; }

    static string Bul(string exe)
    {
        foreach (var kok in new[] { Registry.CurrentUser, Registry.LocalMachine })
        {
            try
            {
                using (var k = kok.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\" + exe))
                {
                    if (k != null)
                    {
                        var yol = (k.GetValue("") as string ?? "").Trim('"');
                        if (yol.Length > 0 && File.Exists(yol)) return yol;
                    }
                }
            }
            catch { }
        }
        string[] adaylar = exe == "chrome.exe"
            ? new[] { Ortam("ProgramFiles") + @"\Google\Chrome\Application\chrome.exe", Ortam("ProgramFiles(x86)") + @"\Google\Chrome\Application\chrome.exe", Ortam("LOCALAPPDATA") + @"\Google\Chrome\Application\chrome.exe" }
            : new[] { Ortam("ProgramFiles(x86)") + @"\Microsoft\Edge\Application\msedge.exe", Ortam("ProgramFiles") + @"\Microsoft\Edge\Application\msedge.exe" };
        foreach (var a in adaylar) if (File.Exists(a)) return a;
        return null;
    }
}

static class Simge
{
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern uint ExtractIconEx(string dosya, int sira, IntPtr[] buyuk, IntPtr[] kucuk, uint adet);

    // Saat yanı için exe'nin içindeki küçük (16 px) simge
    public static Icon Kucuk()
    {
        try
        {
            var k = new IntPtr[1];
            if (ExtractIconEx(Application.ExecutablePath, 0, null, k, 1) > 0 && k[0] != IntPtr.Zero) return Icon.FromHandle(k[0]);
        }
        catch { }
        try { return Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
        return SystemIcons.Application;
    }
}

// Kurulum programıyla yüklenen kopyayı kaldırır. Sadece kurulum.txt olan klasörde çalışır:
// böylece zip'ten çıkarılmış ya da proje klasöründeki bir kopya yanlışlıkla silinmez.
static class Kaldirici
{
    public const string KayitAdi = "KickSubathonTimer";

    public static void Calistir(bool sor)
    {
        string kok = Yollar.Kok.TrimEnd('\\');
        string kayitDosyasi = Path.Combine(kok, "kurulum.txt");
        if (!File.Exists(kayitDosyasi))
        {
            if (sor) Kutu.Goster("Bu kopya kurulum programıyla yüklenmemiş. Kaldırmak için klasörünü elle silebilirsin.", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return;
        }
        if (sor && Kutu.Goster("Kick Subathon Timer bu bilgisayardan kaldırılsın mı?\n\nAyarlar ve sayaç durumu da silinir.",
                MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;

        Pencere.PanelleriKapat();
        // Bu klasörden çalışan kopyaları kapat (kendisi hariç)
        int ben = Process.GetCurrentProcess().Id;
        foreach (var ad in new[] { "KickSubathonTimer", "node" })
            foreach (var p in Process.GetProcessesByName(ad))
            {
                try { if (p.Id != ben && p.MainModule.FileName.StartsWith(kok + "\\", StringComparison.OrdinalIgnoreCase)) { p.Kill(); p.WaitForExit(5000); } } catch { }
            }
        // Kurulumun eklediği kısayollar ve Windows kaydı
        foreach (var satir in File.ReadAllLines(kayitDosyasi))
        {
            try
            {
                if (satir.StartsWith("kisayol="))
                {
                    var yol = satir.Substring(8);
                    if (yol.EndsWith(".lnk", StringComparison.OrdinalIgnoreCase) && File.Exists(yol)) File.Delete(yol);
                }
                else if (satir == "kayit=" + KayitAdi)
                    Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\" + KayitAdi, false);
            }
            catch { }
        }
        // Klasörü bu program kapandıktan birkaç saniye sonra sil (çalışan exe kendini silemez)
        try
        {
            Process.Start(new ProcessStartInfo("cmd.exe", "/c ping 127.0.0.1 -n 4 > nul & rmdir /s /q \"" + kok + "\"")
                { CreateNoWindow = true, UseShellExecute = false, WorkingDirectory = Path.GetTempPath() });
        }
        catch { }
        if (sor) Kutu.Goster("Kick Subathon Timer kaldırıldı.", MessageBoxButtons.OK, MessageBoxIcon.Information);
    }
}

// Uygulama kapanınca (çökse bile) node da kapansın diye Windows "iş nesnesi"
static class IsNesnesi
{
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr a, string ad);
    [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr is_, int tur, IntPtr bilgi, uint boyut);
    [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr is_, IntPtr surec);

    [StructLayout(LayoutKind.Sequential)]
    struct Temel { public long a; public long b; public uint LimitFlags; public UIntPtr c; public UIntPtr d; public uint e; public UIntPtr f; public uint g; public uint h; }
    [StructLayout(LayoutKind.Sequential)]
    struct GG { public ulong a, b, c, d, e, f; }
    [StructLayout(LayoutKind.Sequential)]
    struct Genis { public Temel Temel; public GG Io; public UIntPtr a; public UIntPtr b; public UIntPtr c; public UIntPtr d; }

    static IntPtr tutamac = IntPtr.Zero;
    public static void Bagla(Process p)
    {
        try
        {
            if (tutamac == IntPtr.Zero)
            {
                tutamac = CreateJobObject(IntPtr.Zero, null);
                var bilgi = new Genis();
                bilgi.Temel.LimitFlags = 0x2000; // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
                int boyut = Marshal.SizeOf(typeof(Genis));
                IntPtr ptr = Marshal.AllocHGlobal(boyut);
                Marshal.StructureToPtr(bilgi, ptr, false);
                SetInformationJobObject(tutamac, 9, ptr, (uint)boyut);
                Marshal.FreeHGlobal(ptr);
            }
            AssignProcessToJobObject(tutamac, p.Handle);
        }
        catch { }
    }
}

// Pencereli form yok: sadece saat yanı simgesi + arka planda sunucu
class TepsiUygulamasi : ApplicationContext
{
    readonly bool sessiz;
    readonly int port = Yollar.Port();
    readonly Control ui = new Control(); // başka iş parçacıklarından arayüze dönmek için
    readonly NotifyIcon tepsi;
    readonly System.Windows.Forms.Timer zamanlayici, gizleyici;
    bool gizlemeBildirimi, kapatmaSorusuAcik;
    HashSet<IntPtr> bilinenPaneller = new HashSet<IntPtr>();
    readonly WebClient istemci;
    readonly object kilit = new object();
    readonly string[] sonSatirlar = new string[40];
    int sonIndeks;
    StreamWriter gunluk;
    Process sunucu;
    bool kapaniyor, hazir, ilkBildirim, paneliAcBekliyor;
    int cokme;
    DateTime cokmeBaslangic = DateTime.MinValue, sonPanel = DateTime.MinValue;

    public TepsiUygulamasi(bool sessiz)
    {
        this.sessiz = sessiz;
        paneliAcBekliyor = !sessiz; // ilk açılışta sunucu hazır olunca panel açılır
        var tut = ui.Handle;

        tepsi = new NotifyIcon { Icon = Simge.Kucuk(), Text = "Kick Subathon Timer başlatılıyor…", Visible = true };
        var menu = new ContextMenu();
        var panel = menu.MenuItems.Add("Kontrol panelini aç", delegate { PaneliAc(); });
        panel.DefaultItem = true;
        menu.MenuItems.Add("OBS adresini kopyala", delegate { Kopyala("http://localhost:" + port + "/overlay"); });
        menu.MenuItems.Add("-");
        menu.MenuItems.Add("Masaüstüne kısayol ekle", delegate { KisayolEkle(); });
        menu.MenuItems.Add("Günlük dosyasını aç", delegate { GunlukAc(); });
        menu.MenuItems.Add("Yeniden başlat", delegate { SunucuyuDurdur(); cokme = 0; SunucuyuBaslat(); });
        menu.MenuItems.Add("-");
        menu.MenuItems.Add("Kapat", delegate { KapatSor(); });
        tepsi.ContextMenu = menu;
        tepsi.MouseClick += (s, e) => { if (e.Button == MouseButtons.Left) PaneliAc(); };

        istemci = new WebClient { Encoding = Encoding.UTF8, Proxy = null };
        istemci.DownloadStringCompleted += OzetGeldi;
        zamanlayici = new System.Windows.Forms.Timer { Interval = 1000 };
        zamanlayici.Tick += delegate { OzetSor(); };
        zamanlayici.Start();

        // Panel penceresini izle:
        //  - küçültülünce (—) görev çubuğundan kaldırıp saatin yanına gizle
        //  - ✕ ile kapatılınca programın tamamen kapatılıp kapatılmayacağını sor
        gizleyici = new System.Windows.Forms.Timer { Interval = 300 };
        gizleyici.Tick += delegate { PaneliIzle(); };
        gizleyici.Start();

        // Mesaj döngüsü başladıktan sonra çalışsın (hata olursa düzgün kapanabilmek için)
        ui.BeginInvoke(new Action(SunucuyuBaslat));
    }

    void PaneliIzle()
    {
        if (kapaniyor || kapatmaSorusuAcik) return;
        var simdiki = Pencere.PanelPencereleri();
        if (Pencere.KucultuleniGizle(simdiki) > 0 && !gizlemeBildirimi)
        {
            gizlemeBildirimi = true;
            Balon("Panel saatin yanında", "Sayaç çalışmaya devam ediyor. Paneli geri açmak için bu simgeye tıkla.", ToolTipIcon.Info);
        }
        // Daha önce gördüğümüz bir panel penceresi artık yoksa ✕ ile kapatılmıştır
        bool kapandi = false;
        foreach (var h in bilinenPaneller) if (!simdiki.Contains(h)) kapandi = true;
        bilinenPaneller = new HashSet<IntPtr>(simdiki);
        if (!kapandi || simdiki.Count > 0) return;
        if (sessiz) { Satir("[uygulama] panel penceresi kapatıldı (sessiz mod: soru sorulmadı)"); return; }
        kapatmaSorusuAcik = true;
        try
        {
            var c = Kutu.Goster("Panel kapatıldı.\n\nKick Subathon Timer tamamen kapatılsın mı?\n\n" +
                "Evet: program kapanır; bağış, abone ve Kicks sayılmaz, OBS'teki sayaç güncellenmez.\n" +
                "Hayır: sayaç arka planda çalışmaya devam eder (saatin yanındaki simge).",
                MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2);
            if (c == DialogResult.Yes) Cik();
            else Balon("Sayaç çalışmaya devam ediyor", "Paneli geri açmak için saatin yanındaki simgeye tıkla.", ToolTipIcon.Info);
        }
        finally { kapatmaSorusuAcik = false; }
    }

    void Balon(string baslik, string metin, ToolTipIcon simge)
    {
        if (sessiz || kapaniyor) return;
        try { tepsi.ShowBalloonTip(5000, baslik, metin, simge); } catch { }
    }

    // ---------- Sunucu ----------
    void SunucuyuBaslat()
    {
        if (kapaniyor) return;
        hazir = false;
        try { Directory.CreateDirectory(Yollar.Veri); } catch { }
        lock (kilit)
        {
            try { if (gunluk != null) gunluk.Dispose(); } catch { }
            try { gunluk = new StreamWriter(Yollar.Gunluk, false, new UTF8Encoding(false)) { AutoFlush = true }; } catch { gunluk = null; }
            Array.Clear(sonSatirlar, 0, sonSatirlar.Length);
            sonIndeks = 0;
        }
        var psi = new ProcessStartInfo(Yollar.Node, "server.js")
        {
            WorkingDirectory = Yollar.Uygulama,
            UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8,
        };
        try
        {
            var p = new Process { StartInfo = psi, EnableRaisingEvents = true };
            p.OutputDataReceived += (s, e) => Satir(e.Data);
            p.ErrorDataReceived += (s, e) => Satir(e.Data);
            p.Exited += (s, e) => { try { ui.BeginInvoke(new Action(() => SunucuDurdu(p))); } catch { } };
            sunucu = p;
            p.Start();
            IsNesnesi.Bagla(p);
            p.BeginOutputReadLine();
            p.BeginErrorReadLine();
        }
        catch (Exception ex)
        {
            sunucu = null;
            Kutu.Goster("Sayaç başlatılamadı: " + ex.Message + "\n\nZip'i tamamen çıkardığından emin ol (uygulama\\node\\node.exe dosyası olmalı).",
                MessageBoxButtons.OK, MessageBoxIcon.Error);
            Cik();
        }
    }

    void Satir(string s)
    {
        if (s == null) return;
        lock (kilit)
        {
            if (gunluk != null) { try { gunluk.WriteLine(s); } catch { } }
            sonSatirlar[sonIndeks % sonSatirlar.Length] = s;
            sonIndeks++;
        }
    }

    string SonSatirlar(int adet)
    {
        lock (kilit)
        {
            var sb = new StringBuilder();
            for (int i = Math.Max(0, sonIndeks - Math.Min(adet, sonSatirlar.Length)); i < sonIndeks; i++) sb.AppendLine(sonSatirlar[i % sonSatirlar.Length]);
            return sb.ToString();
        }
    }

    void SunucuDurdu(Process p)
    {
        if (kapaniyor || p != sunucu) return;
        try { p.WaitForExit(); } catch { } // yönlendirilen çıktının sonuna kadar okunmasını bekle
        sunucu = null;
        hazir = false;
        var son = SonSatirlar(12);
        if (son.Contains("portu kullanımda"))
        {
            Kutu.Goster("Sayaç zaten açık görünüyor (örneğin Baslat.bat ile açılmış siyah bir pencere olabilir).\n\nO pencereyi kapatıp uygulamayı yeniden aç.",
                MessageBoxButtons.OK, MessageBoxIcon.Information);
            Cik();
            return;
        }
        if ((DateTime.Now - cokmeBaslangic).TotalMinutes > 3) { cokmeBaslangic = DateTime.Now; cokme = 0; }
        cokme++;
        if (cokme <= 3)
        {
            // Süre dosyada saklı olduğu için yeniden başlatmak güvenli: sayaç kaldığı yerden devam eder
            Balon("Sayaç yeniden başlatılıyor", "Sunucu beklenmedik şekilde kapandı, otomatik olarak yeniden açılıyor. Süre kaldığı yerden devam eder.", ToolTipIcon.Warning);
            var t = new System.Windows.Forms.Timer { Interval = 2000 };
            t.Tick += delegate { t.Stop(); t.Dispose(); if (!kapaniyor && sunucu == null) SunucuyuBaslat(); };
            t.Start();
            return;
        }
        tepsi.Text = "Kick Subathon Timer DURDU";
        var c = Kutu.Goster("Sayaç sunucusu art arda kapandı.\n\nSon satırlar:\n" + son + "\nGünlük dosyası açılsın mı? Sorunu bildirmek için bu dosyayı gönderebilirsin.\n\nTekrar denemek için saatin yanındaki simgeye sağ tıkla → Yeniden başlat.",
            MessageBoxButtons.YesNo, MessageBoxIcon.Error);
        if (c == DialogResult.Yes) GunlukAc();
    }

    void SunucuyuDurdur()
    {
        var s = sunucu;
        sunucu = null;
        if (s == null) return;
        try { if (!s.HasExited) { s.Kill(); s.WaitForExit(3000); } } catch { }
    }

    // ---------- Simge üstündeki özet ----------
    void OzetSor()
    {
        if (istemci.IsBusy || sunucu == null || kapaniyor) return;
        try { istemci.DownloadStringAsync(new Uri("http://127.0.0.1:" + port + "/api/ozet")); } catch { }
    }

    static string Esle(string metin, string desen)
    {
        var m = Regex.Match(metin, desen);
        return m.Success ? m.Groups[1].Value : "";
    }

    static string SureYaz(long ms)
    {
        long s = (ms + 999) / 1000; // panel gibi yukarı yuvarla
        return string.Format("{0:00}:{1:00}:{2:00}", s / 3600, s % 3600 / 60, s % 60);
    }

    void OzetGeldi(object s, DownloadStringCompletedEventArgs e)
    {
        if (e.Cancelled || e.Error != null || kapaniyor) return;
        var j = e.Result;
        if (!hazir)
        {
            hazir = true;
            if (paneliAcBekliyor) { paneliAcBekliyor = false; Pencere.PaneliGoster(port); sonPanel = DateTime.Now; }
            if (!ilkBildirim)
            {
                ilkBildirim = true;
                Balon("Kick Subathon Timer çalışıyor", "Paneli kapatsan da sayaç arka planda çalışmaya devam eder. Tamamen kapatmak için saatin yanındaki bu simgeye sağ tıkla → Kapat.", ToolTipIcon.Info);
            }
        }
        long kalan;
        long.TryParse(Esle(j, "\"kalan\"\\s*:\\s*(\\d+)"), out kalan);
        bool calisiyor = Esle(j, "\"calisiyor\"\\s*:\\s*(true|false)") == "true";
        bool bitti = Esle(j, "\"bitti\"\\s*:\\s*(true|false)") == "true";
        string kick = Esle(j, "\"kick\"\\s*:\\s*\"(\\w+)\"");
        string durum = bitti ? "süre doldu" : calisiyor ? "çalışıyor" : "duraklatıldı";
        string kickYazi = kick == "bagli" ? "Kick bağlı" : kick == "ayarsiz" ? "Kick kanalı girilmedi" : kick == "baglaniyor" ? "Kick bağlanıyor" : "Kick bağlantısı yok";
        var metin = "Subathon " + SureYaz(kalan) + " · " + durum + "\n" + kickYazi;
        tepsi.Text = metin.Length > 63 ? metin.Substring(0, 63) : metin; // Windows sınırı
    }

    // ---------- Menü işleri ----------
    void PaneliAc()
    {
        if (!hazir) { paneliAcBekliyor = true; Balon("Sayaç başlatılıyor…", "Hazır olunca panel açılacak.", ToolTipIcon.Info); return; }
        if ((DateTime.Now - sonPanel).TotalSeconds < 2) return; // çift tıklamada iki pencere açılmasın
        sonPanel = DateTime.Now;
        Pencere.PaneliGoster(port);
    }

    void Kopyala(string metin)
    {
        try
        {
            Clipboard.SetText(metin);
            Balon("OBS adresi kopyalandı", metin + "\nOBS → Kaynak ekle → Tarayıcı → URL'ye yapıştır.", ToolTipIcon.Info);
        }
        catch { }
    }

    void GunlukAc()
    {
        try { Process.Start("notepad.exe", "\"" + Yollar.Gunluk + "\""); } catch { }
    }

    void KisayolEkle()
    {
        try
        {
            string yol = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), Program.Ad + ".lnk");
            var tur = Type.GetTypeFromProgID("WScript.Shell");
            object kabuk = Activator.CreateInstance(tur);
            object lnk = tur.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, kabuk, new object[] { yol });
            var lt = lnk.GetType();
            lt.InvokeMember("TargetPath", BindingFlags.SetProperty, null, lnk, new object[] { Application.ExecutablePath });
            lt.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, lnk, new object[] { Yollar.Kok });
            lt.InvokeMember("IconLocation", BindingFlags.SetProperty, null, lnk, new object[] { Application.ExecutablePath + ",0" });
            lt.InvokeMember("Description", BindingFlags.SetProperty, null, lnk, new object[] { Program.Ad });
            lt.InvokeMember("Save", BindingFlags.InvokeMethod, null, lnk, null);
            // Kurulumla yüklendiyse kaldırırken bu kısayol da silinsin
            var kayitDosyasi = Path.Combine(Yollar.Kok, "kurulum.txt");
            if (File.Exists(kayitDosyasi)) File.AppendAllText(kayitDosyasi, "kisayol=" + yol + Environment.NewLine);
            Balon("Kısayol eklendi", "Masaüstündeki \"" + Program.Ad + "\" simgesiyle açabilirsin.", ToolTipIcon.Info);
        }
        catch (Exception ex)
        {
            Kutu.Goster("Kısayol eklenemedi: " + ex.Message, MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }

    void KapatSor()
    {
        var c = Kutu.Goster("Kapatırsan bağış, abone ve Kicks sayılmaz; OBS'teki sayaç da güncellenmez.\n\nKapatılsın mı?",
            MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2);
        if (c == DialogResult.Yes) Cik();
    }

    void Cik()
    {
        if (kapaniyor) return;
        kapaniyor = true;
        zamanlayici.Stop();
        gizleyici.Stop();
        Pencere.PanelleriKapat();
        SunucuyuDurdur();
        tepsi.Visible = false;
        tepsi.Dispose();
        lock (kilit) { try { if (gunluk != null) gunluk.Dispose(); } catch { } gunluk = null; }
        ExitThread();
    }
}
