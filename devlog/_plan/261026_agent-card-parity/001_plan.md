# 001 — Agent browser card parity with computer use

Class: C3 (web UI across preview, preview/sessions and browser host modules; no contract, server or native change).
Base: origin/dev 16879c120023d609d2f4b2cd10aac5fa0e8ce701. Branch: goat/check-browser-ax-tree (rename on push: fix/agent-browser-card-parity).

## Problem (evidence)

- Desktop app, primary (local) environment: server tabs are drawn by an Electron <webview> relayed over CDP
  (apps/web/src/browser/previewRuntime.ts:44, apps/desktop/src/preview/DesktopBrowserHost.ts:135).
- An agent-opened tab therefore skips the agents-on-screen card and opens the headerless floating player
  (apps/web/src/components/preview/useAgentOpenedPreviews.ts:131-150, added by #1555 94fceb1f11).
- When that tab gets a card anyway, the picture is a placeholder "Open to watch", Take over is hidden and
  Enlarge opens the floating player (PreviewSessionThumbnail.tsx:256-263, AgentScreenCard.tsx:270-281,
  AgentScreenCard.tsx:471-479). User screenshots 2026-10-26 09:15 / 09:17 show both states.
- Root cause #1555 worked around: the card's stream is Page.startScreencast (apps/server/src/preview/ServerBrowser.ts:2302),
  and a guest parked outside the window composites no frames.
- The mechanism to keep a parked guest painting behind the app already exists: browser surface activity
  (apps/web/src/browser/browserSurfaceStore.ts:77, hostedBrowserWebviewStyle.ts:51-63), used today only while an
  agent screenshot is in flight (ElectronBrowserHost.tsx:156-193). #1555 also bounded snapshots behind a stalled
  capture (CaptureLock.ts), so a held stream no longer starves agent snapshots.
- Cursor: two marks. AgentCursorMark (AgentBrowserCursor.tsx:58; size-5 filled pointer, click ping, fades to 0.35/0.18 after 700 ms)
  for browser streams/panel; AgentCursor (PreviewSessionThumbnail.tsx:181; size-4 unfilled, acting ring, no fade) for CUA cards.

## Design (smallest model)

A tab this desktop draws gets the same card as every other agent screen. While its card is mounted and live,
the card holds the tab's surface activity, so the webview keeps painting behind the app and the normal stream
(card thumbnail and large interactive view) receives frames. Everything else is the existing remote-tab path:
live picture, large interactive stream, Take over / Hand back, Stop, private-field hiding, Open in the right panel,
and the stream's own agent cursor.

User question (09:2x): "integrate the right panel into the card?" — the large card already is the tab's live
interactive view and links to the panel; panel-only tools (address bar, devtools, annotate, record) stay in the panel
unless the pending answer asks otherwise (async question sent; recommended option = this scope).

User decision (09:23, screenshots 09:22:47/09:22:56/09:23:26): the browser shows in two forms today (stack card with
"Open to watch" + floating mini player). Merge them into ONE card in the CUA format that also carries the mini
player's three actions for browser tabs: Open in the right panel, Pop into separate window, Close. Mockup:
.codexclaw/vis/agent-card-unified.html (header row actions, picture corners unchanged from CUA).

Header actions (browser cards, card and large size; hidden until hover/focus/tap like the corner controls):
- Open in the right panel: existing openInPanel (AgentScreenCard.tsx:457), moved from the large view's top-left-2 corner.
- Pop into separate window: openServerPictureInPicture / closeServerPictureInPicture (browser/serverPictureInPicture.ts)
  seeded from the card's stream canvas; pressed state when popped out.
- Close: hides this tab's card without stopping the agent (mini player X semantics); the way back is the stack's
  list/toggle (verify AgentScreenCardsToggle) — reverse state required.

## Changes

1. apps/web/src/components/preview/sessions/PreviewSessionThumbnail.tsx
   - Remove the drawnHere placeholder branch; drawnHere tabs use BrowserThumbnail.
   - New `useHoldNativeTabPainting(session, live)`: when the tab is drawn natively and the card is live, acquire
     acquireBrowserSurfaceActivity(previewRuntimeTabId(threadRef, serverEpoch, tabId)) and release on unmount/stop.
     (Lives in apps/web/src/browser/ beside browserSurfaceStore, ~30 lines.)
   - DesktopThumbnail's AgentCursor renders the shared AgentCursorMark (phase acting -> click emphasis, resting -> move).
2. apps/web/src/components/preview/sessions/AgentScreenCard.tsx
   - Drop drawnHere/watchHere: Take over is offered and Enlarge opens the large card for drawn tabs too.
3. apps/web/src/components/preview/useAgentOpenedPreviews.ts
   - Agent tabs open the large card regardless of rendersServerTabNatively; the floating player remains for tabs
     the person opens and for devices.
4. apps/web/src/components/preview/AgentBrowserCursor.tsx
   - AgentCursorMark becomes the single mark (exported, unchanged look); CUA card uses it.
5. Tests (behavior, in existing files):
   - useAgentOpenedPreviews.browser.test.tsx:91 — rewrite: an agent tab this desktop draws opens as the large card.
   - AgentScreenCard.surface.browser.test.tsx:230 — rewrite: a drawn tab streams (stream created, Take over present)
     and holds the tab painting while shown; releases on unmount (activityByTabId).
   - PreviewSessionThumbnail CUA cursor test (existing agent-cursor testid) keeps passing with shared mark.

## Hit every surface

- Entry points: auto-open (useAgentOpenedPreviews), stack list card, Enlarge, header Stop all — all go through the card.
- Clients: web+desktop share this code; mobile has its own preview sessions UI (apps/mobile) — no change; it never draws tabs natively.
- Providers: provider-agnostic. Contracts: none. Reverse states: Hand back exists; card shrink exists.
- Connection modes: remote tabs unchanged (they already stream); only primary-env desktop changes.
- Docs: docs/user mentions? check rg "floating" docs/user for agent-tab statement; update if it says the floating player.

## Verification

- vp test run apps/web/src/components/preview/useAgentOpenedPreviews.browser.test.tsx apps/web/src/components/preview/sessions/AgentScreenCard.surface.browser.test.tsx apps/web/src/components/preview/sessions/AgentScreenCard.browser.test.tsx
- vp run check:changed
- Real client: GOAT desktop dev build (vp run dev:desktop in this worktree, isolated .goat), agent drives a tab via preview tools,
  capture before (dev) / after: card shows live page and cursor; large view interactive; Take over works.
- Independent review lane (task.create) before merge; exact-head goat-ci-result SUCCESS; squash merge.

## Out of scope / decisions

- cua-driver fork: the on-screen cursor is GOAT's helper (apps/desktop/native/computer-use-helper/Overlay.swift:1-9), not the driver; no fork change.
- Deploy: nightly builds green dev automatically (docs/internals/release-channels.md); no stable promotion forced.
- Risks: GPU cost of painting a parked guest while its card is shown (same as recording/PiP); bounded to live cards.
  Card + right panel both showing the tab: panel presents the webview (active rect wins), stream still flows.

