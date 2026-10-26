# 021 — live results (wp2), 2026-10-26

Binary new: /Users/jun/Developer/goat-cua-driver-dense/rust/target-direct/release/cua-driver, HEAD fad1f7330e4e,
sha256 364d154597532035219ddb2ad0fb4894080a3212d526f208320e89bb344f7101 (cua-driver 0.37.0-goat.3).
Binary base: same build recipe at 0ab1a14d (0.37.0-goat.2). Harness: /tmp/dense-walk-harness.3uRdzn/{harness,xcheck}.mjs,
`mcp --direct`, include_screenshot false, defaults (1000 ms, 250 nodes). Read-only.

| case | base | new |
|---|---|---|
| KakaoTalk chat <group-chat>, default | 1118 ms, truncated (timeout), 8 el, input missing | 133 ms, not truncated, 36 el, input found, "(offscreen rows: 44 ...)" |
| same, query "Enter a message" | 1184 ms, truncated, input missing | 1082 ms, truncated (phase 3 off-screen rows), input found |
| same, query for an off-screen message | 1142 ms, truncated, not found | 1133 ms, truncated, not found (honest truncation) |
| KakaoTalk chat list, default | 1115 ms, truncated (timeout), 31 el | 137 ms, not truncated, 39 el, "(offscreen rows: 147 ...)" |
| Finder "generations" column view | 326 ms, truncated (node_budget), 106 el | 200 ms, truncated (node_budget), 149 el, 1 summary |
| System Settings sidebar | 434 ms, 123 el | 252 ms, 112 el, "(offscreen rows: 7 ...)" |
| Calculator (non-dense control) | 121 ms, 63 el, 70 lines | 126 ms, 63 el, 70 lines (same shape) |

Renumber cross-check (markdown [N] vs elements[] role and parent_index, real AX): indices ascending in every window,
rows == elements, zero role mismatches. Parent mismatches only in pre-existing classes also produced by base
(last AXMenuBarItem of the extras bar parent null: base with 60 s budget shows "122 parent null vs 115"; Finder scroll-bar
buttons parented to AXBrowser but rendered after list rows: base "93-96 parent 63 vs 64"; "parent 0 vs 1" sidebar rows).

Residual: query reads still spend the budget on off-screen rows (by design); an off-screen-message query needs a larger
timeout_ms. Focused-element-first (001 #2) would not change the default case, which now passes.


## Head fa418e94 (deadline-aware classification), binary sha256 213ffdb409fac8d534d57ec8a607ec4e50c031586ed9ce53deaa19ea9e50d047
Finder generations 185 ms node_budget 149 el (base 321 ms, 106 el); Finder Downloads 107 ms 75 el (base same);
System Settings 228 ms 112 el + 1 summary (base 436 ms, 123); Calculator 129 ms 63 el (base same). xcheck: ascending,
0 role mismatches, parent mismatches only the pre-existing classes. KakaoTalk not re-run: app logged out ("Log in" window),
chat windows closed; login is a human step (asked 2026-10-26).

