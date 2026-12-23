"""Pictures, videos and sounds a MiniMax-H3 prompt refers to, in the form the model reads.

Follows the official pipeline: every reference is described to the text encoder in the order given,
and its latents stand in front of the clip on one shared clock.
"""

import math
import re
from dataclasses import dataclass, field

from inputs import InputError

FRAME_RATE = 24
SOUND_RATE = 32000
MULTIPLE = 32
MAX_FILES, MAX_IMAGES, MAX_VIDEOS, MAX_SOUNDS = 12, 9, 3, 3
MAX_SECONDS, MIN_SECONDS = 15, 2

# The text encoder sees two frames of a video per second, in pairs.
SEEN_PER_SECOND = 2
MAX_SEEN_PIXELS = 25165824

# (short side of the clip up to, short side of a picture, short side and pixels of a video)
# Pika gives the first row for 480. It serves 544 too, because the larger pictures take four times as long.
SIZES = ((544, 1024, 480, 399360), (768, 2048, 768, 1032192))


@dataclass
class Reference:
    kind: str
    frames: list = field(default_factory=list)
    sound: object = None

    @property
    def has_sound(self):
        return self.sound is not None


def sizes_for(width, height):
    return next((sizes for sizes in SIZES if sizes[0] >= min(width, height)), SIZES[-1])


def read_image(path, short_side):
    from PIL import Image, ImageOps

    with Image.open(path) as image:
        upright = ImageOps.exif_transpose(image).convert("RGB")

    if max(upright.size) > 4 * min(upright.size):
        raise InputError("A reference picture may be at most four times as wide as it is high, or the other way round")

    scale = short_side / min(upright.size)
    size = tuple(max(MULTIPLE, round(side * scale / MULTIPLE) * MULTIPLE) for side in upright.size)

    return upright.resize(size, Image.Resampling.LANCZOS)


def read_sound(path, seconds):
    """Stereo samples (2, n), or None when the file has no sound."""
    import av
    import numpy as np

    with av.open(str(path)) as file:
        if not file.streams.audio:
            return None

        resampler = av.audio.resampler.AudioResampler(format="fltp", layout="stereo", rate=SOUND_RATE)
        parts, count = [], 0

        for frame in file.decode(file.streams.audio[0]):
            parts += [part.to_ndarray() for part in resampler.resample(frame)]
            count = sum(part.shape[-1] for part in parts[-1:]) + count

            if count >= seconds * SOUND_RATE:
                break

        parts += [part.to_ndarray() for part in resampler.resample(None)]

    if not parts:
        return None

    return np.concatenate(parts, axis=-1).astype(np.float32)[:, : round(seconds * SOUND_RATE)]


def read_frames(path, seconds, short_side, max_pixels):
    """Frames at 24 per second, on a canvas of the video's own shape."""
    import av
    import numpy as np
    from mflux.models.minimax_h3.latent_creator.h3_layout import resolve_canvas_size
    from PIL import Image

    with av.open(str(path)) as file:
        if not file.streams.video:
            raise InputError("A reference video has no picture")

        stream = file.streams.video[0]
        rate = float(stream.average_rate or stream.base_rate or 0)

        if rate <= 0:
            raise InputError("A reference video has no frame rate")

        frames, size = [], None

        for frame in file.decode(stream):
            if size is None:
                height, width = resolve_canvas_size(frame.width, frame.height, MULTIPLE, short_side, max_pixels)
                size = (width, height)

            frames.append(frame.to_image().resize(size, Image.Resampling.LANCZOS))

            if len(frames) >= math.ceil(seconds * rate):
                break

    # Every frame is held until the next one is due.
    due = np.floor(np.arange(len(frames) + 1) * FRAME_RATE / rate + 0.5).astype(int)
    even = [frame for index, frame in enumerate(frames) for _ in range(due[index + 1] - due[index])]

    return even[: round(seconds * FRAME_RATE)]


def seconds_of(path, kind):
    import av

    with av.open(str(path)) as file:
        streams = file.streams.video if kind == "video" else file.streams.audio
        stream = streams[0] if streams else None

        if stream is None:
            raise InputError(f"A reference {kind} file has no {'picture' if kind == 'video' else 'sound'}")

        if stream.duration is not None and stream.time_base:
            return float(stream.duration * stream.time_base)

        return (file.duration or 0) / av.time_base


