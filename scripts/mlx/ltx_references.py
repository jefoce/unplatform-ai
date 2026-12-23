"""Reference pictures, voices and a detail pass for LTX-2.5. Each needs an add-on LoRA made for it.

"slots": LTX-2.5-Multiple-Subject-Reference. Every picture is a short still clip before the start,
    marked with a learned number. Follows github.com/liconstudio/ComfyUI-LTX2.5-MSR.
"sheet": IC-LoRA-Ingredients. All pictures on one black sheet, held for the whole clip.
"detail": IC-LoRA-Refine-Details. The finished clip is drawn once more over itself.
"""

import math
from dataclasses import dataclass, field

from inputs import InputError

FRAME_RATE = 24
MAX_SLOTS, MAX_VOICES, MAX_ON_SHEET = 5, 2, 6

# A picture of a slot, as frames of a still clip.
STILL_FRAMES = 33

# Each voice has a window of its own before the clip.
VOICE_SECONDS, VOICE_GAP = 5.0, 0.04
IMAGE_SLOTS = "diffusion_model.reference_slot_embedding."
VOICE_SLOTS = "diffusion_model.reference_audio_slot_embedding."


@dataclass
class References:
    mode: str = ""
    path: str = ""
    images: list = field(default_factory=list)
    voices: list = field(default_factory=list)


def check(references):
    if references.mode == "slots" and len(references.images) > MAX_SLOTS:
        raise InputError(f"This add-on takes up to {MAX_SLOTS} reference pictures")

    if references.mode == "sheet" and len(references.images) > MAX_ON_SHEET:
        raise InputError(f"This add-on takes up to {MAX_ON_SHEET} reference pictures")

    if references.voices and references.mode != "slots":
        raise InputError("This add-on takes no reference voices")

    if len(references.voices) > min(MAX_VOICES, len(references.images)):
        raise InputError("Each reference voice belongs to the picture with the same number, for the first two pictures")


def open_upright(path):
    from PIL import Image, ImageOps

    with Image.open(path) as image:
        if image.mode in ("RGBA", "LA", "P"):
            cut = image.convert("RGBA")

            return ImageOps.exif_transpose(cut)

        return ImageOps.exif_transpose(image).convert("RGB")


def flat(image, colour):
    from PIL import Image

    if image.mode != "RGBA":
        return image

    page = Image.new("RGB", image.size, colour)
    page.paste(image, mask=image.getchannel("A"))

    return page


def shape_of(width, height):
    ratio = width / height

    return "wide" if ratio >= 1.25 else "high" if ratio <= 0.8 else "square"


def on_white(path, width, height):
    """A large picture of a similar shape fills the frame. Any other is shown whole, on white."""
    from PIL import Image, ImageOps

    image = flat(open_upright(path), "white")
    is_similar = shape_of(*image.size) == shape_of(width, height)
    is_small = image.width <= width and image.height <= height

    if is_similar and not is_small:
        return ImageOps.fit(image, (width, height), Image.Resampling.BILINEAR)

    return ImageOps.pad(image, (width, height), Image.Resampling.BILINEAR, color="white")


