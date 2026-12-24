// One local, short-lived batch. Never return paths, process IDs or window titles.
using Microsoft.Win32;
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;
using System.Xml;
using System.Xml.Linq;

[assembly: System.Reflection.AssemblyProduct("HourInk")]
[assembly: System.Reflection.AssemblyCompany("EDboy-616")]
[assembly: System.Reflection.AssemblyFileVersion("1.0.2.0")]
[assembly: System.Reflection.AssemblyTitle("HourInk · WindowsIcons")]
static class WindowsIcons
{
    static readonly StringComparer Equal = StringComparer.OrdinalIgnoreCase;
    static readonly Dictionary<string, Candidate> Requested = new Dictionary<string, Candidate>(Equal);

    sealed class Candidate
    {
        public readonly HashSet<string> Running = new HashSet<string>(Equal);
        public readonly HashSet<string> Installed = new HashSet<string>(Equal);
        public readonly HashSet<string> Fallback = new HashSet<string>(Equal);
        public readonly Dictionary<string, string> Logos = new Dictionary<string, string>(Equal);
        public Picture RunningIcon;

        public bool LoadRunningIcon()
        {
            try { RunningIcon = FromExe(Running.First()); }
            catch (Exception) { return false; }
            return RunningIcon != null;
        }

        // DisplayIcon can point into an older, versioned copy of an app.
        public HashSet<string> Paths
        {
            get { return Running.Count > 0 ? Running : Installed.Count > 0 ? Installed : Fallback; }
        }
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern uint GetLongPathName(string path, StringBuilder result, int size);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern uint PrivateExtractIcons(string file, int index, int width, int height,
        out IntPtr icon, IntPtr id, uint count, uint flags);
    [DllImport("user32.dll")]
    static extern bool DestroyIcon(IntPtr icon);

    static bool Valid(string exe)
    {
        return !String.IsNullOrWhiteSpace(exe) && exe.Length > 4 && exe.Length <= 255
            && exe.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)
            && exe.IndexOfAny(Path.GetInvalidFileNameChars()) == -1
            && !exe.StartsWith("aw-", StringComparison.OrdinalIgnoreCase)
            && !exe.StartsWith("activitywatch", StringComparison.OrdinalIgnoreCase);
    }

