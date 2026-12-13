// Kick Subathon Timer — tek dosyalık kurulum programı
// İçinde uygulamanın zip'i gömülüdür. %LOCALAPPDATA%\Programs\KickSubathonTimer klasörüne kurar (yönetici izni gerekmez),
// Başlat menüsü ve masaüstü kısayolu ekler, Windows "Uygulamalar" listesine kaldırma kaydı yazar.
// Güncellerken ayarlar ve sayaç durumu (uygulama\veri) korunur: zip'te veri klasörü yoktur, üzerine yazılmaz.
// Kaldırma: KickSubathonTimer.exe --kaldir (kurulum.txt'de yazan kısayolları ve kaydı siler, klasörü kaldırır).
// Derleme: araclar\paketle.ps1 (csc.exe, C# 5)
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Kick Subathon Timer Kurulum")]
[assembly: AssemblyProduct("Kick Subathon Timer")]
[assembly: AssemblyDescription("Kick Subathon Timer kurulum programı")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

static class Program
{
    public const string Ad = "Kick Subathon Timer";
    public const string Surum = "1.0";
    public const string KayitAdi = "KickSubathonTimer";

    [STAThread]
    static int Main(string[] args)
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        // Test için gizli seçenekler:
        //   --test-hedef <klasör>   o klasöre kurar; kısayollar klasörün içine gider, kayıt defterine yazılmaz
        //   --otomatik              pencere açmadan kurar (çıkış kodu 0 = başarılı)
        //   --ekran-goruntusu <png> pencereyi ekrana getirmeden resmini kaydeder
        string testHedef = null, resim = null; bool otomatik = false;
        for (int i = 0; i < args.Length; i++)
        {
            if (args[i] == "--test-hedef" && i + 1 < args.Length) testHedef = args[++i];
            else if (args[i] == "--ekran-goruntusu" && i + 1 < args.Length) resim = args[++i];
            else if (args[i] == "--otomatik") otomatik = true;
        }
        var kurulum = new Kurulum(testHedef);
        if (otomatik)
        {
            try { kurulum.Kur(true, null); return 0; }
            catch (Exception ex) { try { File.WriteAllText(Path.Combine(Path.GetTempPath(), "KickSubathonTimer-kurulum-hata.txt"), ex.ToString()); } catch { } return 1; }
        }
        var pencere = new KurulumPenceresi(kurulum);
        if (resim != null)
        {
            pencere.StartPosition = FormStartPosition.Manual; pencere.Location = new Point(-5000, -5000);
            pencere.Show();
            using (var bmp = new Bitmap(pencere.Width, pencere.Height)) { pencere.DrawToBitmap(bmp, new Rectangle(0, 0, bmp.Width, bmp.Height)); bmp.Save(resim); }
            return 0;
        }
        Application.Run(pencere);
        return 0;
    }
}

class Kurulum
{
    public readonly string Hedef;
    readonly bool test;

