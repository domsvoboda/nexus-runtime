# Native cloud-save dialogs

The PlayFab compatibility layer tries an optional host GTK 4 panel before the existing Wine TaskDialog/MessageBox fallback. The panel separates progress into local/unfinished and cloud/completed cards, hides opaque identifiers behind a details expander, and does not describe an omitted size (`0 bytes`) as an empty save.

Requirements: host `/usr/bin/python3`, PyGObject and GTK 4, plus the Wine private Unix spawn/path functions already used by native text entry. The helper cleans Proton's library and Python environment before loading GTK. It receives only save descriptions and numeric state; no account credentials or authorization tokens are passed to it. Save descriptions are process arguments and should not contain secrets.

Assembly checksums and stages the helper into the default Windows prefix. Existing prefixes receive it through the same preflight/rollback helper updater used for text entry, independently of the text-entry pair. Missing helpers/dependencies or an unsuccessful helper launch retain the stock Wine UI.

Only explicit helper exit codes are accepted: `10` = first choice, `11` = second choice, `12` = cancel. Existing SDK action mapping is unchanged. Closing the panel or pressing Escape cancels. There is no timed selection. Taking the last completed save during an unfinished-device session additionally requires acknowledging the warning and then confirming; repeated activation without acknowledgement does not confirm. If the game process exits, its orphaned panel closes without a save selection.

## Hyprland integration

The native Wayland application ID is `io.github.nexus.CloudSaves`. On the tested Hyprland 0.56.2/Omarchy installation, extending the existing native-text-entry floating/focus rule to this class kept the panel visible and focused above the fullscreen game. This is compositor integration, not a universal stacking guarantee.

For Omarchy's Lua helper:

```lua
o.window({ class = "^io.github.nexus.(TextEntry|CloudSaves)$" }, {
  float = true, center = true, stay_focused = true,
  no_follow_mouse = false, focus_on_activate = true, opaque = true,
})
hl.on("window.open", function(window)
  if window.class == "io.github.nexus.TextEntry" or window.class == "io.github.nexus.CloudSaves" then
    hl.dispatch(hl.dsp.focus({ window = window }))
  end
end)
```

Keep this narrowly matched to the helpers; do not apply it to every game window.

## Validation

```sh
python3 nexus/test_native_text_entry_prefix.py
node --test nexus/runtime-compat/cloud-save-ui.test.mjs nexus/native-text-entry.test.mjs nexus/runtime-payload-contract.test.mjs
```

Additional local validation used an account-free Wine executable calling the real `choose()` implementation. Synthetic helper exits 10/11/12 mapped to choices 1/2/0 respectively. The compatibility DLL cross-compiled with `-Wall -Wextra -Werror` in the pinned x86-64 SteamRT SDK. A live FH6 unfinished-session panel rendered as a focused native window without the previously observed black overlay on a Ryzen AI Max+ 395 / Radeon 8060S Z13, Hyprland 0.56.2 on Wayland. Rendering and response mapping were checked; neither live save was selected for the test. Full runtime assembly, other desktops and ARM64 were not tested.
