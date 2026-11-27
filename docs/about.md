# About ClayCue

English · [简体中文](about.zh-CN.md) · [Back to ClayCue](../README.md)

ClayCue is a 3D director’s desk with a set-building agent for people who already use a canvas to plan shots. A writer or director can settle a piece of blocking without asking the rest of the team to move their boards, references or shot notes into another app.

Take the loading-bay scene: two actors meet, first in a wide shot and then in a closer one. Would a rack beside the entrance get in the way? The agent can propose the rack and Blender can build it. The director can check both shots before accepting the prop; neither camera nor actor moves unless the director edits it. The [bundled take](../README.md) demonstrates that workflow with a labeled, fixed proposal, not a live model result.

For a team, the useful handoff is a pair of files. The MP4 goes on the board for review. The accompanying project keeps the meshes, marks and cuts so the next person can reopen the actual take. An existing board that accepts video needs no ClayCue plug-in to use the film. A team building its own canvas can implement a director card and attach both files to the same shot. Returning assets to that card automatically requires host development; it is not included in v0.1.0.

[Canvas integration guide](canvas-integration.md) · [Scene format](format.md)
