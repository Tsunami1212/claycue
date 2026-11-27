# Connect a canvas to ClayCue

English · [简体中文](canvas-integration.zh-CN.md) · [Back to ClayCue](../README.md)

The board owns the storyboard and its assets. ClayCue owns the actors, set and camera cuts inside one take. The boundary is a pair of files: the project is the editable source; the MP4 is a preview of one revision. A video alone cannot restore a camera or a mark.

The host examples below use the tools’ documented file formats and extension points. They are not a list of tested or certified ClayCue plug-ins. For a board using the sample files, download the raw `.canvas` file rather than saving the GitHub page as HTML.

| What you have | What works in v0.1.0 | Who does the last step? |
| --- | --- | --- |
| An existing board or workflow that accepts MP4 | Save the project, export the MP4 and attach the files | The person using the board |
| A local app with access to the saved project | Render a new MP4 with the supplied CLI | Your app stores the output and updates its card |
| A web canvas you can extend | Add a card with an edit-file attachment and a video attachment | You implement the card and uploads. Automatic launch into a particular scene and write-back are not shipped. |

## Try it without writing code

**Obsidian Canvas.** Download `loading-bay.mp4` and `loading-bay.json` from the [sample release](https://github.com/Tsunami1212/claycue/releases/tag/v0.1.0). In an empty vault, put both files **at the vault root**, alongside a downloaded copy of [the sample board](examples/loading-bay.canvas). Keep the filenames unchanged. Open `loading-bay.canvas` in Obsidian: the text card explains the shot, the MP4 is a media card, and the JSON is a file attachment. To change the take, start ClayCue and select that JSON with **打开** (Open). After editing, save the new project and export its matching MP4; attach both revisions to the board. An unrecognized JSON file need not have an inline preview. Video playback also depends on the device codec. See [Obsidian Canvas](https://obsidian.md/help/plugins/canvas), [accepted formats](https://obsidian.md/help/file-formats) and the [JSON Canvas file-node specification](https://jsoncanvas.org/spec/1.0/).

**ComfyUI.** Use the built-in [Load Video](https://docs.comfy.org/built-in-nodes/LoadVideo) node if available in your installation. Choose the exported MP4 through its file picker, or put the file in the ComfyUI input directory and select it. Connect its `VIDEO` output to a node that accepts that type. Keep the ClayCue JSON separately. It is neither a ComfyUI workflow nor an input to Load Video. Choosing a video does not itself run a downstream model.

**Another hosted board?** If it accepts video but rejects arbitrary JSON attachments, put the MP4 on the board and keep the project in an approved shared asset folder. Link that file in the shot notes with the same revision name. No extension API is required for that workflow. Without a documented host extension point, do not promise an embedded editor or automatic return.

## Build a director card in your own canvas

Here is a host-side record for a shot card. The field names below are a suggested design, **not a ClayCue API response**:

```json
{
  "id": "shot-07",
  "type": "director",
  "data": {
    "revision": 3,
    "sceneAssetId": "shot-07-r3-project",
    "previewAssetId": "shot-07-r3-video"
  }
}
```

1. Give the card actions to **download the editable project**, **attach a revision** and **play the last preview**. On a first take there may be no assets yet. Give the user the local launch command and an address to paste into a fresh tab. To resume, they download the card's JSON, then choose it with ClayCue’s Open control. Merely opening the desk shows its own local draft, not the scene belonging to that card.
2. On return, let the user pick the saved JSON and MP4 for that take. Use your existing asset uploader and access rules. After both uploads succeed, save their durable IDs together on the original node. Do not put embedded meshes in the board graph or use an expiring download URL as an asset ID.
3. Keep the previous revision playable until the replacement is complete. If the scene changes without a matching video, mark the preview stale. Use a revision check before replacing the pair so two editors cannot silently overwrite one another.

For [React Flow](https://reactflow.dev/learn/customization/custom-nodes), register a custom node with `nodeTypes`, render its controls and keep the references in [`node.data`](https://reactflow.dev/api-reference/types/node). If downstream nodes need the video, expose a source handle for the preview asset; the host still resolves the asset and decides which inputs can consume it.

For a [tldraw SDK](https://tldraw.dev/docs/shapes) app, register a director card with `ShapeUtil` and `shapeUtils`. Store the document reference in serializable shape properties. Put the MP4 in the host's [asset store](https://tldraw.dev/docs/assets) and reference it from the card or a video shape. This is an extension of **your** app, not a plug-in for the hosted tldraw site.

## Automate the render, not the model call

A desktop host, or a trusted local process you control, can export from a saved project today. From the ClayCue repository:

```sh
node scripts/export.mjs examples/loading-bay.json shot-07-r3.mp4
```

The output path must be new. The [exporter](../scripts/export.mjs) validates the scene and checks the finished video with ffprobe. Wait for exit code zero before attaching the MP4. Installed prerequisites are Node.js 22+, FFmpeg with `libx264` and ffprobe. This path renders meshes already in the project: it does not require Blender, an API key or a running ClayCue web service. In a desktop integration, pass paths as separate process arguments. A browser page cannot launch this CLI.

## Where a deeper integration starts

The [local server](../studio.py) listens on loopback. It checks the host and origin, rejects requests marked cross-site, requires a session header for writes and disallows framing (`frame-ancestors 'none'`). A link from a hosted canvas can itself be treated as cross-site; copying the address into a new tab works without granting the board access. Each team member’s `127.0.0.1` means their own machine.

v0.1.0 has no project deep link, `postMessage` bridge, callback or hosted multi-user API. If one-click open and return are requirements, implement a paired local companion or your own authenticated project service first. Scope each handoff to the user, project, node and revision, expire it, and make repeat deliveries update the same revision. Keep model credentials off the canvas and keep model submissions explicit. Do not disable the local protections or expose this server through a public tunnel.

To check a host adapter, reopen a returned project, move a prop, return both files and play the new preview from the same card. Removing that card should not delete a file used by another shot. For scene limits see [project format](format.md); for licensing see [LICENSE](../LICENSE).
