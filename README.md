# ClayCue

English · [简体中文](README.zh-CN.md)

**ClayCue is a 3D director’s desk with a set-building agent for teams that already work on a canvas.** Keep the script, storyboards and review notes on your board. Use ClayCue to place actors, plan their movement and cut between cameras. When you need a prop, the agent proposes it and Blender builds it for you to review.

A shot comes back as **two files**: a silent MP4 you can put on your board, and a `.claycue.json` project you can reopen to change the blocking. That is how v0.1.0 works with an existing canvas today. You can also run the desk on its own. There is no plug-in to install into an arbitrary board and no automatic write-back to a node.

[Connect your canvas](docs/canvas-integration.md) · [Configure the agent](docs/model-setup.md) · [Project overview](docs/about.md)

[![Two actors in a loading bay. One walks past the inspection rack toward the other.](docs/media/loading-bay.jpg)](docs/media/loading-bay.mp4)

[Download the five-second video and editable scene](https://github.com/Tsunami1212/claycue/releases/tag/v0.1.0). The editable file in the release is named `loading-bay.json`; open it as is. The first shot shows the entrance; frame 72 cuts closer. The rack and the two bollards came from Blender using the bundled **fixed example**, not a model call. Try moving the rack: the actors still meet on the same marks.

## Bring it to a board you already use

- **Using an existing tool?** In Obsidian Canvas, put the MP4 on a media card. In a ComfyUI workflow with a `Load Video` node, select the MP4 as input. Keep the JSON beside it for revisions. The [guide](docs/canvas-integration.md) includes an Obsidian board you can open with the two release files.
- **Building your own canvas?** On a React Flow node or a tldraw card, keep one asset reference for editing and another for playback. The guide shows what the host needs to implement. A trusted local process can already render a saved project using the supplied command-line exporter.

## Run the desk

Download and unpack the [source](https://github.com/Tsunami1212/claycue/releases/tag/v0.1.0), or clone this repository. From the directory containing `studio.py`:

```sh
python3 studio.py
```

Open a fresh browser tab and enter `http://127.0.0.1:4173/` in its address bar. If the port is busy, run `python3 studio.py --port 4180` and use the address printed in the terminal. The desk runs on your machine and does not require an account, an npm install or a pip install. The **desk controls are in Chinese**; the labels below match what you will see.

| To do this | You need |
| --- | --- |
| Edit actors, cameras and projects | Python 3.9+ and a modern desktop browser |
| Build set pieces from a proposal | Blender 4.5 LTS on PATH, or set `CLAYCUE_BLENDER` to its executable |
| Export MP4 | Node.js 22+, FFmpeg with `libx264`, and ffprobe on PATH |
| Ask the agent to design a new set | Your own Chat Completions-compatible endpoint, model ID and API key. Reference images require a vision model. |

## Direct your first shot

1. Select an actor in the scene list (场景清单). In the object inspector (对象), change the end mark and scrub the timeline to see where the actor lands.
2. Orbit the free view (自由视角) to frame a shot. Move the playhead to a frame without a cut and choose **插入镜头** (insert shot). Switch to **镜头视角** (shot view) to see what will be exported.
3. In **布景提案** (set proposal), load the fixed example (载入示例提案) and build the Blender preview (用 Blender 生成预览). **采用布景** accepts it in one undo step; **放弃提案** discards it. The agent can add set pieces, not move actors or replace your cuts.
4. **保存** downloads the editable project with its meshes embedded. **导出 MP4**, then **下载 MP4**, gives you the video from the shot sequence, not the free view.

For a new brief, copy `.env.example` to `.env`, fill in the provider details, restart the desk and select the configured model. Only an explicit model submission sends the brief. [What gets sent, when you need a key and what may cost money](docs/model-setup.md).

## What the video contains

A take lasts 1 to 20 seconds. Actors follow straight paths between two marks, and cameras switch on cuts. Output is silent H.264 at 960 × 540, 24 fps. Blender builds the props; the desk renderer draws the frames and FFmpeg encodes them. This release does not do facial animation, collision simulation or photorealistic rendering.

[Scene format and export command](docs/format.md) · [Source and media credits](NOTICE.md) · [GPL-3.0-or-later](LICENSE)