    public Kurulum(string testHedef)
    {
        test = testHedef != null;
        Hedef = test ? Path.GetFullPath(testHedef).TrimEnd('\\')
                     : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "KickSubathonTimer");
    }

    public string Exe { get { return Path.Combine(Hedef, "KickSubathonTimer.exe"); } }
    public bool KuruluMu { get { return File.Exists(Exe); } }

    // Kurulu kopyadan çalışan süreçler (güncellemeden önce kapatılır). Başka klasördeki kopyalara dokunulmaz.
    public Process[] Calisanlar()
    {
        var liste = new List<Process>();
        foreach (var ad in new[] { "KickSubathonTimer", "node" })
            foreach (var p in Process.GetProcessesByName(ad))
            {
                try { if (p.MainModule.FileName.StartsWith(Hedef + "\\", StringComparison.OrdinalIgnoreCase)) liste.Add(p); } catch { }
            }
        return liste.ToArray();
    }

    static void YenidenDene(Action is_)
    {
        for (int i = 0; ; i++)
        {
            try { is_(); return; }
            catch (IOException) { if (i >= 10) throw; Thread.Sleep(500); }
            catch (UnauthorizedAccessException) { if (i >= 10) throw; Thread.Sleep(500); }
        }
    }

    public void Kur(bool masaustuKisayolu, Action<int, string> ilerle)
    {
        if (ilerle == null) ilerle = delegate { };
        ilerle(2, "Hazırlanıyor…");
        // Açık kopya varsa kapat: uygulama kapanınca sayaç sunucusu da kapanır, süre dosyada saklı kalır
        foreach (var p in Calisanlar()) { try { p.Kill(); p.WaitForExit(5000); } catch { } }
        Directory.CreateDirectory(Hedef);

        using (var akis = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
        using (var zip = new ZipArchive(akis, ZipArchiveMode.Read))
        {
            long toplam = 0, biten = 0;
            foreach (var e in zip.Entries) toplam += e.Length;
            foreach (var e in zip.Entries)
            {
                // Zip'teki en üst klasörü ("KickSubathonTimer\") atla
                var yol = e.FullName.Replace('\\', '/');
                int kes = yol.IndexOf('/');
                if (kes < 0) continue;
                yol = yol.Substring(kes + 1);
                if (yol.Length == 0 || yol.EndsWith("/")) continue;
                var dosya = Path.GetFullPath(Path.Combine(Hedef, yol.Replace('/', '\\')));
                if (!dosya.StartsWith(Hedef + "\\", StringComparison.OrdinalIgnoreCase)) continue; // klasör dışına yazma
                Directory.CreateDirectory(Path.GetDirectoryName(dosya));
                var giris = e;
                YenidenDene(() => giris.ExtractToFile(dosya, true));
                biten += e.Length;
                ilerle(5 + (int)(85 * biten / Math.Max(1, toplam)), "Dosyalar kopyalanıyor…");
            }
        }

        ilerle(92, "Kısayollar ekleniyor…");
        var kayit = new StringBuilder();
        kayit.AppendLine("# Kick Subathon Timer kurulum kaydı. Kaldırırken bu kısayollar ve kayıt silinir.");
        string baslatMenusu = test ? Path.Combine(Hedef, "_test_kisayollar", "Baslat") : Environment.GetFolderPath(Environment.SpecialFolder.Programs);
        string masaustu = test ? Path.Combine(Hedef, "_test_kisayollar", "Masaustu") : Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
        var k1 = Path.Combine(baslatMenusu, Program.Ad + ".lnk");
        Kisayol(k1); kayit.AppendLine("kisayol=" + k1);
        if (masaustuKisayolu) { var k2 = Path.Combine(masaustu, Program.Ad + ".lnk"); Kisayol(k2); kayit.AppendLine("kisayol=" + k2); }

        if (!test)
        {
            ilerle(96, "Windows'a kaydediliyor…");
            using (var k = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\" + Program.KayitAdi))
            {
                k.SetValue("DisplayName", Program.Ad);
                k.SetValue("DisplayVersion", Program.Surum);
                k.SetValue("DisplayIcon", Exe + ",0");
                k.SetValue("InstallLocation", Hedef);
                k.SetValue("UninstallString", "\"" + Exe + "\" --kaldir");
                k.SetValue("NoModify", 1, RegistryValueKind.DWord);
                k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
                k.SetValue("EstimatedSize", (int)(KlasorBoyutu(Hedef) / 1024), RegistryValueKind.DWord);
            }
            kayit.AppendLine("kayit=" + Program.KayitAdi);
        }
        File.WriteAllText(Path.Combine(Hedef, "kurulum.txt"), kayit.ToString(), new UTF8Encoding(false));
        ilerle(100, "Kurulum tamamlandı.");
    }

    void Kisayol(string yol)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(yol));
        var tur = Type.GetTypeFromProgID("WScript.Shell");
        object kabuk = Activator.CreateInstance(tur);
        object lnk = tur.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, kabuk, new object[] { yol });
        var lt = lnk.GetType();
        lt.InvokeMember("TargetPath", BindingFlags.SetProperty, null, lnk, new object[] { Exe });
        lt.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, lnk, new object[] { Hedef });
        lt.InvokeMember("IconLocation", BindingFlags.SetProperty, null, lnk, new object[] { Exe + ",0" });
        lt.InvokeMember("Description", BindingFlags.SetProperty, null, lnk, new object[] { Program.Ad });
        lt.InvokeMember("Save", BindingFlags.InvokeMethod, null, lnk, null);
    }

    static long KlasorBoyutu(string klasor)
    {
        long n = 0;
        try { foreach (var f in Directory.GetFiles(klasor, "*", SearchOption.AllDirectories)) n += new FileInfo(f).Length; } catch { }
        return n;
    }
}

class KurulumPenceresi : Form
{
    static readonly Color Arka = Color.FromArgb(11, 14, 17), Yazi = Color.FromArgb(230, 237, 243);
    static readonly Color Soluk = Color.FromArgb(139, 151, 163), Yesil = Color.FromArgb(83, 252, 24);
    readonly Kurulum kurulum;
    readonly CheckBox masaustu, ac;
    readonly Button kur;
    readonly ProgressBar cubuk;
    readonly Label durum;
    readonly bool guncellemeModu;
    bool bitti;

