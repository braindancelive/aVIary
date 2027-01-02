## 0.1.29 · Mod Settings rebuilt from 0.1.27

**0.1.28 is deprecated. Skip that build.** Its settings implementation has been removed. Keep backups when changing builds. Installing this version does not reverse previous changes to mod files.

Open Modder → Mod Settings → Installed Mods. Search by mod, action or key. Select a mod for settings, controls, source diagnostics and manual configuration. Keyboard & conflicts retains the keyboard overview.

Explicit true/false settings and recognized key assignments can be changed individually. Press a single key or use the selector. Review conflicts before saving. Close the game first. Each save creates a backup. Undo last save is available during the current panel session and refuses to replace subsequent external changes.

Homestead support is restricted to named menu/open/toggle/Homestead key rows in homestead-settings.tsv. Unknown positional data and scripts stay read-only. Check the profile before editing. Detection includes targeted LARP and ViceCam paths. Coverage depends on file contents and location.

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