    // Reject UNC, mapped drives and relative paths before accessing the filesystem.
    static bool Local(string path)
    {
        if (String.IsNullOrEmpty(path) || path.Length < 3 || path[1] != ':' || path[2] != '\\') return false;
        return path.IndexOf("activitywatch", StringComparison.OrdinalIgnoreCase) < 0
            && path.IndexOf(@"\downloads\aw\", StringComparison.OrdinalIgnoreCase) < 0
            && new DriveInfo(path.Substring(0, 3)).DriveType == DriveType.Fixed;
    }

    static void Add(string path, bool running = false, string logo = null, bool fallback = false)
    {
        if (String.IsNullOrWhiteSpace(path)) return;
        path = path.Trim().Trim('"').Replace('/', '\\');
        Candidate match;
        if (!Requested.TryGetValue(Path.GetFileName(path), out match) || !Local(path)) return;
        path = Path.GetFullPath(path);
        if (!Local(path)) return;
        var longName = new StringBuilder(1024);
        uint size = GetLongPathName(path, longName, longName.Capacity);
        if (size > 0 && size < longName.Capacity) path = longName.ToString();
        if (!Local(path) || !File.Exists(path)) return;
        (running ? match.Running : fallback ? match.Fallback : match.Installed).Add(path);
        if (logo != null) match.Logos[path] = logo;
    }

    static void FindRunning()
    {
        foreach (var process in Process.GetProcesses())
        using (process)
        {
            try
            {
                if (Requested.ContainsKey(process.ProcessName + ".exe")) Add(process.MainModule.FileName, true);
            }
            catch (Exception) { } // Already closed or protected by Windows.
        }
    }

    static void FindRegistered()
    {
        foreach (var hive in new [] { RegistryHive.CurrentUser, RegistryHive.LocalMachine })
        foreach (var view in new [] { RegistryView.Registry64, RegistryView.Registry32 })
        using (var root = RegistryKey.OpenBaseKey(hive, view))
        {
            const string registry = @"Software\Microsoft\Windows\CurrentVersion\";
            foreach (var exe in Requested.Keys)
            {
                try
                {
                    using (var key = root.OpenSubKey(registry + @"App Paths\" + exe))
                        if (key != null) Add(key.GetValue("") as string);
                }
                catch (Exception) { }
            }
            using (var installed = root.OpenSubKey(registry + "Uninstall"))
            {
                if (installed == null) continue;
                foreach (string id in installed.GetSubKeyNames())
                {
                    if (id.IndexOf("activitywatch", StringComparison.OrdinalIgnoreCase) >= 0) continue;
                    try
                    {
                        string value;
                        using (var key = installed.OpenSubKey(id))
                            value = key == null ? null : key.GetValue("DisplayIcon") as string;
                        if (String.IsNullOrEmpty(value)) continue;
                        // DisplayIcon may end in a numeric resource index. Never execute the value.
                        int comma = value.LastIndexOf(','), index;
                        if (comma > 0 && Int32.TryParse(value.Substring(comma + 1), out index))
                            value = value.Substring(0, comma);
                        Add(value, fallback: true);
                    }
                    catch (Exception) { }
                }
            }
        }
    }

    static string InPackage(string dir, string relative)
    {
        if (String.IsNullOrEmpty(relative) || Path.IsPathRooted(relative)) return null;
        string path = Path.GetFullPath(Path.Combine(dir, relative));
        return path.StartsWith(dir + "\\", StringComparison.OrdinalIgnoreCase) ? path : null;
    }

    static void FindPackage(string dir, string appId)
    {
        if (!Local(dir)) return;
        var settings = new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null };
        using (var reader = XmlReader.Create(Path.Combine(dir, "AppxManifest.xml"), settings))
        {
            var root = XElement.Load(reader);
            foreach (var app in root.Descendants(root.Name.Namespace + "Application"))
            {
                if (appId != null && !Equal.Equals((string)app.Attribute("Id"), appId)) continue;
                var visual = app.Elements().FirstOrDefault(e => e.Name.LocalName == "VisualElements");
                var logo = visual == null ? null : (string)visual.Attribute("Square44x44Logo");
                Add(InPackage(dir, (string)app.Attribute("Executable")), false, InPackage(dir, logo));
            }
        }
    }

    static void FindApps()
    {
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application"));
        foreach (dynamic item in shell.NameSpace("shell:AppsFolder").Items())
        {
            try
            {
                Add(item.ExtendedProperty("System.Link.TargetParsingPath") as string);
                string id = item.Path;
                int sep = id.LastIndexOf('!');
                if (sep > 0)
                    FindPackage(item.ExtendedProperty("System.AppUserModel.PackageInstallPath") as string,
                        id.Substring(sep + 1));
            }
            catch (Exception) { } // Stale shortcut, unreadable package, etc.
        }
    }

    sealed class Picture
    {
        public string Data;
        public string Background;
    }

    static Picture Png(Bitmap bitmap)
    {
        // Monochrome Windows assets can vanish entirely on a matching theme.
        int dark = 0, light = 0, visible = 0;
        for (int y = 0; y < bitmap.Height; y += 2)
        for (int x = 0; x < bitmap.Width; x += 2)
        {
            Color c = bitmap.GetPixel(x, y);
            if (c.A <= 80) continue;
            visible++;
            if (c.R + c.G + c.B > 645) light++;
            if (c.R + c.G + c.B < 210) dark++;
        }
        if (visible == 0) return null;
        using (var stream = new MemoryStream())
        {
            bitmap.Save(stream, ImageFormat.Png);
            return new Picture {
                Data = Convert.ToBase64String(stream.ToArray()),
                Background = light > visible * 0.9 ? "dark" : dark > visible * 0.9 ? "light" : ""
            };
        }
    }

    static Picture FromExe(string path)
    {
        IntPtr handle;
        if (PrivateExtractIcons(path, 0, 64, 64, out handle, IntPtr.Zero, 1, 0) != 1 || handle == IntPtr.Zero)
            return null;
        try
        {
            using (var icon = Icon.FromHandle(handle))
            using (var bitmap = icon.ToBitmap()) return Png(bitmap);
        }
        finally { DestroyIcon(handle); }
    }

    static Picture FromLogo(string logo)
    {
        foreach (var suffix in new [] { "targetsize-64_altform-unplated.png", "targetsize-64.png",
            "targetsize-48_altform-unplated.png", "targetsize-48.png", "scale-200.png", "scale-100.png", "png" })
        {
            string path = Path.ChangeExtension(logo, suffix);
            if (!File.Exists(path)) continue;
            using (var source = new Bitmap(path))
            using (var bitmap = new Bitmap(source, 64, 64)) return Png(bitmap);
        }
        return null;
    }

    static object Resolve(string exe)
    {
        var match = Requested[exe];
        if (Equal.Equals(exe, "WorkBuddy-app.exe") && match.Paths.Count == 0)
            match = Requested["WorkBuddy.exe"];
        var paths = match.Paths;
        if (paths.Count != 1) return null;
        string path = paths.First(), logo;
        Picture png = match.RunningIcon ?? FromExe(path);
        if (png == null)
        {
            // Windows system packages such as SearchHost can be hidden from AppsFolder.
            string systemApps = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "SystemApps");
            if (path.StartsWith(systemApps + "\\", StringComparison.OrdinalIgnoreCase))
                FindPackage(Path.GetDirectoryName(path), null);
            if (match.Logos.TryGetValue(path, out logo)) png = FromLogo(logo);
        }
        if (png == null) return null;
        string name = (FileVersionInfo.GetVersionInfo(path).ProductName ?? "").Trim();
        if (name.Length > 80 || name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 ||
            name.IndexOf("Operating System", StringComparison.OrdinalIgnoreCase) >= 0) name = "";
        return new { exe, name, png = png.Data, background = png.Background };
    }

    [STAThread]
    static void Main()
    {
        Console.InputEncoding = Console.OutputEncoding = new UTF8Encoding(false);
        var json = new JavaScriptSerializer();
        var result = new List<object>();
        try
        {
            var names = json.Deserialize<string[]>(Console.In.ReadToEnd()).Where(Valid).Distinct(Equal).ToList();
            foreach (var exe in names) Requested[exe] = new Candidate();
            if (Requested.ContainsKey("WorkBuddy-app.exe")) Requested["WorkBuddy.exe"] = new Candidate();
            if (names.Count > 0)
            {
                try { FindRunning(); } catch (Exception) { }
                // 运行路径优先。整批已取得图标时无需再枚举注册表、快捷方式与商店应用。
                if (names.Any(exe => Requested[exe].Running.Count != 1) ||
                    names.Any(exe => !Requested[exe].LoadRunningIcon()))
                {
                    try { FindRegistered(); } catch (Exception) { }
                    try { FindApps(); } catch (Exception) { }
                }
                foreach (string exe in names)
                {
                    try
                    {
                        if (Requested[exe].Paths.Count == 0)
                            Add(Path.Combine(Environment.SystemDirectory, exe), fallback: true);
                        object entry = Resolve(exe);
                        if (entry != null) result.Add(entry);
                    }
                    catch (Exception) { }
                }
            }
            Console.Write(json.Serialize(result));
        }
        catch (Exception) { Console.Write("[]"); }
    }
}
