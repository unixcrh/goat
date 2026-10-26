# 003 — Folds for re-audit FAIL (2026-10-26)

Re-audit of 002: FAIL with 4 blockers; it confirmed 002 resolves the stream blockers (#1-#5) and the z-order
(stack 40 / guest 41 / overlay 42, AppRoot.tsx:32, HostedBrowserWebview.tsx:297; dialogs 50, toasts 100, menus 130,
tooltips 140 stay above). Folds:

## B1 Close keeps a way back
- previewSessionStackStore: `dismissed` applies to any session (live or stopped). `setShown(true)` clears `dismissed`.
- AgentScreenCardsToggle: renders while visible cards exist OR any dismissed session is still listed by usePreviewSessions
  (new `useDismissedAgentSessions` from the unfiltered list). Pressed = cards shown AND nothing dismissed; pressing to
  show calls setShown(true) (clears dismissals); pressing to hide calls setShown(false).
- Tests: one live browser card -> Close -> card gone, toggle visible unpressed -> click -> card back; same with another
  card still shown. Existing stopped-card test (AgentScreenCard.browser.test.tsx:730) updated only if it asserts the
  toggle disappears while a closed stopped session is still listed — the stopped card's own disappearance stays.

## B2 Geometry follows the stack
- PreviewSessionStack computes `layoutVersion` = column top/right/maxHeight + ordered session ids + expanded id + floating
  flag, passed through AgentScreenCard to the native picture -> BrowserSurfaceSlot.layoutVersion (re-presents on change,
  BrowserSurfaceSlot.tsx:85-94). Scrolling inside the stack is already caught (window scroll listener, capture=true, :75).
  The slot also observes the stack's scroll container size.
- The overlay (corner controls + cursor) positions itself from the presented rect in browserSurfaceStore (byTabId[id].rect
  while owner is this lease and visible), never from its own measurement, so overlay and guest move together.
- Clipping: IntersectionObserver (root = stack scroll container, threshold 1) drives the slot's `visible`; when not fully
  visible both guest and overlay hide and the placeholder shows.
- Verify (browser test with a fake host reading the store): same-size move via layoutVersion updates rect; reorder/removal
  above re-presents; partially scrolled -> not visible.

## B3 Fitted presentation
- Native card slots use `fitSourceContent` at both sizes (as ThreadPreviewMiniPlayer.tsx:246), so the guest keeps its
  source viewport and is scaled into the 16:10 picture; no device toolbar/resize chrome (fit path, HostedBrowserWebview.tsx:253-260).
  Ownership transfer card <-> panel/mini player keeps the source viewport (fittedSourceContent captured at claim,
  browserSurfaceStore.ts:109).
- Cursor uses AgentBrowserCursor with content presentation (x, y, scale, scroll) exactly as PreviewView.tsx:1088, inside
  the overlay; verify placement after fitting in the integrated pass.

## B4 Acceptance and tests (replaces 001 Verification for drawn tabs)
- Native workflow acceptance, one integrated Electron pass (GOAT desktop dev build of this branch, isolated .goat):
  agent opens a tab -> no floating player; large card shows the live page; person clicks/types directly in the large
  card; agent cursor visible on the picture; Stop; Hand back; header Pop out (native PiP) and Close PiP; Open in right
  panel (card yields the guest to the panel, regains it when the panel closes); Close card -> toggle restores it;
  Shrink -> small card shows the live page; popped-out stack shows placeholder and Open routes to the main window.
- Tests: passive slot ownership (no steal, take on release, withdraw on loss); runtime id epoch replacement releases
  old lease; drawn card renders slot + no Take over + header actions; floating -> placeholder; routing test; Close/restore;
  CUA cursor: letterbox, window mismatch hides, idle frames do not re-activate, movement/phase change re-activates.
- "Unified cursor" means web and desktop clients; mobile has no native slot path and is unchanged.

## Non-blocker notes kept
- Floating-state change unmounts the main-document slot and overlay (card in floating doc renders placeholder).
- Main window minimized + Open from floating stack: openInPanel navigates only; residual documented in PR unless a
  desktop bridge focus call already exists (check previewSessionStack bridge during B).
- PiP from the card keeps mini player semantics: disabled until hasWebContents, pressed while popped out, external close
  updates state (desktopByTabId.pictureInPicture), toast on failure.

