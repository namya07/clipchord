use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::de::DeserializeOwned;
use serde::Serialize;

use super::models::{AppSettings, PersistedDeck, MAX_HISTORY_LEN, MAX_QUEUE_LEN, SLOT_COUNT};

const DECK_FILE: &str = "deck.json";
const SETTINGS_FILE: &str = "settings.json";
static TMP_SEQ: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LoadOutcome<T> {
    pub value: T,
    pub recovered_backup: Option<String>,
}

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
    let seq = TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let tmp = dir.join(format!("{filename}.{}.{seq}.tmp", std::process::id()));
    let payload = serde_json::to_vec_pretty(value)
        .map_err(|e| format!("Failed to serialize {filename}: {e}"))?;

    let write_res = (|| -> Result<(), String> {
        let mut file =
            File::create(&tmp).map_err(|e| format!("Failed to create temp file: {e}"))?;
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
    })();

    if let Err(err) = write_res {
        let _ = fs::remove_file(&tmp);
        return Err(err);
    }

    #[cfg(unix)]
    {
        if let Ok(d) = File::open(dir) {
            let _ = d.sync_all();
        }
    }

    Ok(())
}

fn backup_corrupt_file(dir: &Path, filename: &str, path: &Path) -> Option<String> {
    let default_name = format!("{filename}.corrupt.bak");
    let candidate = dir.join(&default_name);
    let backup_name = if candidate.exists() {
        let ts = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        format!("{filename}.corrupt.{ts}.bak")
    } else {
        default_name
    };
    let backup_path = dir.join(&backup_name);
    fs::rename(path, backup_path).ok().map(|()| backup_name)
}

/// Explicitly migrate persisted deck payloads to schema version 2.
pub fn migrate_deck(mut deck: PersistedDeck) -> Result<PersistedDeck, String> {
    match deck.schema_version {
        1 => {
            deck.schema_version = 2;
            deck.slots.resize(SLOT_COUNT, None);
            deck.queue.truncate(MAX_QUEUE_LEN);
            deck.history.truncate(MAX_HISTORY_LEN);
            Ok(deck)
        }
        2 => {
            deck.slots.resize(SLOT_COUNT, None);
            deck.queue.truncate(MAX_QUEUE_LEN);
            deck.history.truncate(MAX_HISTORY_LEN);
            Ok(deck)
        }
        v => Err(format!("Unsupported deck schema version {v}")),
    }
}

fn read_json_with_recovery<T, F>(dir: &Path, filename: &str, transform: F) -> LoadOutcome<T>
where
    T: DeserializeOwned + Default,
    F: FnOnce(T) -> Result<T, String>,
{
    let path: PathBuf = dir.join(filename);
    let Ok(bytes) = fs::read(&path) else {
        return LoadOutcome {
            value: T::default(),
            recovered_backup: None,
        };
    };
    match serde_json::from_slice::<T>(&bytes)
        .and_then(|val| transform(val).map_err(|_| unreachable_serde_err()))
    {
        Ok(val) => LoadOutcome {
            value: val,
            recovered_backup: None,
        },
        Err(_) => {
            let backup_name = backup_corrupt_file(dir, filename, &path);
            LoadOutcome {
                value: T::default(),
                recovered_backup: backup_name,
            }
        }
    }
}

fn unreachable_serde_err() -> serde_json::Error {
    serde_json::from_str::<u8>("").expect_err("empty JSON must fail")
}

pub fn save_deck(dir: &Path, deck: &PersistedDeck) -> Result<(), String> {
    write_atomic_json(dir, DECK_FILE, deck)
}

pub fn load_deck_with_status(dir: &Path) -> LoadOutcome<PersistedDeck> {
    read_json_with_recovery(dir, DECK_FILE, migrate_deck)
}

pub fn load_deck(dir: &Path) -> PersistedDeck {
    load_deck_with_status(dir).value
}

