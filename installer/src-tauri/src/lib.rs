use serde::{Deserialize, Serialize};
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State};
use windows::core::{Interface, HSTRING};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, IPersistFile, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED,
};
use windows::Win32::UI::Shell::{IShellLinkW, ShellLink};
use winreg::enums::*;
use winreg::RegKey;
use zip::ZipArchive;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const SFX_MAGIC: &[u8; 8] = b"QSTASFX1";
const TARGET_VERSION: &str = env!("QUESTA_APP_VERSION");
const UNINSTALL_REG_PATH: &str = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\Questa";
const PUBLISHER: &str = "Questa Contributors";

/// Everything Questa puts in its folder. Upgrade and uninstall touch these names only,
/// so other files in the same folder always survive.
const PROGRAM_DIRS: &[&str] = &["locales", "resources"];
const PROGRAM_FILES: &[&str] = &[
    "Questa.exe",
    "Khatma.exe",
    "Uninstall-Questa.cmd",
    "installer_prefs.json",
    "LICENSE",
    "LICENSE.electron.txt",
    "LICENSES.chromium.html",
    "chrome_100_percent.pak",
    "chrome_200_percent.pak",
    "resources.pak",
    "d3dcompiler_47.dll",
    "dxcompiler.dll",
    "dxil.dll",
    "electron_wer.dll",
    "ffmpeg.dll",
    "libEGL.dll",
    "libGLESv2.dll",
    "vk_swiftshader.dll",
    "vk_swiftshader_icd.json",
    "vulkan-1.dll",
    "icudtl.dat",
    "snapshot_blob.bin",
    "v8_context_snapshot.bin",
    "version",
];
/// New files wait here until all of them are ready, and the old ones wait here until the new ones are in place.
const STAGING_DIR: &str = ".questa-staging";
const OLD_DIR: &str = ".questa-old";

/// One install at a time. A cancelled run finishes its cleanup before the next one starts.
static INSTALL_LOCK: Mutex<()> = Mutex::new(());

#[link(name = "kernel32")]
extern "system" {
    fn GetDiskFreeSpaceExW(
        lpDirectoryName: *const u16,
        lpFreeBytesAvailableToCaller: *mut u64,
        lpTotalNumberOfBytes: *mut u64,
        lpTotalNumberOfFreeBytes: *mut u64,
    ) -> i32;
}

#[link(name = "dwmapi")]
extern "system" {
    fn DwmSetWindowAttribute(
        hwnd: isize,
        dw_attribute: u32,
        pv_attribute: *const std::ffi::c_void,
        cb_attribute: u32,
    ) -> i32;
}

fn apply_native_dwm_frame(window: &tauri::WebviewWindow) {
    if let Ok(hwnd) = window.hwnd() {
        let raw = hwnd.0 as isize;
        let dark_mode: u32 = 1;
        let corner_round: u32 = 2; // DWMWCP_ROUND
        let obsidian_colorref: u32 = 0x000C_0807; // COLORREF BGR for #07080C
        unsafe {
            let _ = DwmSetWindowAttribute(raw, 20, (&dark_mode as *const u32).cast(), 4);
            let _ = DwmSetWindowAttribute(raw, 33, (&corner_round as *const u32).cast(), 4);
            let _ = DwmSetWindowAttribute(raw, 34, (&obsidian_colorref as *const u32).cast(), 4);
            let _ = DwmSetWindowAttribute(raw, 35, (&obsidian_colorref as *const u32).cast(), 4);
        }
    }
}

struct InstallerState {
    /// Belongs to the current run only, so starting again cannot revive a cancelled one
    cancel_flag: Mutex<Arc<AtomicBool>>,
}

impl InstallerState {
    fn cancel(&self) {
        if let Ok(flag) = self.cancel_flag.lock() {
            flag.store(true, Ordering::SeqCst);
        }
    }

    fn new_run(&self) -> Arc<AtomicBool> {
        self.cancel();
        let fresh = Arc::new(AtomicBool::new(false));
        if let Ok(mut flag) = self.cancel_flag.lock() {
            *flag = Arc::clone(&fresh);
        }
        fresh
    }
}

/// Windows PowerShell by full path: a bare name would first be looked up next to the setup file, in Downloads
fn powershell(script: &str) -> Command {
    let root = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
    let mut cmd = Command::new(Path::new(&root).join(r"System32\WindowsPowerShell\v1.0\powershell.exe"));
    cmd.args(["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", script])
        .creation_flags(CREATE_NO_WINDOW);
    cmd
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct EnvInfo {
    default_dir: String,
    is_upgrade: bool,
    installed_version: Option<String>,
    target_version: String,
    saved_language: Option<String>,
    saved_desktop_shortcut: Option<bool>,
    saved_start_menu_shortcut: Option<bool>,
    saved_launch_startup: Option<bool>,
    free_mb: u64,
    has_user_data: bool,
}

#[derive(Default)]
struct SavedPrefs {
    installed_version: Option<String>,
    language: Option<String>,
    desktop_shortcut: Option<bool>,
    start_menu_shortcut: Option<bool>,
    launch_startup: Option<bool>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct InstallOptions {
    dest_dir: String,
    language: String,
    clean_install: bool,
    desktop_shortcut: bool,
    start_menu_shortcut: bool,
    launch_startup: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ProgressPayload {
    percent: u8,
    step_key: String,
    phase: String,
    status: String,
    files_done: usize,
    files_total: usize,
    speed_mb: f64,
    eta_sec: u64,
}

struct SliceReader<R: Read + Seek> {
    inner: R,
    start: u64,
    len: u64,
    pos: u64,
}

impl<R: Read + Seek> SliceReader<R> {
    fn new(mut inner: R, start: u64, len: u64) -> io::Result<Self> {
        inner.seek(SeekFrom::Start(start))?;
        Ok(Self { inner, start, len, pos: 0 })
    }
}

impl<R: Read + Seek> Read for SliceReader<R> {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        if self.pos >= self.len {
            return Ok(0);
        }
        let max = (self.len - self.pos).min(buf.len() as u64) as usize;
        let n = self.inner.read(&mut buf[..max])?;
        self.pos += n as u64;
        Ok(n)
    }
}

impl<R: Read + Seek> Seek for SliceReader<R> {
    fn seek(&mut self, style: SeekFrom) -> io::Result<u64> {
        let next: i64 = match style {
            SeekFrom::Start(p) => p as i64,
            SeekFrom::Current(d) => self.pos as i64 + d,
            SeekFrom::End(d) => self.len as i64 + d,
        };
        if next < 0 || next as u64 > self.len {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "seek out of payload bounds"));
        }
        self.pos = next as u64;
        self.inner.seek(SeekFrom::Start(self.start + self.pos))?;
        Ok(self.pos)
    }
}

fn expand_default_dir() -> PathBuf {
    let base = std::env::var("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from(r"C:\Questa"));
    base.join("Questa")
}

/// Electron names the data folder after "name" in apps/desktop/package.json, not after the product
const USER_DATA_DIR: &str = r"@khatma\desktop";

fn expand_appdata_dir() -> Option<PathBuf> {
    std::env::var("APPDATA").ok().map(|b| PathBuf::from(b).join(USER_DATA_DIR))
}

fn norm_win_path(p: &Path) -> String {
    let raw = fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
    raw.to_string_lossy()
        .trim_start_matches(r"\\?\")
        .trim_end_matches(['\\', '/'])
        .replace('/', "\\")
        .to_lowercase()
}

fn read_saved_prefs(install_dir: Option<&Path>) -> SavedPrefs {
    let mut out = SavedPrefs::default();
    let Some(dir) = install_dir else {
        return out;
    };
    if let Ok(raw) = fs::read_to_string(dir.join("installer_prefs.json")) {
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) {
            out.installed_version = v
                .get("installedVersion")
                .and_then(|x| x.as_str())
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());
            out.language = v
                .get("language")
                .and_then(|x| x.as_str())
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());
            out.desktop_shortcut = v.get("desktopShortcut").and_then(|x| x.as_bool());
            out.start_menu_shortcut = v.get("startMenuShortcut").and_then(|x| x.as_bool());
            out.launch_startup = v.get("launchStartup").and_then(|x| x.as_bool());
        }
    }
    out
}

