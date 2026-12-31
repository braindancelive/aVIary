# Proposed pull request

**Title** — Add Developer mode for individual script and plugin switches, release checks and diagnostics

**Target** — CrumbleCode/aVIary · main  
**Review build** — braindancelive/aVIary · modder-edition · 0032ca1  
**Base** — upstream v0.1.25 (eb2b83b)

## Description

When a mod includes a native plugin and several scripts, switching the entire mod off makes it difficult to isolate a crash. While testing GitHub builds, it can also be hard to tell whether a new release is available or the manager is showing cached results.

This change brings those tasks into a Modder view beneath Settings. It reuses the existing install, removal, rollback and confirmation flows. The Settings switch hides the view and stops future watch polls while retaining the watch list. The standalone fork defaults to enabled. I recommend defaulting to off for upstream.

### Installed mods

- Expand a mod to inspect its top-level plugins and scripts, grouped by type. Switch individual supported files without disabling the whole mod. Supporting files are grouped beneath their parent with a searchable list for large installations. Manual files are listed separately.
- Use the existing Add a mod dialog, GitHub links, file picker and drop handling. Reopen a linked local build for review. A link remembers a file path and does not monitor a directory.
- Open the containing folder, restore the previous version, use existing mod lists or remove with the standard confirmation and dependency warnings.
- Review overlapping file claims, conflicts and missing components. Unmanaged files are labelled separately and are never automatically deleted.

### Diagnostics

Debug filters recent VISE and matching log files beside the executable by mod name and component filenames. It shows warning and error candidates and existing repair findings. Results are local and do not establish which mod caused a crash. The raw log view is available for context.

Reads are limited to the last 256 KiB of vise.log and up to five matching logs, with up to 100 matching lines per file. Report export uses the existing redaction routine plus component and repair information. Review reports before sharing. No automatic uploads.

### Release watch

- Refresh a single enabled GitHub source without clearing every repository’s freshness marker. Stale data is not reported as a successful fresh check.
- Select test builds per repository. Watch is opt-in and checks one watched source every three minutes in rotation while the manager is open.
- Prefetch eligible updates through the existing library. Installation still requires user action. There is no service after exit or automatic deployment.
- Review a GitHub branch ZIP through the existing local import dialog. Downloads are limited to 128 MiB. Source archives may need compilation and receive no extra trust.

### Safety and limitations

Managed component switches use the engine's game-running guard, ownership checks, a hash comparison and a transaction. A switch moves the installed file to its .off location. The parent stays enabled. Shared claims, changed files, collisions and unsafe paths block a managed switch. Disabling a script can still break another script's dependencies.

Per-file choices can reset when the entire mod is re-enabled, reinstalled or updated. Stock aVIary may report individual disabled components as missing. Watch preferences use local storage. Developer mode stops future polling, not work already in progress. Disabling the view does not undo existing file switches or remove the engine's loose-script detection. Log matching may miss indirect failures or include unrelated lines.

### Review guide

1. crates/core/src/modder.rs and engine.rs — inventory, switching, repair and loose scripts.
2. crates/core/src/modder_debug.rs and app/src-tauri/src/lib.rs — log matching, file access, release refresh and source archives.
3. app/src/screens/Workbench.tsx, Modder.tsx and workbench.css — controls and release watch.
4. app/src/App.tsx and screens/Settings.tsx — navigation and preferences.
5. crates/core/tests/engine.rs — fake-install regression coverage.

Happy to split component switching, diagnostics and release watch into smaller changes if preferred.

### Verification

[Windows CI run](https://github.com/braindancelive/aVIary/actions/runs/52880555707) passed frontend tests, production frontend build, core tests and Windows release compilation. Core coverage includes component switching, running-game rejection, edited files and log alias matching. [Portable test build](https://github.com/braindancelive/aVIary/releases/tag/v0.1.25-modder.9.1). Interactive Windows testing is pending.

## Before submission — fork maintainer notes

Do not submit the fork packaging workflow, updater override, personal build script or fork planning notes upstream. Prepare a clean contribution branch from upstream main, default Developer mode off, check localisation and run upstream formatting, lint and CI. Confirm the test results below and attach screenshots only after reviewing them for private paths.

### Windows smoke checklist

- [ ] Start the portable build separately with stock aVIary closed. Confirm Settings → Developer mode hides and restores Modder. Restart in both states and check watch preferences persist.
- [ ] Verify Add a mod via repository link, file selection and drop. Check filtering and the plugin/script category headers.
- [ ] On a disposable test install, turn one script off. Verify its sibling plugin stays active, then restart and re-enable the script. Repeat with the plugin. Check edited files and running-game changes are blocked.
- [ ] Choose Remove and cancel. Confirm no file changes. Confirm removal only on a disposable mod. Check dependency warnings and rollback separately.
- [ ] Run Debug against a known error, an unrelated error and a missing log. Inspect report redaction locally.
- [ ] Compare Force refresh with GitHub. Verify offline feedback, watch staging, game exit and manual update confirmation. Check branch archive review.
- [ ] Capture Settings, expanded components, Debug and Release watch with personal paths removed.
