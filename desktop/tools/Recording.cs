// Short-lived Windows adapter. Only the official manager runs in the logon task.
using System;
using System.IO;
using System.Management;
using System.Diagnostics;
using System.Collections.Generic;
using System.Security.Principal;
using System.Runtime.InteropServices;
using Microsoft.Win32;

static class Recording {
    static readonly string sid = WindowsIdentity.GetCurrent().User.Value;
    static readonly string name = "FocusTrace.Recorder." + sid;
    static readonly string root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs");
    static readonly string aw = Path.Combine(root, @"ActivityWatch\aw-qt.exe");
    static readonly string command = "\"" + Path.Combine(root, @"FocusTrace\FocusTrace.exe") + "\" --tray";
    const string run = @"Software\Microsoft\Windows\CurrentVersion\Run";
    const string author = "FocusTrace";
    static bool Same(string a, string b) { return String.Equals(a,b,StringComparison.OrdinalIgnoreCase); }
    static bool Mine(string user) {
        return Same(user,sid) || Same(user,WindowsIdentity.GetCurrent().Name) ||
            Same(new NTAccount(user).Translate(typeof(SecurityIdentifier)).Value,sid);
    }
    static dynamic Get(dynamic folder) {
        dynamic task;
        try { task = folder.GetTask(name); }
        catch(COMException e) { if (e.ErrorCode == unchecked((int)0x80070002)) return null; throw; }
        catch(FileNotFoundException) { return null; }
        dynamic d = task.Definition;
        if (d.RegistrationInfo.Author != author || !Mine(d.Principal.UserId) ||
            d.Actions.Count != 1 || d.Actions[1].Type != 0 || !Same(d.Actions[1].Path,aw) ||
            d.Actions[1].Arguments != "--no-gui" || d.Triggers.Count != 1 ||
            d.Triggers[1].Type != 9 || !Mine(d.Triggers[1].UserId))
            throw new InvalidOperationException("task conflict");
        return task;
    }
    static dynamic Register(dynamic service,dynamic folder) {
        dynamic d = service.NewTask(0);
        d.RegistrationInfo.Author = author;
        d.RegistrationInfo.Description = "FocusTrace · 仅后台记录。登录时直接运行官方 ActivityWatch。";
        d.Principal.UserId = sid;
        d.Principal.LogonType = 3; // InteractiveToken
        d.Principal.RunLevel = 0;
        d.Settings.DisallowStartIfOnBatteries = false;
        d.Settings.StopIfGoingOnBatteries = false;
        d.Settings.ExecutionTimeLimit = "PT0S";
        d.Settings.MultipleInstances = 2; // IgnoreNew
        d.Settings.AllowDemandStart = true;
        dynamic trigger = d.Triggers.Create(9);
        trigger.UserId = sid;
        dynamic action = d.Actions.Create(0);
        action.Path = aw;
        action.Arguments = "--no-gui";
        action.WorkingDirectory = Path.GetDirectoryName(aw);
        folder.RegisterTaskDefinition(name,d,2,sid,null,3,null);
        return Get(folder);
    }
    static void StopTask(dynamic task) {
        // Task Scheduler stops the exec action only. Pin the exact watcher handles
        // before stopping its manager. Do not select processes by name alone.
        var children = new List<Process>();
        try {
            task.Enabled = false;
            foreach (dynamic instance in task.GetInstances(0)) {
                int id = (int)instance.EnginePID;
                using (var manager = Process.GetProcessById(id)) {
                    if (!Same(manager.MainModule.FileName,aw) || manager.SessionId != Process.GetCurrentProcess().SessionId)
                        throw new InvalidOperationException("manager conflict");
                    using (var query = new ManagementObjectSearcher("SELECT ProcessId FROM Win32_Process WHERE ParentProcessId="+id)) {
                        foreach (ManagementObject row in query.Get()) {
                            try {
                                var child = Process.GetProcessById(Convert.ToInt32(row["ProcessId"]));
                                var handle = child.Handle;
                                if (child.StartTime < manager.StartTime || child.SessionId != manager.SessionId ||
                                    !child.MainModule.FileName.StartsWith(Path.GetDirectoryName(aw)+@"\",StringComparison.OrdinalIgnoreCase)) {
                                    child.Dispose();
                                    continue;
                                }
                                children.Add(child);
                            } catch(ArgumentException) {} catch(InvalidOperationException) {}
                        }
                    }
                }
            }
            task.Stop(0);
            foreach(var child in children) {
                if (!child.WaitForExit(250)) child.Kill();
                if (!child.WaitForExit(5000)) throw new TimeoutException();
            }
        } finally { foreach (var p in children) p.Dispose(); }
    }
    static int Main(string[] args) {
        try {
            if (args.Length != 1) return 87;
            var mode = args[0];
            dynamic service = Activator.CreateInstance(Type.GetTypeFromProgID("Schedule.Service"));
            service.Connect();
            dynamic folder = service.GetFolder(@"\");
            dynamic task = Get(folder);
            using(var key = Registry.CurrentUser.CreateSubKey(run)) {
                object old = key.GetValue(author);
                bool owned = Same(old as string,command);
                if (mode == "query") {
                    Console.WriteLine(task != null ? (!task.Enabled ? "disabled" :
                        task.State == 4 ? "running" : "background") : owned ? "login" : "linked");
                    return 0;
                }
                if (mode == "start") {
                    if(task == null || !task.Enabled) return 2;
                    if(task.State != 4 && task.State != 2) task.Run(null);
                    return 0;
                }
                if(mode != "background" && mode != "login" && mode != "linked" && mode != "off") return 87;
                if (mode == "login" && old != null && !owned) return 3;
                if (mode == "background") {
                    if (!File.Exists(aw)) return 4;
                    if (task == null) task = Register(service,folder);
                    if (!task.Enabled) task.Enabled = true;
                } else if (task != null) {
                    // Stop only this task's instances, never an independently started manager.
                    StopTask(task);
                    folder.DeleteTask(name,0);
                }
                if (mode == "login") key.SetValue(author,command,RegistryValueKind.String);
                else if (owned) key.DeleteValue(author,false);
                if (Same(key.GetValue(author) as string,command) != (mode == "login")) return 5;
                return 0;
            }
        } catch(Exception e) {
            Console.Error.WriteLine(e.GetType().Name+" "+e.Message);
            return 1;
        }
    }
}