fn read_installed_version(install_dir: Option<&Path>) -> Option<String> {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    if let Ok(key) = hkcu.open_subkey(UNINSTALL_REG_PATH) {
        if let Ok(ver) = key.get_value::<String, _>("DisplayVersion") {
            let trimmed = ver.trim().to_string();
            if !trimmed.is_empty() {
                return Some(trimmed);
            }
        }
    }
    read_saved_prefs(install_dir).installed_version
}

fn is_overlapping_appdata_dir(dest: &Path, appdata: &Path) -> bool {
    let d = norm_win_path(dest);
    let ad = norm_win_path(appdata);
    if d.is_empty() || ad.is_empty() {
        return false;
    }
    d == ad || d.starts_with(&(ad.clone() + "\\")) || ad.starts_with(&(d + "\\"))
}

fn is_safe_questa_install_dir(dir: &Path) -> bool {
    if !dir.exists() || !dir.is_dir() {
        return false;
    }
    let norm = norm_win_path(dir);
    if norm.len() <= 3 {
        return false;
    }
    // Never touch user data or system/profile roots
    if let Some(appdata) = expand_appdata_dir() {
        if is_overlapping_appdata_dir(dir, &appdata) {
            return false;
        }
    }
    for env_k in ["USERPROFILE", "LOCALAPPDATA", "APPDATA", "PROGRAMFILES", "PROGRAMFILES(X86)", "WINDIR"] {
        if let Ok(v) = std::env::var(env_k) {
            if norm == norm_win_path(Path::new(&v)) {
                return false;
            }
        }
    }
    // Must contain a Questa program marker and never user-data files (questa.db / secrets.bin).
    // resources\app.asar is no marker: every Electron app has one.
    let has_marker = ["Questa.exe", "Khatma.exe", "Uninstall-Questa.cmd"]
        .iter()
        .any(|name| dir.join(name).is_file());
    (has_marker || has_only_program_entries(dir))
        && !dir.join("questa.db").is_file()
        && !dir.join("secrets.bin").is_file()
}

fn is_program_entry(name: &str) -> bool {
    PROGRAM_DIRS
        .iter()
        .chain(PROGRAM_FILES)
        .chain(&[STAGING_DIR, OLD_DIR])
        .any(|known| known.eq_ignore_ascii_case(name))
}

/// True for what a cancelled or broken install left behind
fn has_only_program_entries(dir: &Path) -> bool {
    let names: Vec<String> = fs::read_dir(dir)
        .map(|rd| rd.flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect())
        .unwrap_or_default();
    !names.is_empty() && names.iter().all(|n| is_program_entry(n))
}

/// The folder Questa really goes into. A folder that holds other things gets a "Questa" subfolder.
fn resolve_install_dir(typed: &str) -> Result<PathBuf, String> {
    let typed = typed.trim().trim_matches('"');
    let dir = if typed.is_empty() || typed.contains("%LOCALAPPDATA%") {
        expand_default_dir()
    } else {
        PathBuf::from(typed)
    };
    let climbs = dir.components().any(|c| matches!(c, std::path::Component::ParentDir));
    if !dir.is_absolute() || climbs {
        return Err(format!("Please enter a full folder path, for example D:\\Questa (got: {typed})"));
    }
    let free_to_use = |d: &Path| {
        d.parent().is_some()
            && (!d.exists()
                || is_safe_questa_install_dir(d)
                || fs::read_dir(d).map(|mut rd| rd.next().is_none()).unwrap_or(false))
    };
    if free_to_use(&dir) {
        return Ok(dir);
    }
    let sub = dir.join("Questa");
    if free_to_use(&sub) {
        return Ok(sub);
    }
    Err(format!("{} already holds other files. Please choose another folder.", sub.display()))
}

fn detect_existing_install_dir() -> Option<PathBuf> {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    if let Ok(key) = hkcu.open_subkey(UNINSTALL_REG_PATH) {
        if let Ok(loc) = key.get_value::<String, _>("InstallLocation") {
            let p = PathBuf::from(loc.trim());
            if !loc.trim().is_empty() && p.exists() && is_safe_questa_install_dir(&p) {
                return Some(p);
            }
        }
    }
    if let Ok(uninst) = hkcu.open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Uninstall") {
        for name in uninst.enum_keys().flatten() {
            if let Ok(sub) = uninst.open_subkey(&name) {
                let dn: String = sub.get_value("DisplayName").unwrap_or_default();
                let low = dn.to_lowercase();
                if low.contains("questa") || low.contains("كويستا") {
                    if let Ok(loc) = sub.get_value::<String, _>("InstallLocation") {
                        let p = PathBuf::from(loc.trim());
                        if !loc.trim().is_empty() && p.exists() && is_safe_questa_install_dir(&p) {
                            return Some(p);
                        }
                    }
                }
            }
        }
    }
    let def = expand_default_dir();
    if is_safe_questa_install_dir(&def) {
        return Some(def);
    }
    None
}

fn remove_dir_with_retry(dir: &Path) -> io::Result<()> {
    let mut last_err = None;
    for attempt in 0..4 {
        match fs::remove_dir_all(dir) {
            Ok(()) => return Ok(()),
            Err(e) => {
                last_err = Some(e);
                if attempt < 3 {
                    std::thread::sleep(std::time::Duration::from_millis(250));
                }
            }
        }
    }
    Err(last_err.unwrap_or_else(|| io::Error::other("remove_dir_all failed")))
}

fn rename_with_retry(from: &Path, to: &Path) -> io::Result<()> {
    // Virus scanners and a closing app hold files for a moment
    for _ in 0..8 {
        if fs::rename(from, to).is_ok() {
            return Ok(());
        }
        std::thread::sleep(std::time::Duration::from_millis(250));
    }
    fs::rename(from, to)
}

/// Swaps the new files in. If any step fails, the previous version is put back as it was.
fn swap_in_new_version(dest: &Path) -> Result<(), String> {
    let staging = dest.join(STAGING_DIR);
    let old = dest.join(OLD_DIR);
    if old.exists() {
        remove_dir_with_retry(&old).map_err(|e| format!("Failed removing {}: {e}", old.display()))?;
    }
    fs::create_dir(&old).map_err(|e| format!("Failed creating {}: {e}", old.display()))?;

    let mut moved: Vec<(PathBuf, PathBuf)> = Vec::new();
    let mut swap = || -> Result<(), String> {
        let mut move_entry = |from: PathBuf, to: PathBuf| {
            rename_with_retry(&from, &to).map_err(|e| format!("Failed replacing {}: {e}", from.display()))?;
            moved.push((from, to));
            Ok::<(), String>(())
        };
        let list = |dir: &Path| -> Result<Vec<std::ffi::OsString>, String> {
            fs::read_dir(dir)
                .and_then(|rd| rd.map(|e| e.map(|e| e.file_name())).collect())
                .map_err(|e| format!("Failed reading {}: {e}", dir.display()))
        };
        let fresh = list(&staging)?;
        for name in list(dest)? {
            let text = name.to_string_lossy();
            let ours = PROGRAM_DIRS.iter().chain(PROGRAM_FILES).any(|k| k.eq_ignore_ascii_case(&text));
            if ours || fresh.contains(&name) {
                move_entry(dest.join(&name), old.join(&name))?;
            }
        }
        for name in fresh {
            move_entry(staging.join(&name), dest.join(&name))?;
        }
        Ok(())
    };
    if let Err(e) = swap() {
        for (from, to) in moved.iter().rev() {
            let _ = rename_with_retry(to, from);
        }
        let _ = fs::remove_dir(&old); // only when empty: never drops a file that could not go back
        return Err(e);
    }
    let _ = fs::remove_dir(&staging);
    let _ = remove_dir_with_retry(&old);
    Ok(())
}

