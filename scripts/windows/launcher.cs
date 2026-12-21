using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("试剂纪元")]
[assembly: AssemblyDescription("Reagent Era — Windows 闯关及联机版")]
[assembly: AssemblyProduct("试剂纪元")]
[assembly: AssemblyCompany("化出界限")]
[assembly: AssemblyFileVersion("0.2.0.1214")]

internal static class Launcher
{
    [STAThread]
    private static int Main()
    {
        try
        {
            Assembly app = Assembly.GetExecutingAssembly();
            string version = app.GetManifestResourceNames()[0].Substring("runtime.".Length);
            string storage = PrepareStorage();
            string root = Path.Combine(storage, "Runtime");
            string target = Path.Combine(root, version);
            string executable = Path.Combine(target, "electron.exe");
            Directory.CreateDirectory(root);
            using (Mutex gate = new Mutex(false, "Local\\ReagentEra-" + version))
            {
                bool acquired;
                try { acquired = gate.WaitOne(TimeSpan.FromMinutes(3)); }
                catch (AbandonedMutexException) { acquired = true; }
                if (!acquired) throw new IOException("准备游戏超时，请稍后重试。");
                try
                {
                    if (!File.Exists(executable)) Extract(app, version, target);
                }
                finally { gate.ReleaseMutex(); }
            }
            ProcessStartInfo start = new ProcessStartInfo {
                FileName = executable, WorkingDirectory = target, UseShellExecute = false,
                Arguments = "--disable-background-networking",
            };
            start.EnvironmentVariables["REAGENT_ERA_PROFILE"] = Path.Combine(storage, "Profile");
            using (Process game = Process.Start(start))
            {
                if (game != null && game.WaitForExit(2200) && game.ExitCode != 0)
                {
                    OpenInBrowser(storage, Path.Combine(target, "resources", "app", "index.html"));
                }
            }
            return 0;
        }
        catch (Exception e)
        {
#if DEBUG
            Console.Error.WriteLine(e);
#else
            MessageBox.Show("暂时无法启动游戏。请检查磁盘空间，关闭正在运行的游戏后再试。\r\n\r\n" + e.Message,
                "试剂纪元", MessageBoxButtons.OK, MessageBoxIcon.Error);
#endif
            return 1;
        }
    }

    private static void OpenInBrowser(string storage, string game)
    {
        string edgeLocation = @"Microsoft\Edge\Application\msedge.exe";
        foreach (Environment.SpecialFolder root in new[] { Environment.SpecialFolder.ProgramFilesX86, Environment.SpecialFolder.ProgramFiles })
        {
            string edge = Path.Combine(Environment.GetFolderPath(root), edgeLocation);
            if (!File.Exists(edge)) continue;
            string profile = Path.Combine(storage, "EdgeGame");
            using (Process browser = Process.Start(new ProcessStartInfo {
                FileName = edge, UseShellExecute = false,
                Arguments = "--no-first-run --disable-gpu --disable-background-networking --user-data-dir=\"" +
                    profile + "\" --app=\"" + new Uri(game).AbsoluteUri + "?desktopFallback=1\"",
            })) {
                if (browser == null || !browser.WaitForExit(1500) || browser.ExitCode == 0) return;
            }
        }
        Process.Start(new ProcessStartInfo { FileName = game, UseShellExecute = true });
    }

    private static string PrepareStorage()
    {
        string storage = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ReagentEra");
        try
        {
            CheckWritable(Path.Combine(storage, "Runtime"));
            CheckWritable(Path.Combine(storage, "Profile"));
        }
        catch (UnauthorizedAccessException)
        {
            storage = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "ReagentEraData");
            CheckWritable(Path.Combine(storage, "Runtime"));
            CheckWritable(Path.Combine(storage, "Profile"));
        }
        return storage;
    }

    // 目录可能由旧版本创建。仅调用 CreateDirectory 不能确认本次启动有写权限。
    private static void CheckWritable(string directory)
    {
        Directory.CreateDirectory(directory);
        string probe = Path.Combine(directory, ".check-" + Guid.NewGuid().ToString("N"));
        using (new FileStream(probe, FileMode.CreateNew, FileAccess.Write, FileShare.None,
                              4096, FileOptions.DeleteOnClose)) { }
    }

    private static void Extract(Assembly app, string version, string target)
    {
        string staging = Path.GetFullPath(target + ".pending-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(staging);
        string prefix = staging + Path.DirectorySeparatorChar;
        using (Stream data = app.GetManifestResourceStream("runtime." + version))
        using (ZipArchive archive = new ZipArchive(data, ZipArchiveMode.Read))
        {
            foreach (ZipArchiveEntry entry in archive.Entries)
            {
                string path = Path.GetFullPath(Path.Combine(staging, entry.FullName));
                if (!path.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
                    throw new IOException("游戏资源路径无效。");
                if (entry.Name.Length == 0)
                {
                    Directory.CreateDirectory(path);
                    continue;
                }
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                entry.ExtractToFile(path);
            }
        }
        Directory.Move(staging, target);
    }
}
