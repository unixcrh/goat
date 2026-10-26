lementCopyMultipleAttributeValues\\(" src/ax_send.rs | cut -c1-120; cd /tmp/kterm && grep -n -E "def send_message|def scroll_to_bottom|def _send_key|tell scroll area 2" kakao_bridge.py',
     title: 'Collect exact line references') [toolu_014YiMTpyjaJamW7qwi9nWfG]

 > 68:pub(crate) fn match_chat_row(row_names: &[Option<String>], target: &str) -> ChatMatch {
101:pub(crate) fn is_verified_delivery(
434:    fn bounded_application(pid: i32) -> Result<AXUIElement> {
472:    fn focus_and_verify(element: &AXUIElement, label: &str) -> Result<()> {
496:    fn focus_window_and_verify(app: &AXUIElement, window: &AXUIElement) -> Result<()> {
537:    fn find_main_window(app: &AXUIElement) -> Result<AXUIElement> {
620:    fn snapshot(root: &AXUIElement) -> Result<AxNode> {
641:    fn snapshot_bounded(root: &AXUIElement, depth: usize, budget: &mut SnapshotBudget) -> AxNode {
689:            AXUIElementCopyMultipleAttributeValues(
867:    fn hit_test_is_within(point: CGPoint, target: &AXUIElement) -> bool {
914:    fn double_click_verified_row(app: &AXUIElement, row: &AXUIElement) -> Result<()> {
951:    fn press_return(pid: i32) -> Result<()> {
1095:    fn ensure_chatrooms_tab(main_window: &AXUIElement) -> Result<AxNode> {
1181:        tell process "KakaoTalk"
1245:            AXAttribute::new(&CFString::new("AXSelectedRows"));
1324:    fn find_input_field(snap: &AxNode) -> Option<AXUIElement> {
1660:    fn read_visible_messages_from_node(table: &AxNode) -> Vec<AxMessage> {
1719:    fn find_chat_window(app: &AXUIElement, chat_display_name: &str) -> Result<Option<AXUIElement>> {
1781:        let existing_draft = attr_as_string(&elements.input_field, "AXValue").ok_or_else(|| {
1784:        if !existing_draft.is_empty() {
1950:    pub fn send_via_ax_classified(
1981:        let existing_draft = attr_as_string(&field, "AXValue").ok_or_else(|| {
1986:        if !existing_draft.is_empty() {
2027:        if let Err(error) = press_return(pid) {
2200:    pub fn send_via_ax_classified(
61:    def _send_key(self, key_code: int) -> None:
717:    def send_message(self, message: str) -> bool:
748:                    tell scroll area 2
968:    def scroll_to_bottom(self) -> None:


[bash] current cwd changed to /tmp/kterm
I found nine techniques worth importing, plus one to avoid copying. The most valuable one fixes the KakaoTalk defect without depending on `AXVisibleRows`, which I couldn't confirm on KakaoTalk.

I read the code from shallow clones pinned to these commits: kmsg `54cbff7`, openkakao-cli `6ca6ea2`, kakaocli `8b6ffcf`, kakao-terminal `6586614`, LINE/WhatsApp scripts `f34e8bf`, and the whatsapp-desktop-mcp 0.0.1rc1 package. "Proven" means the logic exists in shipped code, not that I ran it. I sent nothing and only cloned to `/tmp`.

## Ranked techniques

**1. Walk the input's scroll area before the message table, and summarize big tables.** Proven by code in three tools, all MIT except kakao-terminal.
- **Evidence:**
  - A KakaoTalk chat window has two top-level `AXScrollArea` children. The one containing an `AXTable` is the history; the other holds the input `AXTextArea`. kakaocli's `findInputField` uses this rule (`Sources/KakaoCore/Automation/KakaoAutomator.swift` L119-135), as does openkakao (`src/ax_send.rs` L1321-1337).
  - kakao-terminal simply targets `scroll area 2` of the window (`kakao_bridge.py` L306-312, L745-750).
  - kmsg's map of the structure is in `AGENTS.md` L46-56.
- **Why it matters:** the driver currently flattens `AXScrollArea`/`AXGroup` and walks children in document order (`rust/crates/platform-macos/src/ax/tree.rs` L465-489), so the table always eats the budget first.
- **Warning sign:** openkakao hit the same failure (issue #58, KakaoTalk 26.8.0: "snapshot exceeded its safety budget") and only raised its time limit to 30 s (`CHANGELOG.md` L26). Don't copy that fix.
- **`AXVisibleRows` is unverified:** none of these tools uses it. kakao-terminal reads `AXRows` (L349, L1046), and openkakao confirms off-screen rows exist (L1239-1241).
- **Apply:** at any container, visit children that don't hold a table first. For a table, list a capped tail of visible rows (falling back to rows sorted by frame), then a single "N more rows" line.

**2. Fetch all attributes for a node in one call.** Proven, MIT.
- openkakao reads role, children, value, help, description, position and size with one `AXUIElementCopyMultipleAttributeValues` call (`src/ax_send.rs` L605-700).
- Their measurement: about 4.3 ms per node before; a chat open plus read dropped from 12-24 s to about 2 s (`CHANGELOG.md` L86).
- **Apply:** `walk_element` makes roughly ten separate attribute calls per node (`tree.rs` L457-572). Batching should fit several times more nodes into the 1 s budget.

**3. Classify every send as verified, not sent, or uncertain.** Proven, MIT. This is openkakao `send_via_ax_classified` (L1950-2090), with the verification rule at L88-108.
- **Before sending:**
  - Read the composer value and refuse if a draft is already there.
  - Record a baseline of outgoing bubbles.
  - Set the value and read back the exact string.
  - Re-focus and re-read right before Return.
- **Send:** post Return to the app's process ID.
- **Verified** only when the composer is empty and the count of outgoing bubbles with the exact text went up. Otherwise the result is `Uncertain` and is never retried automatically. A bubble counts as outgoing when its center is right of the table's center (L1660-1690).
- **Apply:** an optional postcondition on type/press that returns this three-way result. It maps directly onto GOAT's current "unverifiable" outcome.

**4. Wrong-chat guards.** Proven, MIT.
- **openkakao:**
  - Exact, unique title match with refusal when ambiguous: `match_chat_row` L68-85, `find_chat_window` L1716-1738.
  - Focused-window check (focused window equals the target, or is a sheet attached to it): L496-533.
  - Select the row through the table's `AXSelectedRows`, then read it back and compare: L1239-1265.
  - Hit-test the point before any hardware click: L864-891.
- **WhatsApp MCP:** compares the expected chat name with the window's `AXHeading`, after stripping invisible direction marks (`sender/ax_assert.py` L141-296).
- **Avoid kmsg's matcher:** it scores substring and honorific variants (`ChatWindowResolver.swift` L1087-1143), and its open issue #10 asks for exact matching.
- **Apply:** show window title and `AXIdentifier` in the state header, and add an `expect_window_title` precondition on input actions.

**5. Don't mistake message bubbles for the input.** Proven by a bug and its fix, MIT.
- Message bubbles are also `AXTextArea`s, nested under row and cell elements. kmsg issue #3 (fixed in 44202f9) was picking a bubble as the input.
- kmsg's scoring favors the text-area role, low on-screen position (bottom 45%), and focus, and penalizes search fields (`SendCommand.swift` L495-545).
- **Apply:** treat any `AXTextArea` with an `AXRow`/`AXCell`/`AXTable` ancestor as content. Mark the remaining editable text area as the likely input.

**6. Always include the focused element and its parents.** Proven, MIT.
- kmsg checks the focused element and up to 4 parents first, each with a tiny 48-node search (`SendCommand.swift` L352-360, L432-449).
- **Apply:** always emit the focused element's lineage regardless of budget.

**7. Cache the path to the input, but validate it.** Proven, MIT.
- kmsg stores each step as child index, role and title, keyed by app version and a root fingerprint, with a 7-day expiry. Every hit is re-checked (`Accessibility/AXPathCache.swift` L13-50, L136-215, L268-301, L346-405).
- **Apply:** remember the input's path per app version.

**8. Opening a chat in the background is hard.** Proven, MIT.
- Since KakaoTalk 25.9, chat rows offer no `AXPress`/`AXConfirm` (openkakao `CHANGELOG.md` L21; kmsg `AXActionRunner.swift` L273-276).
- KakaoTalk ignores mouse events posted to its process. openkakao therefore brings the app to the front and uses a hit-tested hardware double-click (L909-948), or clicks the exact title in the Window menu via AppleScript (L1170-1230).
- **Apply:** document that background opening needs an already-open window. Don't promise background row clicks.

**9. Typing, Return and IME.**
- **Proven:**
  - Every KakaoTalk tool and the LINE/WhatsApp scripts set the input's value directly instead of typing keys (for example `wa_helpers.sh` L306-329, which says Cmd+V silently failed in WhatsApp).
  - Return is key code 36. openkakao and kakao-terminal post it to the app's process without bringing it forward (`ax_send.rs` L829-836, L951-955; `kakao_bridge.py` L61-68). openkakao credits Peekaboo for this, because kakaocli's foreground approach hangs (its issue #9 is still open).
  - WhatsApp MCP notes AppleScript `keystroke` truncates emoji and other non-BMP characters (`sender/ui_send.py` L66-72).
- **Docs only:** Peekaboo says <citation refs="yOsbY2XE6SkW4dujybfac">IME-dependent input is intentionally unverifiable</citation>.
- **Electron apps (Slack, Discord):** the macbeth skill (license unverified) recommends typing real keystrokes because the app may not notice a direct value write <citation refs="Y9_k5jUowW7jGyUxjMnFH">(the `auto` fill strategy types keystrokes so the app's framework registers the input)</citation>. The driver already sets `AXManualAccessibility`.

**10. Scroll to the bottom before sending.** Author's claim only; kakao-terminal has no license, so use it as a fact source, not code.
- It sets the vertical scroll bar's value to 1.0 before every send, citing "KakaoTalk can refuse to send while the message list is scrolled up" (`kakao_bridge.py` L722-724, L968-991).

## KakaoTalk Mac structure

**Verified from code:**
- **Main window:** `AXIdentifier` "Main Window". The tabs have identifiers `friends`, `chatrooms` and `more`. Their role is `AXCheckBox` in kakaocli but `AXButton` in openkakao, so it differs between versions.
- **Chat list:** `AXScrollArea > AXTable > AXRow > AXCell`, and it only exists on the chatrooms tab (Friends renders an `AXOutline`; openkakao L1084-1110). Your own self-chat row has an `AXImage` described "badge me" (kakaocli `AXHelpers.swift` L210-225).
- **Chat window:** a separate `AXWindow` titled with the room name. Bubbles are `AXTextArea`, photos `AXImage`, files an `AXButton` described "공유". Timestamps are `AXStaticText`, with the full date in `AXHelp`.
- **Window visibility:** windows on another Space are missing from the window list, while minimized ones still appear (openkakao L537-595).

**Not verified:**
- The input's placeholder text.
- A Send button in the input area. The only confirmed "전송"/"Send" buttons are in the image-send preview (kmsg `SendImageCommand.swift` L167; openkakao L1566).
- The sticker suggestion bar.
- Shift+Return for a new line.
- Whether a "\n" set into the input value survives.
- `AXVisibleRows` support.

## Other apps and MCP servers

- **WhatsApp** (jqueguiner/whatsapp-desktop-mcp, MIT): 1:1 messages use the `whatsapp://send` link, groups use search. The strongest verifier is polling WhatsApp's local database for a new outgoing row after the send time (`sender/verify.py`).
- **LINE** (woodylin0920-bit/macos-messaging-scripts, MIT): uses fixed screen coordinates, checks the focused element is a text area, sets its value, then sends Return. Chat rows show up as `AXUnknown`. Verification is a screenshot.
- **kemy-ai/kakaotalk-mcp** (MIT): just a wrapper. <citation refs="a18FUIkAHNMiG33dUBM2z">Sending uses UI automation via `kmsg`</citation>, and reading goes through kakaocli's database.
- **Slack, Discord, Telegram:** I found no open-source accessibility-based sender with verification code. Telegram's Mac accessibility structure is unverified.

On the driver side: it already sends key and mouse events to a process and uses point hit-testing, but it does not do batched attribute reads or visible-row summarization. The `fix/macos-dense-rows-last` branch currently has no commits beyond main.
EXIT=0