/// Removes Questa's own files, and the folder too if nothing else is in it
fn remove_program_files(dir: &Path) {
    for name in PROGRAM_DIRS.iter().chain(&[STAGING_DIR, OLD_DIR]) {
        let p = dir.join(name);
        if p.is_dir() {
            let _ = remove_dir_with_retry(&p);
        }
    }
    for name in PROGRAM_FILES {
        let _ = fs::remove_file(dir.join(name));
    }
    let _ = fs::remove_dir(dir);
}

/// Unpacks next to the installed version and swaps at the end. Until then cancelling, a full disk or
/// a damaged download leaves the installed version untouched. Returns None when cancelled.
fn install_files<F: FnMut(ProgressPayload)>(
    exe_path: &Path,
    dest: &Path,
    cancel: &AtomicBool,
    before_swap: impl FnOnce(),
    on_progress: F,
) -> Result<Option<usize>, String> {
    let staging = dest.join(STAGING_DIR);
    if staging.exists() {
        remove_dir_with_retry(&staging).map_err(|e| format!("Failed removing {}: {e}", staging.display()))?;
    }
    fs::create_dir_all(&staging).map_err(|e| format!("Failed creating destination folder: {e}"))?;

    let mut result = extract_sfx_payload(exe_path, &staging, cancel, on_progress);
    if matches!(result, Ok(Some(_)))
        && !(staging.join("Questa.exe").is_file() && staging.join("resources").join("app.asar").is_file())
    {
        result = Err("Extracted payload is missing Questa.exe or app.asar".to_string());
    }
    if matches!(result, Ok(Some(_))) {
        before_swap();
        if let Err(e) = swap_in_new_version(dest) {
            result = Err(e);
        }
    }
    if !matches!(result, Ok(Some(_))) {
        let _ = remove_dir_with_retry(&staging);
        let _ = fs::remove_dir(dest); // only when empty
    }
    result
}

fn cleanup_user_data_for_clean_install(appdata_questa: &Path) -> Result<(), String> {
    if !appdata_questa.exists() {
        return Ok(());
    }
    if !appdata_questa.is_dir() {
        return Err("Clean install target is not a directory".to_string());
    }
    let norm = norm_win_path(appdata_questa);
    if norm.len() <= 3 {
        return Err("Refusing to remove drive root during clean install".to_string());
    }
    if !appdata_questa.ends_with(USER_DATA_DIR) {
        return Err(format!(
            "Refusing to wipe non-Questa directory during clean install: {}",
            appdata_questa.display()
        ));
    }
    for env_k in ["USERPROFILE", "LOCALAPPDATA", "APPDATA", "PROGRAMFILES", "PROGRAMFILES(X86)", "WINDIR"] {
        if let Ok(v) = std::env::var(env_k) {
            if norm == norm_win_path(Path::new(&v)) {
                return Err(format!("Refusing to wipe protected system/profile directory: {env_k}"));
            }
        }
    }
    remove_dir_with_retry(appdata_questa)
        .map_err(|e| format!("Failed wiping user data directory {}: {e}", appdata_questa.display()))
}

/// Other products are called Questa too (Siemens Questa Sim), so the name alone proves nothing
fn is_own_uninstall_entry(display: &str, publisher: &str) -> bool {
    let publisher = publisher.trim();
    display.to_lowercase().starts_with("questa")
        && (publisher.eq_ignore_ascii_case(PUBLISHER) || publisher.eq_ignore_ascii_case("Questa"))
}

fn cleanup_duplicate_uninstall_entries() {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let Ok(uninst) = hkcu.open_subkey_with_flags(
        r"Software\Microsoft\Windows\CurrentVersion\Uninstall",
        KEY_READ | KEY_WRITE,
    ) else {
        return;
    };
    let mut to_remove = Vec::new();
    for name in uninst.enum_keys().flatten() {
        if name.eq_ignore_ascii_case("Questa") {
            continue;
        }
        if let Ok(sub) = uninst.open_subkey(&name) {
            let display: String = sub.get_value("DisplayName").unwrap_or_default();
            let publisher: String = sub.get_value("Publisher").unwrap_or_default();
            if is_own_uninstall_entry(&display, &publisher) {
                to_remove.push(name);
            }
        }
    }
    for stale in to_remove {
        let _ = uninst.delete_subkey_all(&stale);
    }
}

fn free_disk_mb(path: &Path) -> u64 {
    // The folder may not exist yet: ask about its closest parent that does. No such drive means 0.
    let Some(probe) = path.ancestors().find(|p| p.is_absolute() && p.exists()) else {
        return 0;
    };
    let mut wide: Vec<u16> = probe.to_string_lossy().encode_utf16().collect();
    wide.push(0);
    let mut avail: u64 = 0;
    let mut total: u64 = 0;
    let mut free: u64 = 0;
    let ok = unsafe { GetDiskFreeSpaceExW(wide.as_ptr(), &mut avail, &mut total, &mut free) };
    if ok != 0 {
        avail / (1024 * 1024)
    } else {
        0
    }
}

fn detect_sfx_bounds(exe_path: &Path) -> Option<(u64, u64)> {
    let mut f = File::open(exe_path).ok()?;
    let file_len = f.metadata().ok()?.len();
    if file_len < 24 {
        return None;
    }
    f.seek(SeekFrom::End(-24)).ok()?;
    let mut tail = [0u8; 24];
    f.read_exact(&mut tail).ok()?;
    if &tail[16..24] != SFX_MAGIC {
        return None;
    }
    let offset = u64::from_le_bytes(tail[0..8].try_into().ok()?);
    let len = u64::from_le_bytes(tail[8..16].try_into().ok()?);
    let expected_end = offset.checked_add(len).and_then(|v| v.checked_add(24))?;
    if expected_end != file_len || len < 22 {
        return None;
    }
    Some((offset, len))
}

/// Asks a running Questa to quit (it saves the play session it is counting), and ends it by force only
/// after 5 seconds. Compares full paths, so another program called Questa.exe is left alone.
const STOP_SCRIPT: &str = "$p = $env:QUESTA_DIR.TrimEnd('\\') + '\\'; function Find-Questa { Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -in @(($p + 'Questa.exe'), ($p + 'Khatma.exe')) } }; if ($env:QUESTA_CAN_QUIT -and (Find-Questa)) { Start-Process -FilePath ($p + 'Questa.exe') -ArgumentList '--quit'; for ($i = 0; $i -lt 20 -and (Find-Questa); $i++) { Start-Sleep -Milliseconds 250 } }; Find-Questa | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; Write-Output 'STOPPED' }";

/// 1.0.0 does not know --quit and would open a second window instead
fn understands_quit(dir: &Path) -> bool {
    read_saved_prefs(Some(dir)).installed_version.is_some_and(|v| v != "1.0.0")
}

/// Stops the Questa.exe / Khatma.exe of these folders, and nothing else
fn stop_running_questa_processes(dirs: &[&Path]) {
    let mut stopped_any = false;
    for dir in dirs {
        let mut stop = powershell(STOP_SCRIPT);
        stop.env("QUESTA_DIR", dir);
        if understands_quit(dir) {
            stop.env("QUESTA_CAN_QUIT", "1");
        }
        if let Ok(out) = stop.output() {
            stopped_any |= String::from_utf8_lossy(&out.stdout).contains("STOPPED");
        }
    }
    if stopped_any {
        std::thread::sleep(std::time::Duration::from_millis(350));
    }
}

