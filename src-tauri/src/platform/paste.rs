use std::time::Duration;

use crate::core::models::{PasteCapability, PasteMode};

/// Inspect the current OS/display-server environment to report honest paste capability.
pub fn detect_paste_capability() -> PasteCapability {
    #[cfg(target_os = "linux")]
    {
        let wayland_env = std::env::var_os("WAYLAND_DISPLAY").is_some()
            || std::env::var("XDG_SESSION_TYPE")
                .map(|v| v.eq_ignore_ascii_case("wayland"))
                .unwrap_or(false);
        if wayland_env {
            return PasteCapability {
                mode: PasteMode::CopyOnly,
                platform: "linux-wayland".to_string(),
                reason: Some(
                    "Wayland blocks synthetic keystrokes. Items copy to clipboard; bind compositor hotkeys to `clipchord --toggle` or `--pop`."
                        .to_string(),
                ),
            };
        }
        if std::env::var_os("DISPLAY").is_some() {
            return PasteCapability {
                mode: PasteMode::AutoPaste,
                platform: "linux-x11".to_string(),
                reason: None,
            };
        }
        PasteCapability {
            mode: PasteMode::CopyOnly,
            platform: "linux-headless".to_string(),
            reason: Some("No X11 DISPLAY detected; running in Copy-Only mode.".to_string()),
        }
    }

    #[cfg(target_os = "macos")]
    {
        if macos_ax_trusted() {
            PasteCapability {
                mode: PasteMode::AutoPaste,
                platform: "macos".to_string(),
                reason: None,
            }
        } else {
            PasteCapability {
                mode: PasteMode::CopyOnly,
                platform: "macos".to_string(),
                reason: Some(
                    "Grant Accessibility permission to ClipChord in System Settings to enable Cmd+V auto-paste."
                        .to_string(),
                ),
            }
        }
    }

    #[cfg(windows)]
    {
        PasteCapability {
            mode: PasteMode::AutoPaste,
            platform: "windows".to_string(),
            reason: None,
        }
    }

    #[cfg(not(any(target_os = "linux", target_os = "macos", windows)))]
    {
        PasteCapability {
            mode: PasteMode::CopyOnly,
            platform: std::env::consts::OS.to_string(),
            reason: Some("Synthetic auto-paste is not supported on this platform.".to_string()),
        }
    }
}

/// Wait for focus restoration / modifier release, then inject OS paste chord.
pub async fn inject_paste_keystroke(delay_ms: u64) -> Result<(), String> {
    tokio::time::sleep(Duration::from_millis(delay_ms)).await;

    #[cfg(target_os = "linux")]
    {
        inject_x11_ctrl_v()
    }

    #[cfg(target_os = "macos")]
    {
        inject_macos_cmd_v()
    }

    #[cfg(windows)]
    {
        inject_windows_ctrl_v()
    }

    #[cfg(not(any(target_os = "linux", target_os = "macos", windows)))]
    {
        Err("Auto-paste not available on this OS.".to_string())
    }
}

