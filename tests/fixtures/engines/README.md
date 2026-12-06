# Engine fixtures

| File        | Source                                                                                        | License                                      |
| ----------- | --------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `photo.jpg` | 1360x768 real photo with one clear face, supplied by the project owner for the engine checks. | Repository license. Not third-party content. |
| `gray.jpg`  | Flat gray image used by the colorize row.                                                     | Generated, no third-party content.           |
| `clip.mp4`  | 2 s 640x360 `testsrc2` clip used by the video tools.                                          | Generated, no third-party content.           |

`photo.jpg` is the face fixture. The smoke must detect at least one face on it and the
faces restorer must change the face area while leaving the old blank image untouched.