fn extract_sfx_payload<F>(
    exe_path: &Path,
    dest: &Path,
    cancel: &AtomicBool,
    mut on_progress: F,
) -> Result<Option<usize>, String>
where
    F: FnMut(ProgressPayload),
{
    let (offset, len) = detect_sfx_bounds(exe_path)
        .ok_or_else(|| "Installer payload header missing or corrupt".to_string())?;
    let file = File::open(exe_path).map_err(|e| format!("Failed opening installer executable: {e}"))?;
    let slice = SliceReader::new(file, offset, len)
        .map_err(|e| format!("Failed seeking installer payload: {e}"))?;
    let mut archive = ZipArchive::new(slice)
        .map_err(|e| format!("Failed reading embedded ZIP payload: {e}"))?;

    let start_time = Instant::now();
    let mut bytes_written: u64 = 0;
    let mut files_extracted: usize = 0;
    let total = archive.len();

    for i in 0..total {
        if cancel.load(Ordering::SeqCst) {
            return Ok(None);
        }
        let mut entry = archive
            .by_index(i)
            .map_err(|e| format!("Failed reading archive entry #{i}: {e}"))?;
        // ZIP-slip guard: rejects absolute paths, drive letters, and `..` traversal
        let Some(rel) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
            continue;
        };
        let out_path = dest.join(&rel);
        if !out_path.starts_with(dest) {
            continue;
        }
        if entry.is_dir() {
            fs::create_dir_all(&out_path)
                .map_err(|e| format!("Failed creating directory {}: {e}", out_path.display()))?;
        } else {
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent)
                    .map_err(|e| format!("Failed creating directory {}: {e}", parent.display()))?;
            }
            let mut out_f = File::create(&out_path)
                .map_err(|e| format!("Failed writing {}: {e}", out_path.display()))?;
            let copied = io::copy(&mut entry, &mut out_f)
                .map_err(|e| format!("Failed extracting {}: {e}", rel.display()))?;
            out_f
                .flush()
                .map_err(|e| format!("Failed flushing {}: {e}", out_path.display()))?;
            bytes_written += copied;
            files_extracted += 1;
        }
        if i % 3 == 0 || i + 1 == total {
            let pct = (((i + 1) * 90) / total.max(1)).min(90) as u8;
            let elapsed = start_time.elapsed().as_secs_f64().max(0.05);
            let speed = (bytes_written as f64 / (1024.0 * 1024.0)) / elapsed;
            let phase = if pct < 35 {
                "runtime"
            } else if pct < 75 {
                "bundle"
            } else {
                "assets"
            };
            on_progress(ProgressPayload {
                percent: pct,
                step_key: rel.to_string_lossy().to_string(),
                phase: phase.into(),
                status: if pct >= 90 { "done".into() } else { "working".into() },
                files_done: i + 1,
                files_total: total,
                speed_mb: speed,
                eta_sec: ((total.saturating_sub(i + 1)) as f64 * (elapsed / (i + 1) as f64)) as u64,
            });
        }
    }

    Ok(Some(files_extracted))
}

/// Uses the shell directly: the scripting object (WScript.Shell) loses letters outside the Windows code page,
/// for example an Arabic user name on an English Windows
fn create_shortcut(lnk_path: &Path, target_exe: &Path, working_dir: &Path) -> windows::core::Result<()> {
    if let Some(parent) = lnk_path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
        link.SetPath(&HSTRING::from(target_exe))?;
        link.SetWorkingDirectory(&HSTRING::from(working_dir))?;
        link.SetIconLocation(&HSTRING::from(target_exe), 0)?;
        link.SetDescription(&HSTRING::from("Questa — Steam Completion Scheduler & Profile Hub"))?;
        link.cast::<IPersistFile>()?.Save(&HSTRING::from(lnk_path), true)
    }
}

/// The part of the uninstaller that deletes files. It deletes Questa's own names, and the folder only
/// if it is empty afterwards. The last line ends the script before deleting it.
fn uninstall_file_lines() -> String {
    let dirs = [PROGRAM_DIRS, &[STAGING_DIR, OLD_DIR]].concat().join(" ");
    let files: Vec<&str> = PROGRAM_FILES.iter().copied().filter(|f| *f != "Uninstall-Questa.cmd").collect();
    format!(
        "for %%D in ({dirs}) do rmdir /S /Q \"%QUESTA_DIR%%%D\" >nul 2>&1\r\nfor %%F in ({}) do del /F /Q \"%QUESTA_DIR%%%F\" >nul 2>&1\r\n(goto) 2>nul & del /F /Q \"%~f0\" & rmdir \"%QUESTA_DIR%\" 2>nul\r\n",
        files.join(" ")
    )
}

/// Plain ASCII on purpose. cmd reads a script in the old Windows code page, so an install path written
/// into it breaks for Arabic user names; %~dp0 gives the folder of the script instead.
fn build_uninstall_cmd() -> String {
    let ps = r#""%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -WindowStyle Hidden -Command"#;
    [
        "@echo off".to_string(),
        "setlocal DisableDelayedExpansion".to_string(),
        r#"set "QUESTA_DIR=%~dp0""#.to_string(),
        r#"cd /d "%TEMP%""#.to_string(),
        r#"set "QUESTA_CAN_QUIT=1""#.to_string(),
        format!("{ps} \"{STOP_SCRIPT}\" >nul 2>&1"),
        format!("{ps} \"Remove-Item -LiteralPath (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Questa.lnk') -Force\" >nul 2>&1"),
        r#"del /F /Q "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Questa.lnk" >nul 2>&1"#.to_string(),
        r#""%SystemRoot%\System32\reg.exe" delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\Questa" /f >nul 2>&1"#.to_string(),
        r#""%SystemRoot%\System32\reg.exe" delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v "Questa" /f >nul 2>&1"#.to_string(),
        uninstall_file_lines(),
    ]
    .join("\r\n")
}

fn starts_with_windows() -> bool {
    RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Run")
        .and_then(|run| run.get_value::<String, _>("Questa"))
        .is_ok()
}

#[tauri::command]
fn detect_environment() -> EnvInfo {
    let existing = detect_existing_install_dir();
    let dir = existing.clone().unwrap_or_else(expand_default_dir);
    let is_upgrade = existing.is_some();
    let saved = read_saved_prefs(existing.as_deref());
    let installed_version = if is_upgrade {
        read_installed_version(existing.as_deref()).or(saved.installed_version)
    } else {
        None
    };
    let has_user_data = expand_appdata_dir()
        .map(|ad| ad.join("questa.db").is_file() || ad.join("secrets.bin").is_file())
        .unwrap_or(false);
    EnvInfo {
        default_dir: dir.to_string_lossy().to_string(),
        is_upgrade,
        installed_version,
        target_version: TARGET_VERSION.to_string(),
        saved_language: saved.language,
        saved_desktop_shortcut: saved.desktop_shortcut,
        saved_start_menu_shortcut: saved.start_menu_shortcut,
        // On an upgrade the real entry counts, not what was chosen at the last setup
        saved_launch_startup: if is_upgrade { Some(starts_with_windows()) } else { saved.launch_startup },
        free_mb: free_disk_mb(&dir),
        has_user_data,
    }
}

#[tauri::command]
fn check_disk_space(path: String) -> u64 {
    free_disk_mb(Path::new(&path))
}

#[tauri::command]
fn pick_install_dir(initial: String) -> Option<String> {
    let script = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Windows.Forms; $d=New-Object System.Windows.Forms.FolderBrowserDialog; $d.SelectedPath=$env:QUESTA_DIR; if($d.ShowDialog() -eq 'OK'){ Write-Output $d.SelectedPath }";
    let out = powershell(script).env("QUESTA_DIR", initial).output().ok()?;
    let picked = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if picked.is_empty() {
        None
    } else {
        Some(picked)
    }
}

#[tauri::command]
fn cancel_install(state: State<'_, InstallerState>) {
    state.cancel();
}

#[tauri::command]
fn close_installer(app: AppHandle, window: tauri::WebviewWindow, state: State<'_, InstallerState>) {
    state.cancel();
    let _ = window.hide();
    // A run that is replacing files right now must finish or roll back first
    std::thread::spawn(move || {
        let _done = INSTALL_LOCK.lock();
        app.exit(0);
    });
}