def sheet_of(paths, width, height):
    """One panel per picture on black, in the grid that shows them largest."""
    from PIL import Image, ImageOps

    images = [flat(open_upright(path), "black") for path in paths]
    gap = max(8, min(width, height) // 40)

    def panel(columns):
        rows = math.ceil(len(images) / columns)

        return (width - gap * (columns + 1)) // columns, (height - gap * (rows + 1)) // rows

    def shown(columns):
        wide, high = panel(columns)

        return sum(min(wide / image.width, high / image.height) ** 2 * image.width * image.height for image in images)

    columns = max(range(1, len(images) + 1), key=shown)
    wide, high = panel(columns)
    page = Image.new("RGB", (width, height), "black")

    for index, image in enumerate(images):
        spot = (gap + index % columns * (wide + gap), gap + index // columns * (high + gap))
        page.paste(ImageOps.pad(image, (wide, high), Image.Resampling.LANCZOS, color="black"), spot)

    return page


def still_clip(image, frames):
    """A picture as the clip the video encoder reads: (1, 3, frames, height, width) from -1 to 1."""
    import mlx.core as mx
    import numpy as np

    pixels = mx.array(np.asarray(image, dtype=np.float32) / 127.5 - 1).transpose(2, 0, 1)

    return mx.repeat(pixels[None, :, None], frames, axis=2)


def slot_mark(state, prefix, number):
    """The learned mark of slot 1, 2, 3 and so on."""
    import mlx.core as mx
    from mlx import nn

    part = {name[len(prefix) :]: value.astype(mx.float32) for name, value in state.items() if name.startswith(prefix)}

    if not part:
        raise InputError("The reference add-on is not the one this app knows. Download it again.")

    place = mx.array([number / 16.0])
    waves = place * part["frequencies"]
    features = mx.concatenate([place, mx.sin(waves), mx.cos(waves)])
    hidden = nn.silu(part["net.0.weight"] @ features + part["net.0.bias"])

    return part["net.2.weight"] @ hidden + part["net.2.bias"]


def tokens_of(latent):
    return latent.transpose(0, 2, 3, 4, 1).reshape(1, -1, latent.shape[1])


def guide(latent, shift_frames=0):
    """Clean tokens the model looks at while it draws. They never reach the clip."""
    import mlx.core as mx
    from ltx_core_mlx.conditioning.types.reference_video_cond import VideoConditionByReferenceLatent
    from ltx_core_mlx.utils.positions import compute_video_positions

    places = compute_video_positions(*latent.shape[2:], frame_rate=FRAME_RATE)
    places = places + mx.array([shift_frames / FRAME_RATE, 0.0, 0.0])

    return VideoConditionByReferenceLatent(reference_latent=tokens_of(latent), reference_positions=places)


def voice_guides(pipeline, references, state, load_track):
    """Voice n stands in the window of picture n, before the clip."""
    from ltx_core_mlx.conditioning.types.reference_audio_cond import AudioConditionByReferenceLatent
    from ltx_core_mlx.model.audio_vae import encode_audio
    from ltx_core_mlx.utils.positions import compute_audio_positions
    from ltx_pipelines_mlx.utils.blocks import AudioConditioner

    if not references.voices:
        return []

    def encode(encoder, processor):
        import mlx.core as mx

        found = []

        for path in references.voices:
            sound = load_track(path)
            samples = sound.waveform[..., : int(VOICE_SECONDS * sound.sample_rate)]
            latent = encode_audio(samples, sound.sample_rate, encoder, processor)
            mx.eval(latent)
            found.append(latent)

        return found

    guides = []

    for index, latent in enumerate(AudioConditioner(pipeline.model_dir)(encode)):
        tokens, length = pipeline.audio_patchifier.patchify(latent)
        length = min(length, int((VOICE_SECONDS * 100 + 3) / 4))
        window_end = -(len(references.images) - index - 1) * VOICE_SECONDS - VOICE_GAP
        places = compute_audio_positions(length) + window_end - (4 * length - 3) / 100
        marked = tokens[:, :length] + slot_mark(state, VOICE_SLOTS, index + 1).astype(tokens.dtype)
        guides.append(AudioConditionByReferenceLatent(patchified=marked, positions=places))

    return guides


def with_references(base, references, load_track):
    """The distilled pipeline, with references in both of its passes."""
    import mlx.core as mx

    class Pipeline(base):
        voices = None
        state = None

        def slot_guides(self, height, width):
            count, guides = len(references.images), []

            for index, path in enumerate(references.images):
                clip = still_clip(on_white(path, width * 32, height * 32), STILL_FRAMES)
                latent = self.vae_encoder.encode(clip)
                mark = slot_mark(self.state, IMAGE_SLOTS, index + 1).astype(latent.dtype)
                latent = latent + mark.reshape(1, -1, 1, 1, 1)
                mx.eval(latent)
                guides.append(guide(latent, shift_frames=index - count))

            return guides

        def picture_guides(self, dims):
            frames, height, width = dims

            if references.mode == "slots":
                self.state = self.state or mx.load(references.path)

                return self.slot_guides(height, width)

            sheet = sheet_of(references.images, width * 32, height * 32)
            latent = self.vae_encoder.encode(still_clip(sheet, 8 * (frames - 1) + 1))
            mx.eval(latent)

            return [guide(latent)]

        def _stage1_video_conditionings(self, spatial_dims):
            guides = self.picture_guides(spatial_dims)

            if self.voices is None:
                self.voices = voice_guides(self, references, self.state or {}, load_track)

            return [*super()._stage1_video_conditionings(spatial_dims), *guides]

        def _stage2(self, stage1, video_upscaled, *, extra_conditionings, **options):
            guides = self.picture_guides(tuple(video_upscaled.shape[2:]))

            return super()._stage2(stage1, video_upscaled, extra_conditionings=[*extra_conditionings, *guides], **options)

        def _run_denoise_loop(self, *, audio_state, **options):
            """The voices stand next to the sound of the clip for the length of one pass."""
            length = audio_state.latent.shape[1]

            for voice in self.voices or []:
                audio_state = voice.apply(audio_state, length)

            result = super()._run_denoise_loop(audio_state=audio_state, **options)
            result.audio_latent = result.audio_latent[:, :length]

            return result

        def generate_two_stage(self, **options):
            if references.mode == "slots":
                return super().generate_two_stage(**options)

            # Ingredients was trained at the full size, so the first pass is the only one.
            size = (options["height"] * 2, options["width"] * 2, options["num_frames"])
            kept = {name: options.get(name) for name in ("frame_rate", "seed", "negative_prompt", "nag")}
            nothing = {
                "stage1_steps": None,
                "image": None,
                "images": None,
                "prompt_relay": None,
                "generated_keyframes": 0,
                "enable_teacache": False,
            }
            stage1, *_ = self._stage1(options["prompt"], *size, **kept, **nothing)
            video = self.video_patchifier.unpatchify(stage1.video_tokens, stage1.latent_dims)

            return video, self.audio_patchifier.unpatchify(stage1.audio_tokens)

    return Pipeline
