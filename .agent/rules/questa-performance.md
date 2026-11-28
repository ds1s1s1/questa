# Questa Performance & Testing Rules

1. **500–2,000+ Game Smoothness:** Virtualize/window large game grids and lists in `QueueBoard.tsx`, memoize row/card components with `React.memo`, apply `content-visibility: auto`, and use `decoding="async" loading="lazy"` on all game artwork.
2. **Disk `ImageCache`:** Cache remote Steam/SteamGridDB images in `userData/image-cache/` with ETag/304 revalidation, 10 MiB max per image, 256 MiB LRU eviction, and serve via `questa-media://cache`.
3. **Non-Blocking Background Hydration:** Run HLTB & Steam Store metadata hydration in a rate-limited, deduped background queue (max concurrency `4`, 30-day cache in `questa.db`). Never block UI rendering on synchronous SQLite or disk I/O.
4. **Fast Deterministic Tests:** Every Vitest and E2E/visual verification suite must finish in `<= 30s` with zero external network flakiness and zero orphaned Electron processes.
