# How shipping agents show "what the agent is doing": live-view windows and virtual cursors (browser vs. desktop)

Research date: 2026-10-26 (KST). Read-only web research; nothing was signed into, installed, or changed.
Evidence tiers: **[official]** = vendor docs/help/blog; **[3P]** = press, reviewer, or GitHub issue; **[inferred]** = my reading of the evidence, not stated by a source.

Status caveats that affect the picture:
- OpenAI's **ChatGPT agent is "no longer available"**; its successor is **ChatGPT Work + cloud browser**, and **ChatGPT Atlas has been retired**. Operator's standalone site is also gone. https://help.openai.com/en/articles/11752874-chatgpt-agent , https://help.openai.com/en/articles/12591856-chatgpt-atlas-release-notes
- Most vendors document controls (stop / take over) well and the visual treatment (cursor shape, glow, window chrome) poorly. Cursor details below are mostly from issues, reviews, and one open-source driver.

---

## 1. OpenAI: Operator / ChatGPT agent / cloud browser / Atlas / desktop Computer Use

**Live view**
- Operator and ChatGPT agent ran on a remote "virtual computer"; the user watched its browser inside the chat. [official] https://openai.com/index/introducing-chatgpt-agent
- A community answer described it as "only a little window with its own web browser" inside the chat (not the user's screen). [3P] https://community.openai.com/t/agent-mode-missing-toolbar-screen-control/1358818
- A reviewer reports a three-dot menu that toggles between a live "desktop view" and an "activity view" of reasoning steps. [3P] https://www.aioperator.com/blog/chatgpt-agent-mode-your-new-ai-assistant/
- NN/g found the takeover browser "seemingly low-resolution" and "cramped", with no way to resize it. [3P] https://www.nngroup.com/articles/impressions-chatgpt-agent/
- Today's cloud browser: you follow progress in the conversation, and takeover happens through a link that opens the remote browser on phone or computer. [official] https://help.openai.com/en/articles/20001280

**Controls**
- Interrupt, take over the browser, or stop at any point. You can also pause, ask for a progress summary, or stop and get partial results. [official] https://openai.com/index/introducing-chatgpt-agent
- Takeover lives at "… → Take over browser". When control is returned, the agent "attempts to continue from the prior workflow state". [official] https://help.openai.com/en/articles/11752874-chatgpt-agent (search excerpt of the earlier page version)
- "Watch mode" requires active supervision on sensitive sites such as email and finance. [official] https://openai.com/index/introducing-operator

**Privacy during takeover**
- "When in takeover mode, Operator does not collect or screenshot information entered by the user." [official] https://openai.com/index/introducing-operator
- "When you're controlling the browser, ChatGPT doesn't capture passwords or sensitive data you manually enter." [official] https://help.openai.com/en/articles/11752874-chatgpt-agent

**Atlas (retired)**
- Agent mode in the user's own tabs came with a "weird sparkle overlay effect", plus a notification with **Take control** and **Stop** buttons. [3P] https://simonwillison.net/2025/Oct/21/introducing-chatgpt-atlas/
- One guide says "the browser highlights in blue" and "a cursor shows where the AI is clicking". [3P, low confidence] https://sidsaladi.substack.com/p/chatgpt-atlas-ai-browser-101-complete

**Desktop Computer Use (ChatGPT desktop app, Work/Codex)**
- On macOS it runs in the background, and **"a picture-in-picture preview shows the active app; open the preview to follow along or move it out of the way. If you use a Pet, you can move the preview there."** [official] https://learn.chatgpt.com/use-cases/use-your-computer-with-codex
- On Windows it takes over the foreground: "expect the pointer and keyboard to move". [official] same URL; https://learn.chatgpt.com/docs/computer-use
- "You can stop the task or take over your computer at any time." On a locked Mac, any local keyboard or pointer input relocks the Mac. [official] https://learn.chatgpt.com/docs/computer-use

**Cursor**
- macOS Computer Use draws a separate **floating "Software Cursor" overlay window** (126×126 at window layer 102), distinct from the system pointer. [3P] https://github.com/openai/codex/issues/46847
- That issue reports overlays left behind after tasks (up to 3–4 stale cursors) until the app was restarted or `SkyComputerUseService` was killed. A 2026-10 retest on desktop 26.1021 found the overlay removed about 1 s after the turn ended, including after Stop. [3P] same URL
- Related issues track a lingering Computer Use icon (#33748) and a lingering Chrome-tab control indicator (#41868). [3P] same URL

**Same UI for browser vs desktop?** No. The cloud browser gets in-chat progress plus a takeover link. The desktop app's built-in browser is "where you can follow and annotate pages" (https://help.openai.com/en/articles/20001277-using-the-built-in-browser-in-the-chatgpt-desktop-app). Desktop Computer Use gets a PiP preview plus a software cursor on macOS. [official + inferred]

---

## 2. Anthropic: Claude in Chrome, the Cowork built-in browser, and Claude computer use

**Claude in Chrome (user's own browser)**
- There is no mini live view; the agent acts in the real tab. A side panel "stays visible while you browse". [official] https://support.claude.com/en/articles/12012173-get-started-with-claude-in-chrome
- Agent tabs go into a **separately colored tab group** "so you can easily tell which tabs Claude is using". [official] same URL
- **In-page indicator:** the extension injects a full-viewport `<div id="claude-agent-glow-border">` with an infinite 2 s `claude-pulse` box-shadow animation on tabs the agent is attached to. [3P] https://github.com/anthropics/claude-code/issues/52826 , https://github.com/anthropics/claude-code/issues/20070
  - Users asked for it to be a thin border, respect `prefers-reduced-motion`, pause while the agent is idle, and be possible to disable. #52826 was closed as not planned.
- A "Stop Claude" string surfaced as a button label in page-text extraction, which suggests an in-page Stop control. [3P, inferred] https://github.com/anthropics/claude-code/issues/56468
- I found no public description of a virtual cursor. [gap]

**Cowork built-in browser**
- "A browser opens in the side panel next to your task. Claude opens sites, reads pages, clicks, types… while you watch." [official] https://support.claude.com/en/articles/16607400

**Desktop computer use (Claude Desktop / Claude Code)**
- On macOS 15+ it defaults to **background windows**: Claude "doesn't take over your pointer or keyboard, and it generally waits if you're in the middle of typing". It asks before taking the full screen. [official] https://support.claude.com/en/articles/14128542-let-claude-use-your-computer-in-cowork
- In foreground ("Full control") mode, other apps are hidden while Claude works and restored when it finishes. The terminal stays visible but is excluded from screenshots. [official] https://code.claude.com/docs/en/computer-use
- Stopping: a macOS notification reads "Claude is using your computer · press Esc to stop". Esc works globally and the key press is consumed so injected content can't use it. A second notification appears when Claude is done. [official] same URL
- Per-app control tiers: browsers are view-only, terminals/IDEs are click-only, everything else gets full control. [official] https://code.claude.com/docs/en/desktop
- I found no documented floating live-view window or virtual cursor for desktop computer use. [gap]

**Same UI?** No. The browser gets a tab group, a glow border, and the side panel. The built-in browser is a side-panel pane. Desktop gets notification + Esc, plus app hiding in foreground mode. [official + inferred]

---

## 3. Perplexity Comet Assistant

- You "watch while Comet works or see its reasoning step-by-step in the Assistant sidecar… you'll see exactly where it's clicking, scrolling, or interacting with a site. And there are clear buttons to stop the Assistant or provide more guidance." (Nov 14, 2025) [official] https://www.perplexity.ai/hub/blog/comet-assistant-puts-you-in-control
  - Exact cursor or highlight visuals are not described in text; they are only shown in figures.
- A reviewer saw a **blue outline around the tab** being controlled. For background work, "a small window with the tab it was working on behind the scenes" appeared, with an option to open it. [3P] https://www.datacamp.com/tutorial/comet-perplexity
- Background assistants have a "mission control" dashboard where you can check progress, "jump in", intervene, or take over. [3P] https://techcrunch.com/2025/10/02/perplexitys-comet-ai-browser-now-free-max-users-get-new-background-assistant
- **Desktop:** browser only. No desktop computer-use surface was found. [gap]

---

## 4. Manus

**"Manus's computer" panel (cloud sandbox)**
- A side panel shows the agent's browser and tools in real time, and sessions can be replayed on a timeline. [3P] https://workos.com/blog/introducing-manus-the-general-ai-agent
- A community UI teardown (not official) describes:
  - **Collapsed bottom dock:** a ~60×45 live thumbnail, blue pulsing or green-check status dot, timer, and step counter.
  - **Expanded panel:** app selector (Browser / VS Code), maximize/close, and a step list.
  - **Full-screen view**, plus a playback scrubber with a green "live" dot and **Jump to live**.

  [3P] https://gist.github.com/shrisukhani/8be582bd748acf79de9c814bb557d950

**Takeover and hand back**
- Users can take over the browser or VS Code from inside the task, and Manus prompts when it needs help. [official] https://help.manus.im/en/articles/11711218-how-can-i-take-over-manus-browser-or-vs-code
- Cloud Browser flow: notification → Take Over → complete the verification → **hand control back to Manus** → it continues. [official] https://manus.im/docs/features/cloud-browser

**Browser Operator (user's own Chrome/Edge)**
- No mini view. Manus works in "a new tab within a tab group named after your current task". You take over by clicking into the tab and stop by closing it. [official] https://manus.im/blog/manus-browser-operator , https://manus.im/docs/features/browser-operator

**Desktop ("My Computer", 2026-03)**
- This is CLI/terminal-command execution with per-command approval, not GUI screen control, so no live-view or cursor pattern is documented. [official] https://manus.im/docs/features/desktop

**Cursor:** no public documentation found. [gap]

**Same UI?** The cloud panel's app selector covers Browser and VS Code in one "computer" window. Browser Operator uses a tab group instead, and desktop is a separate approval-driven CLI flow. [official + 3P]

---

## 5. Browserbase / Browser Use (developer live-view embeds)

**Browserbase**
- Gives you a `debuggerFullscreenUrl` to put in an `<iframe>`. [official] https://docs.browserbase.com/platform/browser/observability/session-live-view
  - Read-only = `style="pointer-events:none"`. Read/write = interactive, used for "human in the loop – instantly take control".
  - `&navbar=false` hides the top navbar.
  - Each tab has its own live-view URL.
  - On disconnect, the iframe posts a `browserbase-disconnected` message and shows a disconnect screen.
  - Mobile viewport is supported, but you have to supply the keyboard yourself.

**Browser Use**
- Every browser returns a `liveUrl`; agent runs emit `live_view_url` in `browser.ready`. [official] https://docs.browser-use.com/cloud/browser/live-preview , https://browser-use.com/live-view
  - `readOnly=true` blocks input, and `ui=false` hides tabs and toolbar.
  - Read-only embeds wrap the iframe in `inert` plus `pointer-events:none`; you remove those to allow takeover.
  - Both docs warn that read-only is UI-only: **anyone with the live URL or CDP URL can control the browser**, so treat these URLs as credentials.
  - Optional MP4 recording is available.

**Cursor:** neither vendor documents an agent-cursor overlay in the embed. [gap]
**Desktop:** browser-only. [inferred]

---

## 6. Microsoft: Copilot Actions (Windows), Browse with Copilot (Edge), Copilot Vision

**Copilot Actions on Windows**
- Runs in an **Agent Workspace**: a separate Windows session under a separate agent account, "like a separate desktop instance just for Copilot". You can take over at any time or check progress, including which actions were taken. [official] https://blogs.windows.com/windows-insider/2025/11/17/copilot-on-windows-copilot-actions-begins-rolling-out-to-windows-insiders , https://support.microsoft.com/en-us/windows/ai/ai-features/experimental-agentic-features
- One principle is "Non-repudiation: all actions of an agent are observable and distinguishable from those taken by a user". [official] same support URL
- PCWorld's preview showed the agent workspace as a box on the left, a **black square stop icon**, and "take control" to pause and take over. [3P] https://www.pcworld.com/article/2941260/meet-copilot-actions-windows-11s-most-revolutionary-ai-feature-yet.html
- Microsoft's blog embeds an animated UI GIF (Copilot_Operator.gif) that I could not inspect. [gap]

**Browse with Copilot (Edge)**
- Works in the user's own browser. "The tab where Copilot is working shows a **cursor icon in the tab menu**." You "see each step in real time and take control at any time". [official] https://support.microsoft.com/en-us/edge/copilot/browse-with-copilot
- **Screenshot rule:** "If you stop the task, you're back in control, so Copilot will not capture or send any screenshots until you start the task again." For personal or payment details, you take control of the tab and Copilot doesn't save what you type. [official] same URL
- Edge for Business: "clear visual indicators show when Copilot is taking action", with pause and stop. [official] https://blogs.windows.com/msedgedev/2026/05/20/new-in-edge-for-business-ai-for-work-safe-from-day-one/

**Copilot Vision "Highlights"**
- Guidance only: it shows *you* where to click ("show me how") rather than acting. [official] https://blogs.windows.com/windowsexperience/2025/06/12/copilot-vision-on-windows-with-highlights-now-available-in-us

**Same UI?** No. The browser gets an indicator on the user's own tab; the desktop gets a separate agent desktop session you can watch and take over. [official + inferred]

---

## 7. Google Project Mariner

- Tasks run on cloud VMs. Mariner "show[s] you a live view of the site it's on, and generate[s] a step-by-step list of its actions". [official] https://support.google.com/labs/answer/16270604
  - **Take over** is at the bottom of the live view.
  - **Pause / Resume / Cancel** are at the top right.
  - **Return to live** comes back from playback.
  - Up to 10 parallel tasks.
- Shared or played-back tasks show a **blank screen for the takeover segment**; sharing excludes the steps you did yourself. [official] same URL
- The dashboard layout is a live preview on the left and the action log on the right. [3P] https://9to5google.com/2025/05/20/project-mariner-gemini-search/
- The 2024 prototype drove the user's foreground Chrome tab, deliberately visible, with ~5 s between cursor moves. [3P] https://techcrunch.com/2024/12/11/google-unveils-project-mariner-ai-agents-to-use-the-web-for-you/
- **Desktop:** browser-only. [3P] https://www.datacamp.com/tutorial/project-mariner
- **Cursor:** visual treatment not documented. [gap]

---

## 8. Aside (public docs/changelog)

**Browser**
- Agent work happens in **Agent Tabs**, a sidebar group. A **Take over** action releases a tab from agent control. Selecting an agent tab now lets you use it as a normal page without pressing Take over, and "automatically taken-over tabs return to Agent Tabs when you switch away". [official] https://docs.aside.com/changelog/native
- Background agent tabs render at a fixed 1440×900 and don't steal focus. [official] https://aside.com/blog/how-we-built-the-sota-browser-agent-that-outperforms-fable
- Chat has a "live browser previews" session card. AI Tabs previews stop capturing when the preview is not visible. "The agent only takes page focus while it is acting." [official] https://docs.aside.com/changelog/components

**Desktop**
- Computer Use shipped on 2026-10-23: "work across desktop apps on Mac and Windows… watch live previews, and take over when needed". The 10-24 fix says typing in another app is no longer doubled "while Aside controls an app". [official] same URL
- I found no public description of preview window chrome, a stop button placement, or a virtual cursor. [gap]

**Same UI?** Both are described with the same "live previews + take over" vocabulary. Whether they share one component is not documented. [inferred]

---

## Reference: an open-source agent-cursor implementation (Cua Driver)

This isn't one of the products asked about. I include it because it is the only detailed public spec of an agent cursor I found.
- **Overlay, not the real pointer:** a session-colored pointer whose color tells agents apart. [official] https://cua.ai/docs/cua-driver/guides/operate
- **Badges:** a small chip appears about 1 s on foregrounding or key combos. The session name shows on hover or when 2+ cursors are on screen. Nothing is shown while the cursor moves. Modes are `minimal`, `verbose`, and `off`. [official] same URL
- **Motion:** six motion styles (`signature_arc` by default), Fitts-law timing, optional trail, and a **click ripple**. [official] https://cua.ai/docs/cua-driver/guides/cursor-motion
- **Theming:** custom themes are dotLottie files with 12 action states (idle, observe, click, drag, scroll, text, key, navigate, app, transfer, record, system). [official] https://cua.ai/docs/cua-driver/guides/operate
- **Windows implementation:** a transparent, click-through, non-activating layered window spanning all monitors and kept near the target in z-order, with a per-agent `cursor_id`. [official] https://github.com/trycua/cua/blob/main/blog/inside-windows-computer-use.md

---

## Common patterns

1. **Two observation models, chosen by where the agent runs.**
   - Remote sandbox (Operator/ChatGPT agent, Manus cloud, Mariner, Browserbase/Browser Use): an **embedded live view** in the chat or dashboard, usually small, expandable, and replayable.
   - User's own browser (Claude in Chrome, Comet, Edge, Manus Browser Operator, Aside): **no mini window**; the real tab is marked instead with a tab group, colored outline or glow, or a tab-strip icon.
2. **Desktop computer use gets a different UI from browser use at every vendor checked.** The pairings:
   - OpenAI: PiP preview + software cursor (desktop) vs. in-chat cloud browser or built-in browser pane.
   - Anthropic: notification + Esc + app hiding (desktop) vs. tab group + glow (browser).
   - Microsoft: a separate agent desktop session (desktop) vs. an Edge tab-strip cursor icon (browser).

   Only Manus's cloud panel and Aside's wording ("live previews, take over") present one vocabulary across surfaces.
3. **The standard control set is Stop + Take over.** Pause/Resume (Mariner, ChatGPT agent, Edge for Business), a progress summary, and **Return/Jump to live** after scrubbing (Mariner, Manus) are common extras. Stop is usually a square icon or a global hotkey (Claude: Esc, consumed by the system).
4. **Hand back is often implicit.**
   - Explicit: Manus "hand control back"; ChatGPT "return control".
   - Implicit: Aside auto-returns taken-over tabs when you switch away; Manus Browser Operator treats clicking into the tab as takeover and closing it as stop.
5. **Takeover is a privacy boundary.** Several products stop capturing screenshots or input during takeover: OpenAI (Operator/agent), Edge ("will not capture or send any screenshots until you start the task again"), and Mariner (takeover segments are blank in playback and sharing).
6. **Agent cursors are separate overlays, not the system pointer.**
   - OpenAI macOS: a 126×126 "Software Cursor" window.
   - Cua: a click-through layered window plus a click ripple, per-agent color, and transient badges.
   - Teardown on session end is a known failure mode (OpenAI issue #46847), so overlay lifetime should be tied to the owning session or process.
7. **"Agent is active" indicators cost performance and need motion discipline.** Claude's full-viewport pulsing glow drew CPU/GPU complaints. Users asked for a thin border, `prefers-reduced-motion`, and no animation while idle.
8. **Background or foreground is a stated mode.** macOS background runs (ChatGPT, Claude) don't move the user's pointer. Windows foreground runs move the real pointer and keyboard (ChatGPT, Claude). Products tell users in advance which one to expect.

## Gaps / unknowns

- **Cursor visuals are almost undocumented by vendors.** I found no official spec for cursor shape, click emphasis, or fade rules for Claude (browser or desktop), Comet, Manus, Mariner, Copilot Actions, or Aside. Perplexity says "see exactly where it's clicking" but shows it only in figures. Atlas's cursor and blue highlight come from a third-party guide.
- **Hiding the cursor during user takeover or on private fields:** no source states that a virtual cursor is hidden during takeover or over password fields. The documented privacy rule is about *screenshot/input capture* (OpenAI, Edge, Mariner), not cursor rendering.
- **Mini-window chrome** (size, drag/dock behavior, expand affordance): documented only for ChatGPT desktop ("open the preview… move it out of the way… move it to a Pet"). Manus details come from an unofficial teardown. Copilot Actions comes from a press preview and a GIF I couldn't inspect.
- **Comet's visuals** (blue outline, small background window) come from one 2025 third-party review and may have changed since the Nov 2025 redesign.
- **Aside's Computer Use UI** (shipped 2026-10-23) has only changelog text; there is no help page with screenshots.
- **Current OpenAI cloud-browser UI** (ChatGPT Work) is described only as "follow progress in the conversation" plus a takeover link; I couldn't verify whether an inline live-view thumbnail still exists.
- **Not fetched:** PCWorld's 2026-09 Claude background article (HTTP 403), WindowsForum hands-on (Cloudflare challenge), and the Copilot Labs FAQ page (empty). I watched no video or GIF; visual claims rely on text descriptions.
