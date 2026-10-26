# 002 — Revision after plan audit FAIL (gpt-6.1-sol, 2026-10-26)

Audit verdict FAIL on 001's stream approach (hold surface activity so a parked guest screencasts). Blockers 2, 4, 5
are inherent to streaming a natively drawn tab: shared CdpRelay screencast session across viewers
(apps/desktop/src/preview/CdpRelay.ts:144,204 vs ServerBrowser.ts:2287,2306), cross-site-frame typing refused for an
unfocused guest (apps/desktop/src/preview/GuestInput.ts:135), background throttling of a hidden main window
(apps/desktop/src/window/DesktopWindow.ts:947). 001's stream approach is withdrawn.

## New approach: the card hosts the tab's own webview (the right panel's mechanism)

This is also what the user asked ("우측패널의 기능을 카드 안으로 통합"): the right panel and floating player show a
natively drawn tab by placing its hosted <webview> over a slot (BrowserSurfaceSlot.tsx:6, browserSurfaceStore.ts:210).
The card's picture becomes such a slot. No stream, relay, server, contract or native change.

### Picture (PreviewSessionThumbnail / new NativeBrowserPicture.tsx in preview/sessions)

- drawnHere browser sessions in the docked stack render a passive slot: BrowserSurfaceSlot gains `yieldToOtherOwner`
  (acquire only when the surface has no owner; never re-acquire after losing it; re-acquire when the owner releases).
  Never steals from the right panel/mini player (audit #7 coexistence; c-3 test).
- Runtime identity (audit #3): `useHostedRuntimeTabId(threadRef, tabId)` subscribes to useThreadPreviewState(threadRef)
  and returns previewRuntimeTabId only when that state lists the tab with runtime "server" (i.e. ElectronBrowserHost hosts
  its webview, ElectronBrowserHost.tsx:34-57); otherwise null -> placeholder. Reactive: epoch/tab changes re-render and
  the slot effect re-keys on the new id.
- Layering: the stack is `fixed z-40` (PreviewSessionStack.tsx:167). The slot presents the webview at zIndex 41 (above the
  stack, below dialogs). Things that must sit on the picture (corner buttons, agent cursor) render in a portal overlay
  fixed at the picture rect with z 42 (same rect measurement as the slot). The header row is outside the picture and
  unaffected.
- Clipping: a webview ignores the stack's overflow clip, so the slot is visible only while the picture is fully inside
  the stack's scroll viewport (IntersectionObserver threshold 1, root = scroll container); otherwise placeholder.
- Hover: pointer over a webview never reaches the host DOM; card hover state is React state set from the article and the
  overlay; each corner button stays individually hoverable/focusable (pointer-events auto) so controls appear when the
  pointer reaches a corner, like the floating player's corner dot. Keyboard focus and tap reveal unchanged.
- Popped-out stack (audit #1): a webview cannot render in the floating window. There the drawn card keeps a placeholder
  ("Shown in GOAT") and Enlarge/click open the tab in the main window's right panel (openInPanel). No large-card path in
  the floating window is introduced.
- Painting/throttling (audit #2): the webview is on screen in the visible main window, exactly as in the panel/mini player;
  no background-activity hold is added.
- Perf (audit #8): only cards whose picture is fully visible host a webview; at most what the panel/mini player already do.

### Controls

- Stop, Hand back: unchanged (server supports browser stop/handBack, PreviewSessions.ts:286-296).
- Take over for drawn tabs stays hidden (server browser takeover is stream-only, PreviewSessions.ts:7,290; #1555 rule).
  The large drawn card is the live webview itself; a person clicks/types directly (native human input path,
  Manager.ts:1442), the same as the panel and floating player today.
- Header actions for every browser card (user decision 09:23): Open in the right panel (existing openInPanel), Pop into
  separate window (drawn: previewBridge.pictureInPicture.open/close(runtimeTabId) as ThreadPreviewMiniPlayer.tsx:155-178;
  streamed: open/closeServerPictureInPicture seeded from the stream canvas), Close (hide this card; for live sessions too).
- Close reverse state: `dismissed` applies to live browser sessions as well; `setShown(true)` from the header toggle and an
  agent reveal of that tab (openPreviewSessionStack focus) clear the dismissal.

### Routing

- useAgentOpenedPreviews.ts:131-150: agent tabs always open the large card (drawn or streamed); the floating player stays
  for tabs a person opens and for devices. AgentScreenCard watchHere (mini player) removed; docked Enlarge -> large card.

### Cursor (audit #9)

- AgentCursorMark is the one mark. Browser stream thumbnails keep click-ping suppression (ServerBrowserSurface.tsx:430).
- Drawn tabs: AgentBrowserCursor (browserPointerStore, desktop pointer events with sequence) inside the picture overlay.
- CUA: DesktopThumbnail keeps letterbox placement (agentCursorPlacement) and window matching; sequence = a counter
  bumped only when (fx, fy, phase) changes, so an idle cursor fades once and is not re-activated by frames; phase
  acting -> "click", resting -> "move".

### Tests

- browserSurfaceStore/BrowserSurfaceSlot: passive slot does not take an owned surface, takes it when released (c-3).
- useAgentOpenedPreviews.browser.test.tsx: drawn agent tab opens the large card (replaces :91).
- AgentScreenCard.surface.browser.test.tsx: drawn card presents a slot for its runtime tab (no stream, no Take over),
  header Pop out/Open in panel/Close present; placeholder when the thread has no hosted tab; floating -> placeholder.
- Close then header toggle shows the card again.
- CUA cursor: same mark, no re-activation on new frames without movement.
- Existing capture-lock regressions untouched (no server change).

### Not changed / residual

- Remote/stream tabs: unchanged behavior plus header actions.
- Relay shared-screencast (audit #4) is a pre-existing issue, not made worse (no new local viewers); file as follow-up issue.

