# Engine fixtures

| File        | Source                                                                                        | License                                    |
| ----------- | --------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `photo.jpg` | 1360x768 real photo with one clear face, supplied by the project owner for the engine checks. | Repository license. Provenance note below. |
| `gray.jpg`  | Flat gray image used by the colorize row.                                                     | Generated, no third-party content.         |
| `clip.mp4`  | 2 s 640x360 `testsrc2` clip used by the video tools.                                          | Generated, no third-party content.         |

`photo.jpg` is the face fixture. The smoke must detect at least one face on it and the
faces restorer must change the face area while leaving the old blank image untouched.

Provenance: `photo.jpg` was added by the project owner in commit `6c9de72c3`. No
independent license document is on file. It is used only as a local engine fixture and
should be replaced with a CC0 portrait when one can be fetched.
