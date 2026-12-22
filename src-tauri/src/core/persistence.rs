use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};

use serde::de::DeserializeOwned;
use serde::Serialize;

use super::models::{AppSettings, PersistedDeck};

const DECK_FILE: &str = "deck.json";
const SETTINGS_FILE: &str = "settings.json";

fn ensure_secure_dir(dir: &Path) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|e| format!("Failed to create config dir: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(dir, fs::Permissions::from_mode(0o700));
    }
    Ok(())
}

fn write_atomic_json<T: Serialize>(dir: &Path, filename: &str, value: &T) -> Result<(), String> {
    ensure_secure_dir(dir)?;
    let target = dir.join(filename);
    let tmp = dir.join(format!("{filename}.tmp"));
    let payload = serde_json::to_vec_pretty(value)
        .map_err(|e| format!("Failed to serialize {filename}: {e}"))?;

    let mut file = File::create(&tmp).map_err(|e| format!("Failed to create temp file: {e}"))?;
    file.write_all(&payload)
        .map_err(|e| format!("Failed to write temp file: {e}"))?;
    file.sync_all()
        .map_err(|e| format!("Failed to sync temp file: {e}"))?;
    drop(file);

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&tmp, fs::Permissions::from_mode(0o600));
    }

    fs::rename(&tmp, &target).map_err(|e| format!("Failed to replace {filename}: {e}"))?;
    Ok(())
}

fn read_json_or_recover<T: DeserializeOwned + Default>(dir: &Path, filename: &str) -> T {
    let path: PathBuf = dir.join(filename);
    let Ok(bytes) = fs::read(&path) else {
        return T::default();
    };
    match serde_json::from_slice::<T>(&bytes) {
        Ok(val) => val,
        Err(_) => {
            let backup = dir.join(format!("{filename}.corrupt.bak"));
            let _ = fs::rename(&path, backup);
            T::default()
        }
    }
}

pub fn save_deck(dir: &Path, deck: &PersistedDeck) -> Result<(), String> {
    write_atomic_json(dir, DECK_FILE, deck)
}

pub fn load_deck(dir: &Path) -> PersistedDeck {
    read_json_or_recover::<PersistedDeck>(dir, DECK_FILE)
}

pub fn save_settings(dir: &Path, settings: &AppSettings) -> Result<(), String> {
    write_atomic_json(dir, SETTINGS_FILE, settings)
}

pub fn load_settings(dir: &Path) -> AppSettings {
    read_json_or_recover::<AppSettings>(dir, SETTINGS_FILE).sanitized()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::models::PersistedEntry;

    fn temp_dir(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!(
            "clipchord-test-{name}-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    #[test]
    fn roundtrips_deck_and_settings_atomically() {
        let dir = temp_dir("roundtrip");
        let mut deck = PersistedDeck::default();
        deck.slots[0] = Some(PersistedEntry {
            content: "SELECT 1;".to_string(),
            label: Some("SQL".to_string()),
            locked: true,
            manual_override: false,
            created_at_ms: 42,
        });
        save_deck(&dir, &deck).unwrap();

        let loaded = load_deck(&dir);
        assert_eq!(loaded, deck);

        let settings = AppSettings::default();
        save_settings(&dir, &settings).unwrap();
        assert_eq!(load_settings(&dir), settings);

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = fs::metadata(dir.join(DECK_FILE)).unwrap().permissions().mode() & 0o777;
            assert_eq!(mode, 0o600);
        }

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn recovers_from_corrupt_json_by_backing_up() {
        let dir = temp_dir("corrupt");
        fs::write(dir.join(DECK_FILE), b"{not valid json").unwrap();

        let loaded = load_deck(&dir);
        assert_eq!(loaded.schema_version, 2);
        assert!(dir.join(format!("{DECK_FILE}.corrupt.bak")).exists());

        let _ = fs::remove_dir_all(&dir);
    }
}