#[cfg(target_os = "linux")]
fn inject_x11_ctrl_v() -> Result<(), String> {
    use x11rb::connection::Connection;
    use x11rb::protocol::xproto::{ConnectionExt as XProtoExt, KEY_PRESS_EVENT, KEY_RELEASE_EVENT};
    use x11rb::protocol::xtest::ConnectionExt as XTestExt;

    const XK_CONTROL_L: u32 = 0xffe3;
    const XK_V: u32 = 0x0076;
    const XK_V_UPPER: u32 = 0x0056;

    let (conn, screen_num) =
        x11rb::connect(None).map_err(|e| format!("X11 connect failed: {e}"))?;
    let screen = &conn.setup().roots[screen_num];
    let root = screen.root;

    let min_code = conn.setup().min_keycode;
    let max_code = conn.setup().max_keycode;
    let count = max_code.saturating_sub(min_code).saturating_add(1);
    let mapping = conn
        .get_keyboard_mapping(min_code, count)
        .map_err(|e| format!("X11 keyboard mapping request failed: {e}"))?
        .reply()
        .map_err(|e| format!("X11 keyboard mapping reply failed: {e}"))?;

    let per = mapping.keysyms_per_keycode as usize;
    let mut ctrl_code = None;
    let mut v_code = None;

    for idx in 0..count as usize {
        let code = min_code + idx as u8;
        let slice = &mapping.keysyms[idx * per..(idx + 1) * per];
        if ctrl_code.is_none() && slice.contains(&XK_CONTROL_L) {
            ctrl_code = Some(code);
        }
        if v_code.is_none() && (slice.contains(&XK_V) || slice.contains(&XK_V_UPPER)) {
            v_code = Some(code);
        }
    }

    let ctrl = ctrl_code.ok_or_else(|| "Could not resolve Control_L keycode.".to_string())?;
    let v = v_code.ok_or_else(|| "Could not resolve 'v' keycode.".to_string())?;

    let seq = [
        (KEY_PRESS_EVENT, ctrl),
        (KEY_PRESS_EVENT, v),
        (KEY_RELEASE_EVENT, v),
        (KEY_RELEASE_EVENT, ctrl),
    ];
    for (event_type, keycode) in seq {
        conn.xtest_fake_input(event_type, keycode, x11rb::CURRENT_TIME, root, 0, 0, 0)
            .map_err(|e| format!("XTest fake_input failed: {e}"))?;
    }
    conn.flush()
        .map_err(|e| format!("X11 flush failed: {e}"))?;
    Ok(())
}

#[cfg(target_os = "macos")]
fn macos_ax_trusted() -> bool {
    #[link(name = "ApplicationServices", kind = "framework")]
    extern "C" {
        fn AXIsProcessTrusted() -> bool;
    }
    unsafe { AXIsProcessTrusted() }
}

#[cfg(target_os = "macos")]
fn inject_macos_cmd_v() -> Result<(), String> {
    use core_graphics::event::{CGEvent, CGEventFlags, CGEventTapLocation, CGKeyCode};
    use core_graphics::event_source::{CGEventSource, CGEventSourceStateID};

    if !macos_ax_trusted() {
        return Err("Accessibility permission not granted.".to_string());
    }

    const VK_ANSI_V: CGKeyCode = 9;
    let source = CGEventSource::new(CGEventSourceStateID::HIDSystemState)
        .map_err(|_| "Failed to create macOS CGEventSource.".to_string())?;

    let down = CGEvent::new_keyboard_event(source.clone(), VK_ANSI_V, true)
        .map_err(|_| "Failed to create Cmd+V keydown event.".to_string())?;
    down.set_flags(CGEventFlags::CGEventFlagCommand);
    down.post(CGEventTapLocation::HID);

    let up = CGEvent::new_keyboard_event(source, VK_ANSI_V, false)
        .map_err(|_| "Failed to create Cmd+V keyup event.".to_string())?;
    up.set_flags(CGEventFlags::CGEventFlagCommand);
    up.post(CGEventTapLocation::HID);
    Ok(())
}

#[cfg(windows)]
fn inject_windows_ctrl_v() -> Result<(), String> {
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, VK_CONTROL, VK_V,
    };

    fn key_input(vk: u16, flags: u32) -> INPUT {
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: vk,
                    wScan: 0,
                    dwFlags: flags,
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        }
    }

    let inputs = [
        key_input(VK_CONTROL, 0),
        key_input(VK_V, 0),
        key_input(VK_V, KEYEVENTF_KEYUP),
        key_input(VK_CONTROL, KEYEVENTF_KEYUP),
    ];

    let sent = unsafe {
        SendInput(
            inputs.len() as u32,
            inputs.as_ptr(),
            std::mem::size_of::<INPUT>() as i32,
        )
    };
    if sent != inputs.len() as u32 {
        return Err("Windows SendInput was blocked (target window may be elevated).".to_string());
    }
    Ok(())
}
