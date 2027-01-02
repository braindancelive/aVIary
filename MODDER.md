## 0.1.32 · Background key discovery

Read-only discovery snapshots the installation, then releases the app locks before traversing files. Parsing runs in dedicated Web Workers. You can leave Mod Settings during discovery and return to the same job. Recently completed results are reused for one minute. Rescan refreshes the local scan. Writes still require the game guard, backup and verification.

Mod rows expand independently. Large binding and file lists load in batches. Search and conflict detection still use the full results.

## 0.1.31 · Key discovery

Mod Settings uses its own keybind rows. Expand one to see controls and files. Manage installation switches in Installed & logs. Other files lists unmatched sources. Version 0.1.28 remains deprecated.

Loading reserves half the progress range for local files and half for installed package checks. Local results work offline. For linked public GitHub projects, the desktop client checks tagged source archives for the installed version, with or without a v prefix. Tagged archives up to 12 MiB are cached locally. Only bounded text samples are inspected. No local file contents are uploaded. Documentation and example defaults are hints and do not count as active keys. Missing tags, unsupported code, custom profiles and compiled-only controls can leave gaps.

## 0.1.30 · Mod keybinds

**0.1.28 is deprecated. Skip that build.** Mod Settings was rebuilt from 0.1.27. Use 0.1.30 or later for the shared Installed & logs list.

Open Modder → Mod Settings. Expand a standard installed mod row to inspect or rebind its controls. The On/Off switch controls the whole mod as usual. The keyboard overview includes unmanaged input detections for conflict checks. General settings are excluded.

Press a single key or use the selector. Review conflicts before saving. Close the game first. Each save creates a backup. Undo last save works in the current panel session and refuses to replace subsequent external changes.

Homestead TSV support is limited to explicit named menu/open/toggle/Homestead key rows. Scripts and unknown profile data are never rewritten. Check the profile before editing.

## 0.1.27 · Browse and edit bindings

Select a key or expand a mod. Rebind supports named JSON settings alongside simple INI-style assignments and TrueKeys contexts. Open file loads the original in CodeMirror 6 at the matching value. Use Ctrl+F to search. Close the game before saving. JSON syntax is checked, but mod-specific settings still need testing. Code and disabled mods open read-only. Documented and catalogue defaults have no associated file. The scanner prioritizes input configurations and skips timing settings.

## 0.1.26 · Mod Settings

Open Modder → Mod Settings → Mod keybinds. Scans the active installation, mod inventory and supported local settings automatically. Use Rescan after an external edit. Select a key to inspect all detected uses, including TrueKeys contexts. Shared keys indicate possible overlaps. Registry claims and the Homestead H default are references.

Close the game before editing. Rebind moves a complete TrueKeys context row or a supported config value. The editor checks the file fingerprint and writes a timestamped backup beside the file. To revert, close the game and restore that backup. Native TrueKeys actions, compiled mods, JSON, save profiles and script references are read-only. A missing key is not proof that the key is free.

Direct GitHub preview • Windows x64

Force Refresh and Watch request release information directly from GitHub. On failure, the previous list remains visible. Watch stages the checked release locally. Installation still requires review. A staged download does not change the installed version.

Modder → Release watch identifies matching local and GitHub copies. Disable the active copy before enabling its counterpart. Existing duplicate installations remain untouched until you choose which one to disable.

ViceBnB now shows its cover, four screenshots, optional integrations and property sync roadmap on direct GitHub imports.

Settings → Developer mode hides Modder and pauses release polling without losing watch preferences. Enabled by default.

Expand a managed mod for the standard Remove confirmation or Debug. Debug checks the last 256 KiB of vise.log and up to five matching logs beside the game executable. It shows recent warnings and errors linked by name or file, plus repair findings. Results stay local. Unmanaged files have switches only.

Modder now uses the native mod list, switches, thumbnails, badges and Add a mod dialog. Drop a supported file on either view or add a GitHub repository from the header. Expand a row to inspect individual files.

aVIary Modder Edition 2 • unsigned portable Windows test build. Close stock aVIary and extract separately. Uses the same profile unless AVIARY_HOME is set. Back up your profile before trying.

Open Modder → Installed & logs. Expand an enabled mod to toggle individual top-level plugins and scripts. Close the game first. An individual switch moves a file to .off and leaves its parent enabled. Full mod re-enable, updates and reinstall can restore components. Stock aVIary may flag disabled components as missing. Shared claims and edited files are protected. Keep dependency files enabled unless you know what needs them.

Review unmanaged files, open installation folders, filter recent VISE logs, export a local report, review a linked local build or roll back through the normal confirmation flow. Use Release watch for GitHub checks, opt-in prefetch and branch ZIP review (128 MiB maximum). A source archive may require compilation. No automatic deployment. Watched updates offer installation after the game closes. The build timestamp shown is the release date supplied by GitHub. Desktop verification pending.