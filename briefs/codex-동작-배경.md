# Codex 지시: 경주 관전 먼 배경 3장 (게임·캐릭터 방, 2026-11-19)

경주 화면(`app/game/lib/scene.js`)의 가장 먼 겹. 가로로 이어 붙여 천천히 흐른다. 아래 12%는 길·풀이 덮는다.
결과 원본: `art/캐릭터만들기/동작시험/배경/far-<kind>.png` → 이음매를 맞춰 `app/assets/game/far-<kind>.jpg`.

공통:
```
Use the image generation tool to create ONE new landscape image (1536x1024) and save it as {OUT}.
Reference for the art style only: art/톤샘플/T5-기준.png (soft theatrical 3D animated feature film look, soft natural light, matte materials, gentle warm colors).
A wide side-view background landscape for a cute running game, seen exactly from the side at eye level, like a stage backdrop. No people, no animals, no vehicles, no road in the foreground.
{SCENE}
The composition is horizontally even, with no single focal object in the middle, and the LEFT and RIGHT edges continue each other seamlessly so the picture can be repeated side by side.
The bottom 15% is a simple flat band of {BOTTOM} (it will be covered). Soft pastel sky with a few soft clouds in the top 40%.
Original scenery that does not copy any existing film or game. Absolutely no logos, no signs, no text, no letters, no numbers anywhere.
```
- flat(강변): a calm wide river across the lower part, a low far riverbank with small rounded apartment blocks and soft green trees, and a long gentle arched pedestrian bridge crossing the river in the distance. BOTTOM = calm blue river water.
- hill(언덕): soft rolling green hills one behind another, small round trees and a few tiny rooftops on the hills, a gentle hiking path curving over a hill. BOTTOM = green grass.
- finalHill(막판 언덕): layered soft blue-violet mountains far away with one taller mountain, closer forested ridges in warm late-afternoon light. BOTTOM = green grass.