fn append_error_log(log_path: &Path, message: &str) -> io::Result<()> {
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let mut f = OpenOptions::new().create(true).append(true).open(log_path)?;
    writeln!(f, "[{ts}] {}", message.trim())?;
    Ok(())
}

#[tauri::command]
fn log_setup_error(message: String) {
    let path = std::env::temp_dir().join("questa-setup-error.log");
    let _ = append_error_log(&path, &message);
}

#[tauri::command]
fn start_install(app: AppHandle, state: State<'_, InstallerState>, options: InstallOptions) -> Result<(), String> {
    let cancel = state.new_run();

    std::thread::spawn(move || {
        let _one_at_a_time = INSTALL_LOCK.lock();
        let emit_err = |msg: String| {
            log_setup_error(msg.clone());
            let _ = app.emit(
                "install-progress",
                ProgressPayload {
                    percent: 0,
                    step_key: msg,
                    phase: "runtime".into(),
                    status: "error".into(),
                    files_done: 0,
                    files_total: 0,
                    speed_mb: 0.0,
                    eta_sec: 0,
                },
            );
        };

        let dest = match resolve_install_dir(&options.dest_dir) {
            Ok(dir) => dir,
            Err(e) => {
                emit_err(e);
                return;
            }
        };
        if let Some(ad) = expand_appdata_dir() {
            if is_overlapping_appdata_dir(&dest, &ad) {
                let msg = if options.language == "ar" {
                    "لا يمكن التثبيت داخل مجلد بيانات البرنامج — اختر مجلداً آخر لحماية قاعدة بياناتك."
                } else {
                    "Cannot install inside the folder that holds your Questa data — please choose a different install folder."
                };
                emit_err(msg.to_string());
                return;
            }
        }
        let prev_dir =
            detect_existing_install_dir().filter(|prev| norm_win_path(prev) != norm_win_path(&dest));

        let exe_path = std::env::current_exe().unwrap_or_default();
        if detect_sfx_bounds(&exe_path).is_some() {
            let stop_old = || {
                let mut dirs = vec![dest.as_path()];
                dirs.extend(prev_dir.as_deref());
                stop_running_questa_processes(&dirs);
            };
            match install_files(&exe_path, &dest, &cancel, stop_old, |payload| {
                let _ = app.emit("install-progress", payload);
            }) {
                Ok(Some(_)) => {}
                Ok(None) => return,
                Err(e) => {
                    emit_err(e);
                    return;
                }
            }
            // The new version is in place: only now the old copy and, if asked for, the user data may go
            if let Some(prev) = &prev_dir {
                remove_program_files(prev);
            }
            if options.clean_install {
                if let Some(ad) = expand_appdata_dir() {
                    if let Err(e) = cleanup_user_data_for_clean_install(&ad) {
                        emit_err(e);
                        return;
                    }
                }
            }
        } else {
            // Dev preview mode (unpacked stub without appended SFX payload)
            for (idx, phase) in ["runtime", "bundle", "assets"].iter().enumerate() {
                if cancel.load(Ordering::SeqCst) {
                    return;
                }
                let pct = ((idx + 1) * 30) as u8;
                let _ = app.emit(
                    "install-progress",
                    ProgressPayload {
                        percent: pct,
                        step_key: format!("Installing {phase}..."),
                        phase: (*phase).into(),
                        status: "working".into(),
                        files_done: idx + 1,
                        files_total: 4,
                        speed_mb: 0.0,
                        eta_sec: 1,
                    },
                );
                std::thread::sleep(std::time::Duration::from_millis(160));
            }
            if cancel.load(Ordering::SeqCst) || fs::create_dir_all(&dest).is_err() {
                return;
            }
        }

        let prefs = serde_json::json!({
            "installedVersion": TARGET_VERSION,
            "language": options.language,
            "cleanInstall": options.clean_install,
            "desktopShortcut": options.desktop_shortcut,
            "startMenuShortcut": options.start_menu_shortcut,
            "launchStartup": options.launch_startup,
            "destDir": dest.to_string_lossy(),
        });
        let _ = fs::write(
            dest.join("installer_prefs.json"),
            serde_json::to_string_pretty(&prefs).unwrap_or_default(),
        );

        let uninst_cmd = dest.join("Uninstall-Questa.cmd");
        let _ = fs::write(&uninst_cmd, build_uninstall_cmd());

        let target_exe = dest.join("Questa.exe");
        // Asks Windows for the Desktop: with OneDrive backup it is not %USERPROFILE%\Desktop
        if let Ok(desktop) = app.path().desktop_dir() {
            let desktop_lnk = desktop.join("Questa.lnk");
            let _ = fs::remove_file(&desktop_lnk);
            if options.desktop_shortcut {
                if let Err(e) = create_shortcut(&desktop_lnk, &target_exe, &dest) {
                    log_setup_error(format!("Shortcut {}: {e}", desktop_lnk.display()));
                }
            }
        }
        if let Ok(ad) = std::env::var("APPDATA") {
            let start_lnk = PathBuf::from(ad).join(r"Microsoft\Windows\Start Menu\Programs\Questa.lnk");
            let _ = fs::remove_file(&start_lnk);
            if options.start_menu_shortcut {
                if let Err(e) = create_shortcut(&start_lnk, &target_exe, &dest) {
                    log_setup_error(format!("Shortcut {}: {e}", start_lnk.display()));
                }
            }
        }

        cleanup_duplicate_uninstall_entries();
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        if let Ok((key, _)) = hkcu.create_subkey(UNINSTALL_REG_PATH) {
            let _ = key.set_value("DisplayName", &"Questa (كويستا)");
            let _ = key.set_value("DisplayVersion", &TARGET_VERSION);
            let _ = key.set_value("Publisher", &PUBLISHER);
            let _ = key.set_value("InstallLocation", &dest.to_string_lossy().to_string());
            let _ = key.set_value("DisplayIcon", &target_exe.to_string_lossy().to_string());
            let _ = key.set_value("UninstallString", &format!("\"{}\"", uninst_cmd.to_string_lossy()));
            let _ = key.set_value("NoModify", &1u32);
            let _ = key.set_value("NoRepair", &0u32);
        }

        if let Ok((run_key, _)) = hkcu.create_subkey(r"Software\Microsoft\Windows\CurrentVersion\Run") {
            if options.launch_startup {
                let _ = run_key.set_value("Questa", &format!("\"{}\" --minimized", target_exe.to_string_lossy()));
            } else {
                let _ = run_key.delete_value("Questa");
            }
        }

        let _ = app.emit(
            "install-progress",
            ProgressPayload {
                percent: 100,
                step_key: dest.to_string_lossy().into_owned(),
                phase: "shortcuts".into(),
                status: "complete".into(),
                files_done: 1,
                files_total: 1,
                speed_mb: 0.0,
                eta_sec: 0,
            },
        );
    });

    Ok(())
}

