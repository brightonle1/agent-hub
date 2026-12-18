# Snip: auto-clipping agent (v1)

Snip turns a folder of raw DJI takes into a short cut and writes an FCPXML timeline. In DaVinci Resolve (free or Studio), open it with File → Import → Timeline.

1. `scan.py <clip> <out.json> <start> <dur>`: reads the keyframes (one per second) at 192×108. It records motion, sharpness and brightness, plus loudness every 0.2 s. Runs at about 0.25× realtime on 4 cores.
2. `snip.py <clip_folder> <features_dir> <out.fcpxml> [title]`: applies the picking rules in `vault/style/profile.md` and writes the timeline (2880×2160 at 29.97, DJI timecode respected, 1.05× punch-in). It also writes `<out>.json` with the shot list.
3. `preview.py <shots.json> <clip_folder> <lut.cube> <out.mp4>`: renders a quick 720×540 preview with the grade LUT applied.
4. `analyze.py`: compares the scanned features with bin's real picks (`vault/runs/006/bin_picks.json`).

Next: learn from more episodes (003, 005), give music and SFX their own lanes, and choose shot lengths from the beat.

## v2 flow (visual review)
5. `cands.py <clip_folder>`: proposes action (A) and cinematic (C) candidates per take and writes `cands.json`.
6. `sheet.py <clip_folder> <lut> <outdir>`: renders numbered contact sheets of the candidates.
7. Claude reviews the sheets and writes `review_vN.json`, listing which candidates to keep (with duration and story beat) and why the others were rejected.
8. `cut_review.py <clip_folder> <review.json> <out.fcpxml> [title]`: builds the timeline from the review.
