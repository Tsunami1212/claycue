# Scene format and export

English · [简体中文](format.zh-CN.md) · [Back to ClayCue](../README.md)

A project is UTF-8 JSON. Open it with the file picker or save a copy from the header. The format tag is `claycue/1`. A project contains no session IDs, absolute mesh paths, external asset URLs or provider settings. Files made by ClayCue may include a random identifier in each mesh group; it identifies the group, not a credential.

Coordinates are in metres, Y up. Actors use a pair of ground marks written as `[x,z]`. Positions on frames zero and `frames-1` are the endpoints; the frames in between interpolate along the line. A stationary actor holds the mark. Shots contain `eye`, `target`, a vertical field of view in degrees and an inclusive `start` frame. The first shot starts at zero.

A set piece is either a group of boxes or an embedded base64 GLB. Each Blender group is one editable object in the scene; its individual triangles are not editable in the desk. The loader only accepts ClayCue's static triangle profile, not arbitrary downloaded GLBs. The portable [sample project](../examples/loading-bay.json) includes the generated meshes.

| Limit | Per document |
| --- | --- |
| Timeline | 24 to 480 frames at 24 fps |
| Actors, set pieces, shots | 12 actors, 48 set pieces, 32 shots |
| Geometry | 120,000 set triangles; up to 16 MiB for the file |
| One proposal | Up to 8 new groups and 512 expanded part instances |

## How the proposal becomes a set

The planner returns names, positions and shape parameters. Its only output operation is adding props. One group can contain boxes, cones, spheres, extrusions or sweeps, including bounded repeats. See the [actual plan for the inspection rack](../examples/inspection-plan.json). The Python interpreter checks dimensions, counts and geometry before Blender starts. Blender runs in background mode, writes a static mesh per group and records the byte count and checksum. Its input is data; the language model never supplies executable Python.

The desk binds each proposal to the scene it was designed for. Walking the timeline or orbiting the free camera does not edit the project. Editing a mark, importing a project, changing a cut or even undoing an edit invalidates the outstanding proposal. Accepting a preview is one undo step.

## Repeat the sample

Start the local studio. In another terminal, run:

```sh
node scripts/sample-take.mjs http://127.0.0.1:4173 my-take.mp4 my-scene.json
```

Both output filenames must be new. The command uses the bundled fixed proposal, runs Blender, checks that the actors and cameras are unchanged, and asks the studio to export the result. The exporter runs ffprobe before offering the download. No API Key is needed. To encode a different saved project directly, run `node scripts/export.mjs project.json new-take.mp4`.

The local service keeps temporary video files and job records, not a project library. Download anything you need before stopping it. Browser drafts are local to that browser and port. Do not expose the service through a public tunnel. It is designed for one person on their own computer, not a hosted multiuser deployment.
