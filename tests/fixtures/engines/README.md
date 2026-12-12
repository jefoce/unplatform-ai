# Engine fixtures

| File            | Source                                                                                        | License                                    |
| --------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `photo.jpg`     | 1360x768 real photo with one clear face, supplied by the project owner for the engine checks. | Repository license. Provenance note below. |
| `face-16x9.jpg` | 1398x786 16:9 crop of a project-generated portrait with a clear 3/4 face.                     | Generated, no third-party content.         |
| `gray.jpg`      | Flat gray image used by the colorize cancel row.                                              | Generated, no third-party content.         |
| `gray-face.jpg` | 1398x786 grayscale copy of `face-16x9.jpg` used by the colorize check.                        | Generated, no third-party content.         |
| `clip.mp4`      | 2 s 640x360 `testsrc2` clip used by the video tools.                                          | Generated, no third-party content.         |

`face-16x9.jpg` is the Faces fixture. The smoke must detect at least one face on it and
the faces restorer must change the face area while leaving the old blank image untouched.
Its width more than double its height keeps a 16:9 face in the smoke. The face detect unit
test feeds a known box to prove the letterbox offset is mapped back to image pixels.

Provenance: `face-16x9.jpg` is a top crop of the project's own generated image supplied
by the project owner as `p28-2.png`. No third-party content is included.

`photo.jpg` was added by the project owner in commit `6c9de72c3`. No independent license
document is on file. It is used only as a local engine fixture and should be replaced with
a CC0 portrait when one can be fetched.

`gray-face.jpg` is `face-16x9.jpg` passed through sharp `greyscale()`, so it is fully
neutral and comes from the same project-generated portrait. The colorize check runs DDColor
on it with PNG output. It passes only when the output keeps the input L (mean |delta L| at
most 4 levels, mean L within 2 percent), keeps a real but modest chroma (mean |a| and |b|
each between 1 and 45 Lab units) and clamps at most 1 percent of the ab bytes.