pub fn save_settings(dir: &Path, settings: &AppSettings) -> Result<(), String> {
    write_atomic_json(dir, SETTINGS_FILE, settings)
}

pub fn load_settings_with_status(dir: &Path) -> LoadOutcome<AppSettings> {
    read_json_with_recovery(dir, SETTINGS_FILE, |s: AppSettings| Ok(s.sanitized()))
}

pub fn load_settings(dir: &Path) -> AppSettings {
    load_settings_with_status(dir).value
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::models::PersistedEntry;

    fn temp_dir(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!(
            "clipchord-test-{name}-{}-{}",
            std::process::id(),
            TMP_SEQ.fetch_add(1, Ordering::Relaxed)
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

        let loaded = load_deck_with_status(&dir);
        assert_eq!(loaded.value, deck);
        assert_eq!(loaded.recovered_backup, None);

        let settings = AppSettings::default();
        save_settings(&dir, &settings).unwrap();
        let loaded_settings = load_settings_with_status(&dir);
        assert_eq!(loaded_settings.value, settings);
        assert_eq!(loaded_settings.recovered_backup, None);

        let leftover_tmp = fs::read_dir(&dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .any(|e| e.file_name().to_string_lossy().ends_with(".tmp"));
        assert!(!leftover_tmp);

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = fs::metadata(dir.join(DECK_FILE))
                .unwrap()
                .permissions()
                .mode()
                & 0o777;
            assert_eq!(mode, 0o600);
        }

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn recovers_from_corrupt_json_by_backing_up() {
        let dir = temp_dir("corrupt");
        fs::write(dir.join(DECK_FILE), b"{not valid json").unwrap();

        let loaded = load_deck_with_status(&dir);
        assert_eq!(loaded.value.schema_version, 2);
        assert_eq!(
            loaded.recovered_backup.as_deref(),
            Some("deck.json.corrupt.bak")
        );
        assert!(dir.join("deck.json.corrupt.bak").exists());

        // Second corruption creates a timestamped backup instead of overwriting the first.
        fs::write(dir.join(DECK_FILE), b"{still broken").unwrap();
        let second = load_deck_with_status(&dir);
        assert!(second
            .recovered_backup
            .as_deref()
            .is_some_and(|n| n != "deck.json.corrupt.bak" && n.ends_with(".bak")));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn migrates_v1_deck_to_v2_and_rejects_future_schema() {
        let v1_json = serde_json::json!({
            "schemaVersion": 1,
            "slots": [
                {
                    "content": "echo hi",
                    "locked": false,
                    "manualOverride": false,
                    "createdAtMs": 100
                }
            ],
            "queue": []
        });
        let dir = temp_dir("migrate");
        fs::write(dir.join(DECK_FILE), serde_json::to_vec(&v1_json).unwrap()).unwrap();
        let migrated = load_deck_with_status(&dir);
        assert_eq!(migrated.recovered_backup, None);
        assert_eq!(migrated.value.schema_version, 2);
        assert_eq!(migrated.value.slots.len(), SLOT_COUNT);
        assert_eq!(migrated.value.slots[0].as_ref().unwrap().content, "echo hi");

        let future_json = serde_json::json!({
            "schemaVersion": 99,
            "slots": [],
            "queue": [],
            "history": []
        });
        fs::write(
            dir.join(DECK_FILE),
            serde_json::to_vec(&future_json).unwrap(),
        )
        .unwrap();
        let recovered = load_deck_with_status(&dir);
        assert!(recovered.recovered_backup.is_some());
        assert_eq!(recovered.value.schema_version, 2);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn save_returns_error_when_config_path_is_a_file() {
        let base = temp_dir("file-target");
        let not_a_dir = base.join("blocker");
        fs::write(&not_a_dir, b"occupied").unwrap();

        let err = save_deck(&not_a_dir, &PersistedDeck::default()).unwrap_err();
        assert!(err.contains("Failed"));

        let _ = fs::remove_dir_all(&base);
    }
}
