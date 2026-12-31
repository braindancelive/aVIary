# Modder Tab Expansion — Work Plan

Status: **planned, not started** (as of this commit). Everything below is decided; implementation is mechanical.
Branch: `modder-edition`, base `7f6f67f`.

## Goal
Shorten the develop → deploy → test cycle for modders, keeping every addition optional so upstream can cherry-pick without changing the ordinary player experience.

## Groundwork already in place
- **Modder sidebar** (`app/src/screens/Modder.tsx`, 96 lines): `useModder` hook — watch list in localStorage (`aviary.modder.watch.v1`), rotating polling of watched repos (one per 180 s), `check()` → `api.setPrereleases` → `invoke('modder_refresh')` → `api.catalog(false)` → `api.prefetchMod`.
- **Rollback path**: `engine.update` (engine.rs:1528) already handles newer *and* older versions via `plan_install` → transaction → `tx.commit`. One-click rollback = wiring existing `previous_version` command (lib.rs:719) to UI. No new backend.
- **Diagnostics**: `diagnostics` command (lib.rs:1553) builds versions + sources + last 40 log lines, redacted via `aviary_core::paths::redact`. Export = extend this.
- **Mod lists**: `mod_lists` / `save_list` / `switch_list` / `rename_list` / `delete_list` exist (lists.rs) — reuse for testing-vs-playing profiles.
- **Dev-folder groundwork**: `resolve_folder` (lib.rs:271) resolves a folder to `Vec<Detected>`; `add_install` adds a detected install.
- **VISE log**: `{exe}/vise.log` (confirmed live), `[INFO] message` line format. Per-mod logs (e.g. `contractor-dress.log`) sit next to the exe. VISE reads `vise.ini` for `plugins_dir`/`scripts_dir` (defaults `plugins`/`scripts`).
- **No new deps**: aviary-core already has `zip`, `reqwest` (blocking, net.rs:84), `chrono`, `walkdir`, `flate2`, `sha2`.

## Implementation steps

### 1. Core module — `crates/core/src/modder.rs` (new)
Register `pub mod modder;` in `crates/core/src/lib.rs` (module list ends `pub mod tx; pub mod validate;`). Contents:
- **VISE log reader**: tail/parse `{exe}/vise.log` (`[INFO]`/`[WARN]`/`[ERROR]` lines), optional filter by mod name; also read per-mod log files next to the exe.
- **Per-mod folder path**: resolve `{roots.mods}/{key}` (pattern from `open_mods_folder`, lib.rs:1155, which opens the whole `roots.mods` folder with `roots.exe` fallback).
- **GitHub download fallback**: blocking reqwest download of a repo zipball (`https://api.github.com/repos/{id}/zipball/{ref}` or release asset URL); unzip via existing `zip` crate. Needed because `open_link` only allows hosts in `aviary_core::trusted_web`.
- **Overlap/orphan detection**: scan `roots.mods`, flag two installed mods claiming the same file (see doc-comment warning in model.rs:229, cleanup test in library.rs:450) and installed mods not in the current list (orphans).
- **Diagnostics export**: extend/reuse `diagnostics` to write a full redacted report file for AI debugging.

### 2. Tauri commands — `app/src-tauri/src/lib.rs`
New commands following the `modder_refresh` (lib.rs:1334) pattern: async, clone app state, `blocking(move || ...)`. Add to the `generate_handler!` list (line 1840) **and** `app/src/api.ts` bindings (bindings live around lines 362–448, ~73 commands total).

Proposed commands:
- `modder_vise_log(mod: Option<String>, tail: usize)` — filtered VISE/per-mod log lines
- `modder_open_mod_folder(key: String)` — per-mod folder in explorer
- `modder_gh_download(repo: String, reference: String)` — fallback fetch+unzip into the library
- `modder_scan_mods()` — overlap/orphan report
- `modder_export_report()` — diagnostics export to file

### 3. Frontend — `app/src/screens/Modder.tsx` + `api.ts`
- **Dev Mode** on a watched mod (e.g. `braindancelive/vicebnb`): detect new test builds, download, back up previous version, offer to deploy when the game closes. Killer feature; builds on the existing watch polling + `previous_version` + `engine.update` shared path.
- **DEV badge** on watched mods: installed commit hash + build timestamp.
- **One-click rollback** button → `api.previousVersion`.
- **Per-mod force refresh** and **Open mods folder** buttons → new commands.
- Then High features: VISE log panel, auto-watch GitHub repos, linked dev folder, diagnostics export.
- Then Later: testing-vs-playing profiles (reuse lists), git branch selection.

## Constraints (from MODDER-TEST.md)
- No auto-deployment, no cache-limit bypass, no background process after exit.
- Don't copy credentials/saves/private log contents to GitHub.

## Context
- Fork: https://github.com/braindancelive/aVIary, branch `modder-edition`. Local: `M:\-- MODDING\aVIary`.
- Watched-mod example: ViceBnB (`braindancelive/vicebnb`).
- Key files: engine.rs (`Target` 67, `install` 1370, `update` 1528, `previous_version` 1588, `refresh_installed` 1279), paths.rs (`Roots` 61, `redact`, `data_home`, `local_app_data`), net.rs (blocking client, range resume), tx.rs (`rollback` 329), state.rs (`FileRecord`/`BackupRecord`), lists.rs.