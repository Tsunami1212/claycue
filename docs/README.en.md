# ClayCue

ClayCue is a local 3D workbench for blocking a shot. Place two actors, give them marks and cut between cameras. If the set needs a bench, ask a model for a proposal and let Blender build it. You can reject the bench without losing the take.

[Watch the five-second example](media/loading-bay.mp4) · [Open the editable scene](../examples/loading-bay.json) · [中文说明](../README.md)

## Run it

Download and unpack the repo. From the directory containing `studio.py`:

```sh
python3 studio.py
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173). Python 3.9+ and a current desktop browser are enough to edit and save a scene. The desk is in Chinese. No account or package installation inside the repo is required.

- To build props, install Blender 4.5 LTS. Put its executable on PATH, or set `CLAYCUE_BLENDER` to its full path.
- To export, put Node.js 22+, FFmpeg with `libx264`, and ffprobe on PATH.
- For custom prompts, copy `.env.example` to `.env`, set `CLAYCUE_MODEL_URL`, `CLAYCUE_MODEL_ID` and `CLAYCUE_API_KEY`, then restart. The address is a Chat Completions API base (typically ending in `/v1`) or the full endpoint. Use a vision-capable model if you want to send a reference image.

## One take

In the outliner (场景清单), select an actor. The inspector (对象) lets you change their start and end marks in metres. Scrub the timeline. Switch from the free view (自由视角) to the cut camera (镜头视角) to see what will be exported.

The default planner mode is a fixed offline example (本地示例). Load the proposal, run Blender, then accept (采用布景) or discard (放弃提案). The model mode is separate: it sends your brief and a compact scene description to the endpoint you configured. An image leaves your computer only if you attach it and agree to send it. Provider fees may apply; ClayCue does not retry a model submission automatically.

Save (保存) downloads a JSON project with the meshes embedded. Export (导出 MP4) writes a silent, 960 × 540, 24 fps H.264 video from the shot sequence. The browser and the exporter use the same camera and geometry code. Blender makes the props; it does not render the final frames.

This release covers straight-line blocking and hard cuts, up to 20 seconds per take. It is intended for deciding what to shoot. It is not a character animation package or a final-frame renderer.

[Source and media credits](../NOTICE.md) · [GPL-3.0-or-later](../LICENSE)
