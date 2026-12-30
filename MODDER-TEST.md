# Modder Edition handoff

Branch modder-edition, based on upstream v0.1.25. Build-Modder.cmd uses Windows x64, Node 24, MSVC and Rust. It leaves the game and manager profile alone. CI builds portable prereleases.

For a separate test profile set AVIARY_HOME to a fresh directory before launching. Use a disposable game folder for installation tests. Do not copy credentials, saves or private log contents to GitHub.

1. Add braindancelive/vicebnb through My mods. Check it appears under Modder immediately below Settings.
2. Enable Test builds. Force refresh should show v0.5.0-test.4.1 or later. Compare GitHub's release page. Only the selected release cache marker should change.
3. Enable Watch, navigate away, and check again after three minutes. A pinned build should not be staged. For an eligible update verify prefetch leaves installed files unchanged.
4. Disconnect and refresh. An offline cache must not get a fresh timestamp. Reconnect and verify recovery.
5. Review versions, install with game closed and check rollback. Restart manager to verify watch selection persists. Check disabled sources drop out.

Report build tag, selected source, installed and offered versions, result and any error. No auto-deployment, cache-limit bypass or background process after exit.