    public KurulumPenceresi(Kurulum k)
    {
        kurulum = k;
        bool guncelleme = k.KuruluMu;
        guncellemeModu = guncelleme;
        Text = Program.Ad + " Kurulum";
        try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
        ClientSize = new Size(480, 300);
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Arka; ForeColor = Yazi;
        Font = new Font("Segoe UI", 10f);

        var baslik = new Label { Text = Program.Ad, Font = new Font("Segoe UI", 20f, FontStyle.Bold), ForeColor = Yesil, AutoSize = true, Location = new Point(22, 18) };
        var alt = new Label { Text = (guncelleme ? "Güncelleme" : "Kurulum") + " · sürüm " + Program.Surum, ForeColor = Soluk, AutoSize = true, Location = new Point(25, 58) };
        var bilgi = new Label
        {
            Text = guncelleme
                ? "Bu bilgisayarda zaten kurulu. Yeni sürümle güncellenecek; ayarların ve sayaç olduğu gibi kalır."
                : "Program bu bilgisayara kurulacak. Node.js ya da başka bir şey kurmana gerek yok.",
            Location = new Point(24, 92), Size = new Size(432, 44)
        };
        masaustu = new CheckBox { Text = "Masaüstüne kısayol ekle", Checked = true, AutoSize = true, Location = new Point(26, 144) };
        ac = new CheckBox { Text = "Bitince programı aç", Checked = true, AutoSize = true, Location = new Point(26, 170) };
        cubuk = new ProgressBar { Location = new Point(24, 208), Size = new Size(432, 10), Visible = false };
        durum = new Label { Text = "", ForeColor = Soluk, Location = new Point(24, 224), Size = new Size(300, 66) };
        kur = new Button
        {
            Text = guncelleme ? "Güncelle" : "Kur", Location = new Point(336, 250), Size = new Size(120, 36),
            BackColor = Yesil, ForeColor = Color.FromArgb(6, 16, 3), FlatStyle = FlatStyle.Flat,
            Font = new Font("Segoe UI", 10.5f, FontStyle.Bold), Cursor = Cursors.Hand
        };
        kur.FlatAppearance.BorderSize = 0;
        kur.Click += KurTiklandi;
        Controls.AddRange(new Control[] { baslik, alt, bilgi, masaustu, ac, cubuk, durum, kur });
        AcceptButton = kur;
    }

    void KurTiklandi(object s, EventArgs e)
    {
        if (bitti) { Close(); return; }
        if (kurulum.Calisanlar().Length > 0)
        {
            var c = MessageBox.Show(this, "Kick Subathon Timer şu an açık. Güncellemek için kapatılacak; süre ve ayarlar kaybolmaz.\n\nDevam edilsin mi?",
                Text, MessageBoxButtons.YesNo, MessageBoxIcon.Question);
            if (c != DialogResult.Yes) return;
        }
        kur.Enabled = masaustu.Enabled = ac.Enabled = false;
        cubuk.Visible = true;
        bool masa = masaustu.Checked;
        var is_ = new Thread(() =>
        {
            try
            {
                kurulum.Kur(masa, (yuzde, metin) => BeginInvoke(new Action(() => { cubuk.Value = Math.Min(100, yuzde); durum.Text = metin; })));
                BeginInvoke(new Action(Bitti));
            }
            catch (Exception ex)
            {
                BeginInvoke(new Action(() =>
                {
                    durum.Text = "Kurulum yapılamadı.";
                    kur.Enabled = masaustu.Enabled = ac.Enabled = true;
                    MessageBox.Show(this, "Kurulum yapılamadı: " + ex.Message + "\n\nProgram açıksa kapatıp tekrar dene.", Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
                }));
            }
        }) { IsBackground = true };
        is_.Start();
    }

    void Bitti()
    {
        bitti = true;
        if (guncellemeModu)
        {
            if (ac.Checked) { try { Process.Start(kurulum.Exe); } catch { } }
            Close();
            return;
        }
        if (ac.Checked) { try { Process.Start(kurulum.Exe); } catch { } Close(); return; }
        durum.Text = "Kurulum tamamlandı. Başlat menüsünde \"" + Program.Ad + "\" olarak bulabilirsin.";
        kur.Text = "Kapat";
        kur.Enabled = true;
    }
}