#[tauri::command]
fn launch_installed_app(path: String) -> Result<(), String> {
    let dir = resolve_install_dir(&path)?;
    let exe = dir.join("Questa.exe");
    if !exe.is_file() {
        return Err("Questa.exe not found in target folder".into());
    }
    Command::new(exe)
        .current_dir(dir)
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

fn is_confined_to_temp_dir(path: &Path) -> bool {
    if path.as_os_str().is_empty()
        || path
            .components()
            .any(|c| matches!(c, std::path::Component::ParentDir))
    {
        return false;
    }
    let tmp = std::env::temp_dir();
    let tmp_norm = norm_win_path(&tmp);
    let mut existing = path.to_path_buf();
    let mut tail: Vec<std::ffi::OsString> = Vec::new();
    while !existing.exists() {
        let Some(name) = existing.file_name().map(|n| n.to_os_string()) else {
            break;
        };
        tail.push(name);
        let Some(parent) = existing.parent() else {
            break;
        };
        existing = parent.to_path_buf();
    }
    let mut resolved = if existing.exists() {
        PathBuf::from(norm_win_path(&existing))
    } else {
        path.to_path_buf()
    };
    for part in tail.into_iter().rev() {
        resolved.push(part);
    }
    norm_win_path(&resolved).starts_with(&(tmp_norm + "\\"))
}

fn run_sfx_selftest(dest: &Path, out_json: Option<&Path>) -> Result<serde_json::Value, String> {
    if !is_confined_to_temp_dir(dest) {
        return Err("sfx-selftest destination must be strictly inside %TEMP%".to_string());
    }
    if let Some(p) = out_json {
        if !is_confined_to_temp_dir(p) {
            return Err("sfx-selftest output path must be strictly inside %TEMP%".to_string());
        }
    }
    let is_upgrade = is_safe_questa_install_dir(dest);
    let prev_prefs = read_saved_prefs(Some(dest));
    let exe_path = std::env::current_exe().map_err(|e| format!("current_exe failed: {e}"))?;
    let cancel = AtomicBool::new(false);
    let extracted_files = install_files(&exe_path, dest, &cancel, || {}, |_| {})?.unwrap_or(0);

    let has_questa_exe = dest.join("Questa.exe").is_file();
    let has_app_asar = dest.join("resources").join("app.asar").is_file();
    if !has_questa_exe || !has_app_asar {
        return Err(format!(
            "Extracted payload incomplete (Questa.exe={has_questa_exe}, app.asar={has_app_asar})"
        ));
    }

    let preserved_language = prev_prefs.language.unwrap_or_else(|| "ar".to_string());
    let prefs = serde_json::json!({
        "installedVersion": TARGET_VERSION,
        "language": preserved_language,
        "desktopShortcut": prev_prefs.desktop_shortcut.unwrap_or(true),
        "startMenuShortcut": prev_prefs.start_menu_shortcut.unwrap_or(true),
        "launchStartup": prev_prefs.launch_startup.unwrap_or(false),
        "destDir": dest.to_string_lossy(),
    });
    fs::write(
        dest.join("installer_prefs.json"),
        serde_json::to_string_pretty(&prefs).unwrap_or_default(),
    )
    .map_err(|e| format!("Failed writing installer_prefs.json: {e}"))?;

    let uninst_cmd = dest.join("Uninstall-Questa.cmd");
    let _ = fs::write(&uninst_cmd, build_uninstall_cmd());

    let report = serde_json::json!({
        "ok": true,
        "isUpgrade": is_upgrade,
        "preservedLanguage": preserved_language,
        "extractedFiles": extracted_files,
        "hasQuestaExe": has_questa_exe,
        "hasAppAsar": has_app_asar,
        "targetVersion": TARGET_VERSION,
    });
    let json_target = out_json
        .map(PathBuf::from)
        .unwrap_or_else(|| dest.join("sfx-selftest-result.json"));
    if let Some(parent) = json_target.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let _ = fs::write(
        &json_target,
        serde_json::to_string_pretty(&report).unwrap_or_default(),
    );
    Ok(report)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let args: Vec<String> = std::env::args().collect();
    if let Some(pos) = args.iter().position(|a| a == "--sfx-selftest") {
        let dest = match args.get(pos + 1) {
            Some(s) if !s.trim().is_empty() => PathBuf::from(s.trim()),
            _ => std::env::temp_dir().join("questa-install-test"),
        };
        let out_json = args.get(pos + 2).map(|s| PathBuf::from(s.trim()));
        match run_sfx_selftest(&dest, out_json.as_deref()) {
            Ok(report) => {
                println!("{report}");
                std::process::exit(0);
            }
            Err(err) => {
                let fail = serde_json::json!({ "ok": false, "error": err });
                if let Some(ref p) = out_json {
                    if is_confined_to_temp_dir(p) {
                        if let Some(parent) = p.parent() {
                            let _ = fs::create_dir_all(parent);
                        }
                        let _ = fs::write(p, fail.to_string());
                    }
                }
                eprintln!("{fail}");
                std::process::exit(1);
            }
        }
    }

    tauri::Builder::default()
        .manage(InstallerState {
            cancel_flag: Mutex::new(Arc::new(AtomicBool::new(false))),
        })
        .setup(|app| {
            if let Some(win) = app.get_webview_window("main") {
                apply_native_dwm_frame(&win);
            }
            Ok(())
        })
        .on_page_load(|webview, payload| {
            if matches!(payload.event(), tauri::webview::PageLoadEvent::Finished) {
                let win = webview.window();
                let _ = win.show();
                let _ = win.set_focus();
            }
        })
        .invoke_handler(tauri::generate_handler![
            detect_environment,
            check_disk_space,
            pick_install_dir,
            cancel_install,
            close_installer,
            log_setup_error,
            start_install,
            launch_installed_app,
        ])
        .run(tauri::generate_context!())
        .expect("error running Questa Setup");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;
    use zip::write::SimpleFileOptions;
    use zip::ZipWriter;

    fn temp_test_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "questa_setup_test_{tag}_{}_{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn sfx_slice_extract_roundtrip() {
        let dir = temp_test_dir("roundtrip");
        let exe = dir.join("fake-setup.exe");
        let dest = dir.join("out");
        fs::create_dir_all(&dest).unwrap();

        let mut zip_bytes = Vec::new();
        {
            let mut zw = ZipWriter::new(Cursor::new(&mut zip_bytes));
            let opts = SimpleFileOptions::default();
            zw.start_file("Questa.exe", opts).unwrap();
            zw.write_all(b"MZ-QUESTA-TEST").unwrap();
            zw.start_file("resources/app.asar", opts).unwrap();
            zw.write_all(b"ASAR-PAYLOAD-QUESTA").unwrap();
            // Malicious ZIP-slip entry must be skipped safely
            zw.start_file("../escaped.txt", opts).unwrap();
            zw.write_all(b"SHOULD-NOT-WRITE").unwrap();
            zw.finish().unwrap();
        }

        let stub = b"FAKE-QUESTA-STUB";
        let mut blob = Vec::new();
        blob.extend_from_slice(stub);
        blob.extend_from_slice(&zip_bytes);
        blob.extend_from_slice(&(stub.len() as u64).to_le_bytes());
        blob.extend_from_slice(&(zip_bytes.len() as u64).to_le_bytes());
        blob.extend_from_slice(SFX_MAGIC);
        fs::write(&exe, blob).unwrap();

        let (off, len) = detect_sfx_bounds(&exe).expect("valid SFX trailer");
        assert_eq!(off, stub.len() as u64);
        assert_eq!(len, zip_bytes.len() as u64);

        let cancel = AtomicBool::new(false);
        let mut updates = Vec::new();
        let count = extract_sfx_payload(&exe, &dest, &cancel, |p| updates.push(p))
            .expect("roundtrip SFX extraction should succeed");
        assert_eq!(count, Some(2));
        assert!(!updates.is_empty());
        assert_eq!(fs::read(dest.join("Questa.exe")).unwrap(), b"MZ-QUESTA-TEST");
        assert_eq!(fs::read(dest.join("resources/app.asar")).unwrap(), b"ASAR-PAYLOAD-QUESTA");
        assert!(!dir.join("escaped.txt").exists(), "ZIP-slip entry must never escape dest");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn sfx_corrupt_zip_returns_error() {
        let dir = temp_test_dir("corrupt");
        let exe = dir.join("bad-setup.exe");
        let dest = dir.join("out");
        fs::create_dir_all(&dest).unwrap();

        let stub = b"STUB";
        let garbage = vec![0xAAu8; 64];
        let mut blob = Vec::new();
        blob.extend_from_slice(stub);
        blob.extend_from_slice(&garbage);
        blob.extend_from_slice(&(stub.len() as u64).to_le_bytes());
        blob.extend_from_slice(&(garbage.len() as u64).to_le_bytes());
        blob.extend_from_slice(SFX_MAGIC);
        fs::write(&exe, blob).unwrap();

        let cancel = AtomicBool::new(false);
        let err = extract_sfx_payload(&exe, &dest, &cancel, |_| {}).unwrap_err();
        assert!(err.contains("ZIP") || err.contains("header"), "unexpected error: {err}");

        let _ = fs::remove_dir_all(&dir);
    }

    /// A setup file whose payload holds these entries
    fn fake_setup(dir: &Path, entries: &[(&str, &[u8])]) -> PathBuf {
        let mut zip_bytes = Vec::new();
        let mut zw = ZipWriter::new(Cursor::new(&mut zip_bytes));
        for (name, data) in entries {
            zw.start_file(*name, SimpleFileOptions::default()).unwrap();
            zw.write_all(data).unwrap();
        }
        zw.finish().unwrap();
        let mut blob = b"STUB".to_vec();
        blob.extend_from_slice(&zip_bytes);
        blob.extend_from_slice(&4u64.to_le_bytes());
        blob.extend_from_slice(&(zip_bytes.len() as u64).to_le_bytes());
        blob.extend_from_slice(SFX_MAGIC);
        let exe = dir.join("setup.exe");
        fs::write(&exe, blob).unwrap();
        exe
    }

    const NEW_VERSION: &[(&str, &[u8])] =
        &[("Questa.exe", b"new"), ("new.dll", b"new"), ("resources/app.asar", b"new")];

    /// An installed 1.0.0 in a folder that also holds a file of the user
    fn old_version(dir: &Path) {
        fs::create_dir_all(dir.join("resources")).unwrap();
        for name in ["Questa.exe", "ffmpeg.dll", "resources/app.asar", "resources/stale.bin", "my-save.sav"] {
            fs::write(dir.join(name), b"old").unwrap();
        }
    }

    fn names(dir: &Path) -> Vec<String> {
        let mut out: Vec<String> =
            fs::read_dir(dir).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().into_owned()).collect();
        out.sort();
        out
    }

    #[test]
    fn upgrade_replaces_program_files_and_keeps_everything_else() {
        let root = temp_test_dir("upgrade");
        let dest = root.join("ألعابي & 100% ’q’");
        old_version(&dest);
        let setup = fake_setup(&root, NEW_VERSION);
        let mut stopped = false;
        let run = install_files(&setup, &dest, &AtomicBool::new(false), || stopped = true, |_| {});
        assert_eq!(run, Ok(Some(3)));
        assert!(stopped);
        assert_eq!(names(&dest), ["Questa.exe", "my-save.sav", "new.dll", "resources"]);
        assert_eq!(names(&dest.join("resources")), ["app.asar"]);
        assert_eq!(fs::read(dest.join("Questa.exe")).unwrap(), b"new");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn cancelled_or_damaged_setup_leaves_the_old_version_working() {
        let root = temp_test_dir("cancel");
        let dest = root.join("Questa");
        old_version(&dest);
        let before = names(&dest);
        let setup = fake_setup(&root, NEW_VERSION);

        let cancel = AtomicBool::new(false);
        let run = install_files(&setup, &dest, &cancel, || panic!("must not reach the swap"), |_| {
            cancel.store(true, Ordering::SeqCst)
        });
        assert_eq!(run, Ok(None));
        assert_eq!(names(&dest), before);

        let incomplete = fake_setup(&root, &[("Questa.exe", b"new")]);
        assert!(install_files(&incomplete, &dest, &AtomicBool::new(false), || {}, |_| {}).is_err());
        assert_eq!(names(&dest), before);
        assert_eq!(fs::read(dest.join("Questa.exe")).unwrap(), b"old");

        // Cancelling a first install leaves no folder behind
        let fresh = root.join("Fresh");
        assert_eq!(install_files(&setup, &fresh, &AtomicBool::new(true), || {}, |_| {}), Ok(None));
        assert!(!fresh.exists());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn file_in_use_rolls_the_upgrade_back() {
        use std::os::windows::fs::OpenOptionsExt;
        let root = temp_test_dir("locked");
        let dest = root.join("Questa");
        old_version(&dest);
        let before = names(&dest);
        let setup = fake_setup(&root, NEW_VERSION);
        let locked = OpenOptions::new().read(true).share_mode(1).open(dest.join("resources/app.asar")).unwrap();
        assert!(install_files(&setup, &dest, &AtomicBool::new(false), || {}, |_| {}).is_err());
        assert_eq!(names(&dest), before);
        drop(locked);
        assert_eq!(fs::read(dest.join("Questa.exe")).unwrap(), b"old");
        assert_eq!(names(&dest.join("resources")), ["app.asar", "stale.bin"]);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn moving_to_a_new_folder_removes_only_program_files_from_the_old_one() {
        let root = temp_test_dir("moved");
        let shared = root.join("Games");
        let own = root.join("Questa");
        old_version(&shared);
        old_version(&own);
        fs::remove_file(own.join("my-save.sav")).unwrap();
        remove_program_files(&shared);
        remove_program_files(&own);
        assert_eq!(names(&shared), ["my-save.sav"]);
        assert!(!own.exists());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn a_folder_with_other_files_gets_a_subfolder() {
        let root = temp_test_dir("resolve");
        let games = root.join("Games");
        // Another Electron app: it has resources\app.asar and its own dlls
        fs::create_dir_all(games.join("resources")).unwrap();
        fs::write(games.join("resources").join("app.asar"), b"other").unwrap();
        fs::write(games.join("Other.exe"), b"other").unwrap();
        assert!(!is_safe_questa_install_dir(&games));
        let resolve = |p: &Path| resolve_install_dir(&p.to_string_lossy());
        assert_eq!(resolve(&games), Ok(games.join("Questa")));

        old_version(&games.join("Questa"));
        assert_eq!(resolve(&games), Ok(games.join("Questa")));
        assert_eq!(resolve(&games.join("Questa")), Ok(games.join("Questa")));
        assert_eq!(resolve(&root.join("not there yet")), Ok(root.join("not there yet")));

        fs::remove_file(games.join("Questa").join("Questa.exe")).unwrap();
        assert!(resolve(&games).is_err(), "Games\\Questa now belongs to somebody else");
        for bad in ["Questa", r"..\Questa", r"C:Questa", r"C:\Games\..\Windows"] {
            assert!(resolve_install_dir(bad).is_err(), "{bad}");
        }
        assert_ne!(resolve_install_dir(r"C:\").unwrap(), PathBuf::from(r"C:\"));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn leftovers_of_a_broken_install_are_reused() {
        let root = temp_test_dir("leftover");
        let dir = root.join("Questa");
        fs::create_dir_all(dir.join("locales")).unwrap();
        fs::write(dir.join("ffmpeg.dll"), b"x").unwrap();
        assert_eq!(resolve_install_dir(&dir.to_string_lossy()), Ok(dir.clone()));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn only_our_own_uninstall_entries_are_replaced() {
        assert!(is_own_uninstall_entry("Questa 1.0.0", "Questa Contributors"));
        assert!(is_own_uninstall_entry("Questa (كويستا)", "Questa Contributors"));
        assert!(!is_own_uninstall_entry("Questa Sim-64 2025.1", "Siemens EDA"));
        assert!(!is_own_uninstall_entry("Questa", ""));
        assert!(!is_own_uninstall_entry("Photo Tool", "Questa Contributors"));
    }

    #[test]
    fn free_space_is_asked_for_the_right_drive() {
        let tmp = std::env::temp_dir();
        assert!(free_disk_mb(&tmp.join("no").join("such").join("folder")) > 0);
        assert_eq!(free_disk_mb(Path::new("relative")), 0);
    }

    #[test]
    fn a_new_run_does_not_revive_a_cancelled_one() {
        let state = InstallerState { cancel_flag: Mutex::new(Arc::new(AtomicBool::new(false))) };
        let first = state.new_run();
        let second = state.new_run();
        assert!(first.load(Ordering::SeqCst));
        assert!(!second.load(Ordering::SeqCst));
        state.cancel();
        assert!(second.load(Ordering::SeqCst));
    }

    /// Runs only the lines that delete files, inside a temp folder. The registry and shortcut lines are not run.
    #[test]
    fn uninstaller_deletes_its_own_files_only() {
        let root = temp_test_dir("uninstall");
        for (folder, keeps) in [("سعد & 100% (x)", true), ("Own", false)] {
            let dir = root.join(folder);
            old_version(&dir);
            if !keeps {
                fs::remove_file(dir.join("my-save.sav")).unwrap();
            }
            let script = dir.join("Uninstall-Questa.cmd");
            let head = "@echo off\r\nsetlocal DisableDelayedExpansion\r\nset \"QUESTA_DIR=%~dp0\"\r\ncd /d \"%TEMP%\"\r\n";
            assert!(build_uninstall_cmd().starts_with(head));
            fs::write(&script, format!("{head}{}", uninstall_file_lines())).unwrap();
            Command::new(&script).creation_flags(CREATE_NO_WINDOW).output().unwrap();
            if keeps {
                assert_eq!(names(&dir), ["my-save.sav"]);
            } else {
                assert!(!dir.exists());
            }
        }
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn shortcut_works_for_any_folder_name() {
        let root = temp_test_dir("shortcut");
        let dir = root.join("سعد 日本 ’q’ & 100%");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("Questa.exe"), b"x").unwrap();
        let lnk = dir.join("Questa.lnk");
        create_shortcut(&lnk, &dir.join("Questa.exe"), &dir).unwrap();
        let raw = fs::read(&lnk).expect("shortcut was created");
        let wanted: Vec<u8> = "سعد 日本 ’q’ & 100%\\Questa.exe".encode_utf16().flat_map(|c| c.to_le_bytes()).collect();
        assert!(raw.windows(wanted.len()).any(|w| w == wanted), "the full path is stored in the shortcut");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn safe_guard_rejects_unrelated_directories() {
        let root = temp_test_dir("unrelated");
        let random_dir = root.join("MyDocuments");
        fs::create_dir_all(&random_dir).unwrap();
        fs::write(random_dir.join("notes.txt"), b"important").unwrap();
        assert!(!is_safe_questa_install_dir(&random_dir));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn target_version_matches_desktop_package_json() {
        assert!(!TARGET_VERSION.is_empty());
        let pkg_raw = fs::read_to_string(Path::new("../../apps/desktop/package.json")).unwrap();
        let pkg: serde_json::Value = serde_json::from_str(&pkg_raw).unwrap();
        assert_eq!(TARGET_VERSION, pkg["version"].as_str().unwrap());
        // A new name would move the user data and leave "Clean Install" pointing at the old folder
        assert_eq!(USER_DATA_DIR.replace('\\', "/"), pkg["name"].as_str().unwrap());
        assert!(pkg["productName"].is_null());
    }

    #[test]
    fn saved_prefs_round_trip() {
        let root = temp_test_dir("saved_prefs");
        fs::write(
            root.join("installer_prefs.json"),
            r#"{"installedVersion":"1.0.0","language":"en","desktopShortcut":false,"startMenuShortcut":true,"launchStartup":true}"#,
        )
        .unwrap();
        let p = read_saved_prefs(Some(&root));
        assert_eq!(p.installed_version.as_deref(), Some("1.0.0"));
        assert_eq!(p.language.as_deref(), Some("en"));
        assert_eq!(p.desktop_shortcut, Some(false));
        assert_eq!(p.start_menu_shortcut, Some(true));
        assert_eq!(p.launch_startup, Some(true));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn sfx_selftest_rejects_outside_temp_dir() {
        assert!(!is_confined_to_temp_dir(&expand_default_dir()));
        assert!(!is_confined_to_temp_dir(Path::new(r"C:\Windows\Questa")));
        assert!(!is_confined_to_temp_dir(&std::env::temp_dir().join(r"..\Questa")));
        assert!(is_confined_to_temp_dir(&std::env::temp_dir().join("questa-install-test")));
    }

    #[test]
    fn clean_install_removes_only_named_questa_user_data_dir() {
        let root = temp_test_dir("clean_userdata");
        let questa_appdata = root.join(USER_DATA_DIR);
        let other_dir = root.join("Questa");
        fs::create_dir_all(&questa_appdata).unwrap();
        fs::write(questa_appdata.join("questa.db"), b"db").unwrap();
        fs::create_dir_all(&other_dir).unwrap();
        fs::write(other_dir.join("keep.txt"), b"ok").unwrap();

        assert!(cleanup_user_data_for_clean_install(&other_dir).is_err());
        assert!(other_dir.join("keep.txt").is_file());

        cleanup_user_data_for_clean_install(&questa_appdata).unwrap();
        assert!(!questa_appdata.exists());
        let _ = fs::remove_dir_all(&root);
    }

    /// A stand-in for a running Questa: a copy of cmd.exe that waits for input
    fn fake_questa(dir: &Path) -> std::process::Child {
        fs::create_dir_all(dir).unwrap();
        let exe = dir.join("Questa.exe");
        fs::copy(Path::new(&std::env::var("SystemRoot").unwrap()).join(r"System32\cmd.exe"), &exe).unwrap();
        Command::new(exe)
            .args(["/d", "/c", "set /p x="])
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::null())
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .unwrap()
    }

    #[test]
    fn closes_only_the_questa_of_this_folder() {
        let root = temp_test_dir("stop_إيقاف");
        let ours = root.join("Questa");
        let mut running = fake_questa(&ours);
        let mut nested = fake_questa(&ours.join("tools"));
        let mut other = fake_questa(&root.join("Questa 2"));
        stop_running_questa_processes(&[&ours]);
        let survivors = (nested.try_wait().unwrap().is_none(), other.try_wait().unwrap().is_none());
        let _ = nested.kill();
        let _ = other.kill();
        let stopped = running.try_wait().unwrap().is_some();
        let _ = running.kill();
        for child in [&mut running, &mut nested, &mut other] {
            let _ = child.wait();
        }
        assert!(stopped);
        assert_eq!(survivors, (true, true));
        let _ = remove_dir_with_retry(&root);
    }

    #[test]
    fn asks_to_quit_only_versions_that_know_how() {
        let root = temp_test_dir("can_quit");
        assert!(!understands_quit(&root));
        fs::write(root.join("installer_prefs.json"), r#"{"installedVersion":"1.0.0"}"#).unwrap();
        assert!(!understands_quit(&root));
        fs::write(root.join("installer_prefs.json"), r#"{"installedVersion":"1.0.1"}"#).unwrap();
        assert!(understands_quit(&root));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn uninstall_script_cleans_shortcuts_and_hkcu_keys() {
        let script = build_uninstall_cmd();
        assert!(script.is_ascii());
        assert!(script.contains(r"HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\Questa"));
        assert!(script.contains(r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run"));
        assert!(script.contains("Questa.lnk"));
        assert!(script.contains("QUESTA_CAN_QUIT=1") && script.contains("'--quit'"));
        assert!(!script.contains("APPDATA%\\Questa") && !script.contains("@khatma"));
    }

    #[test]
    fn rejects_appdata_and_subdirs_as_dest_dir() {
        let appdata = Path::new(r"C:\Users\Demo\AppData\Roaming\Questa");
        assert!(is_overlapping_appdata_dir(appdata, appdata));
        assert!(is_overlapping_appdata_dir(
            Path::new(r"C:\Users\Demo\AppData\Roaming\Questa\bin"),
            appdata
        ));
        assert!(is_overlapping_appdata_dir(
            Path::new(r"C:\Users\Demo\AppData\Roaming"),
            appdata
        ));
        assert!(!is_overlapping_appdata_dir(
            Path::new(r"C:\Users\Demo\AppData\Local\Questa"),
            appdata
        ));
    }
}
