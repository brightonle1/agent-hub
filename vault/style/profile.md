# Style profile: cooking edits

What the agents have learned so far. Every agent reads this before it starts, and adds to it after it hands off.
Sources: finished videos 003, 005 and 006; the timeline for 006 (`cooking06_cut.fcpxml`); the raw clips in `Movies/Vlogs/cooking/cooking_06`.

## Camera and format
- Shot on a DJI Osmo Pocket 3 in **D-Log M**: 3840×2160 at 29.97 fps, HEVC. The file metadata says bt709, so don't trust that tag.
- Edited and posted at **4:3, 2880×2160** (bin confirmed). It's a centre crop of the 16:9 frame. Episode 003 is 1440×1080 at 23.976.
- Final export is H.264 .mov with 24-bit PCM audio. Named `NNNvXX.mov`, where NNN is the episode and XX the version.

## Cutting (Snip)
- Episode 006: about 24 minutes of raw footage across 10 clips becomes a 10.8 s video. That's roughly 135:1.
- 19 shots in 10.8 s, so the average shot is 0.57 s. Episodes 003 (43 s, ~47 shots) and 005 (10 s, ~11 shots) are paced about the same.
- Opens on an ingredient flat-lay that holds for about 1.4 s, under the title.
- Shots run in cooking order: prep (knife work) → pan → sauce → plating → the hero bite.
- **Stutter run:** a burst of 0.1 s cuts from one take, around the 7 s mark, with one SFX hit on each cut.
- The last shot is the longest, about 1.9 s, on the finished dish or the hero bite.
- Each raw take gives one or more short moments. Snip picks the action peaks (a toss, a pour, a dip) rather than the start of a take.

### Snip v1 picking rules (learned from 006)
- About 90% of bin's picks land on an **audio spike** (top 10% loudness in that take): knife hits, pours, sizzle. Picks are also **sharper than the take's median** and avoid whip pans.
- One to three moments per take, at least 15 s apart, in recording order. Takes under 2 s are skipped.
- Opener: the calmest, sharpest flat-lay, usually shot on an earlier day. 1.43 s, then 0.93 s from the same take.
- Stutter run: six samples about 1.5 s apart from a steady stretch of the longest take. Five are 0.1 s and the last is 0.23 s.
- Hero: a sharp, steady moment in the last 15% of the final take, held 1.9 s.
- v1 score on 006: about 6 of bin's 12 moments matched within 5 s, with the opener, the hero and the plating all right. It missed bin's 0344, 0348 and 0349 choices, and used takes 0343 and 0347, which bin skipped.

### Snip v2: look before you cut (bin's feedback on v1)
- A sound spike alone isn't a shot. v1 used frames that "make a noise but don't show anything."
- Candidates now come in two kinds. **Action** (A): sound plus motion plus sharpness. **Cinematic** (C): steady, sharp and slow, with no sound needed (steam, pours, garnish, plated pan).
- Claude reviews every candidate frame (`cands_*.jpg` contact sheets) and keeps a frame only if the food or the action is clearly visible. It rejects empty boards, empty pans, motion blur, hands covering the food, out-of-focus backgrounds and repeats of the same beat.
- Then it keeps one shot per story beat: flat-lay → slice → mince → into pan → sweat → paste → sauce → stutter → egg → lid on → lid off → garnish → hero.
- Reviews are saved in `vault/runs/<ep>/review_vN.json`, so bin's corrections become training data.

## Framing
- Slight punch-ins on most shots, between 1.01× and 1.25×, with small horizontal reframes.

## Audio
- One music bed under the whole video, a TikTok sound downloaded as .MP4.
- Camera audio is kept and boosted (+4 to +21 dB) on sizzles and knife work.
- SFX hits on the stutter cuts.

## Title (Marquee)
- A handwritten-style dish name in pale cream/green, on the opening flat-lay.
- Small episode number underneath (`003`, `005`), plus an optional subtitle line (`w/ miso carrots & rustic mash`).
- Fusion comp: Template text → Displace, driven by FastNoise, with seethe `floor(time/4.5)*0.8`. That gives a stepped, hand-drawn boil.
- The intro clip has a keyframed crop-top wipe reveal.
- Font **Ugly Dave** Regular, size 0.1535, character spacing 0.945, colour #EDFCE2 (0.929, 0.988, 0.886), with a soft glow (thickness 0.0063, softness 1).
- FastNoise: detail 0.24, contrast 1.13, scale 17.2. Displace: XY type, refraction 0.05/0.05, strength 0.06.
- Source comp: `title/title-source.setting`. Reusable template: `title/Cooking Title.setting`.

## Colour (Hue)
- Warm, moody tungsten look on dark wood and steel. Rich reds and oranges, deep shadows.
- `color/grade-0348.cube`: a 33-point LUT that Resolve generated from clip 0348. It converts D-Log M to Rec.709 and includes bin's node adjustments.
- Check on the 006 hero shot (`color/lut-check-006.jpg`, left to right: raw, raw + LUT, final). The LUT gets close, but the final is warmer, more saturated and has more contrast. So either there are per-shot tweaks or a timeline-level grade on top. Cause (bin): a node has **Key Output Gain 2.00**, which Generate LUT doesn't fully bake in. Doubling the LUT's effect (raw + 2·(LUT − raw)) gets the warmth right but is still dimmer and flatter than the final. Plan: fit a LUT straight from matched raw→final frame pairs, so it captures everything.

## Open questions