def check(files):
    """The limits the model was trained with, before anything slow starts."""
    counts = {kind: sum(file["kind"] == kind for file in files) for kind in ("image", "video", "audio")}

    if counts["image"] > MAX_IMAGES or counts["video"] > MAX_VIDEOS or counts["audio"] > MAX_SOUNDS:
        raise InputError(f"MiniMax-H3 takes up to {MAX_IMAGES} pictures, {MAX_VIDEOS} videos and {MAX_SOUNDS} sounds")

    if len(files) > MAX_FILES:
        raise InputError(f"MiniMax-H3 takes up to {MAX_FILES} references in all")

    if counts["image"] + counts["video"] == 0:
        raise InputError("MiniMax-H3 needs at least one reference picture or video next to a sound")

    for kind in ("video", "audio"):
        lengths = [seconds_of(file["path"], kind) for file in files if file["kind"] == kind]

        if any(length < MIN_SECONDS for length in lengths):
            raise InputError(f"Each reference {kind} must be at least {MIN_SECONDS} seconds long")

        if sum(lengths) > MAX_SECONDS + 0.1:
            raise InputError(f"All reference {kind} files together may be {MAX_SECONDS} seconds long")


def read(files, width, height, seconds):
    """References in the order given. A video longer than the clip is cut to the clip."""
    check(files)
    _, picture_side, video_side, video_pixels = sizes_for(width, height)
    references = []

    for file in files:
        kind, path = file["kind"], file["path"]

        if kind == "image":
            references.append(Reference(kind, [read_image(path, picture_side)]))
        elif kind == "video":
            frames = read_frames(path, seconds, video_side, video_pixels)
            references.append(Reference(kind, frames, read_sound(path, seconds)))
        else:
            references.append(Reference(kind, [], read_sound(path, seconds)))

    return references


def name_tags(prompt, references):
    """@Image1 becomes <Picture 1>. The sound of a video takes a sound number, as the model counts it."""
    names, seen, spoken = {}, {"image": 0, "video": 0, "audio": 0}, 0

    for reference in references:
        spoken += int(reference.has_sound)
        seen[reference.kind] += 1
        number = seen[reference.kind]

        if reference.kind == "image":
            names[f"image{number}"] = f"<Picture {number}>"
        elif reference.kind == "video":
            names[f"video{number}"] = f"<Video {number}>"
        else:
            names[f"audio{number}"] = f"<Audio {spoken}>"

    def name(match):
        return names.get(f"{match[1]}{match[2]}".lower(), match[0])

    return re.sub(r"@(image|video|audio)\s?(\d+)\b", name, prompt, flags=re.IGNORECASE)


def video_blocks(frames):
    """Pairs of frames the text encoder sees, each with its time."""
    stride = FRAME_RATE // SEEN_PER_SECOND
    seen = frames[::stride]
    times = [index / SEEN_PER_SECOND for index in range(len(seen))]

    if len(seen) % 2:
        seen, times = [*seen, seen[-1]], [*times, times[-1]]

    pairs = zip(seen[::2], seen[1::2])

    return [((times[2 * index] + times[2 * index + 1]) / 2, pair) for index, pair in enumerate(pairs)], len(seen)


def pair_patches(pair, count):
    """One pair of frames as the vision encoder reads it. A single picture is its own pair."""
    import numpy as np
    from mflux.models.minimax_h3.model.h3_text_encoder.qwen3_vl_vision_model import preprocess_image

    limits = {"min_pixels": max(1024, 4096 // count), "max_pixels": MAX_SEEN_PIXELS // count}
    (first, grid), (second, _) = (preprocess_image(frame, **limits) for frame in pair)
    # Each patch holds colour, then time, then its pixels.
    first, second = (patches.reshape(len(patches), 3, 2, -1) for patches in (first, second))

    return np.ascontiguousarray(np.stack([first[:, :, 0], second[:, :, 1]], axis=2).reshape(len(first), -1)), grid
