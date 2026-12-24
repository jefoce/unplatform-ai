"""MiniMax-H3 video with sound through mlx-gen."""

import os
import tempfile

from inputs import InputError, crop_to

FRAME_RATE = 24

# A second for the first-time setup and the decode of picture and sound, counted as steps.
SAVE_STEPS = 1

# The library keeps freed memory for reuse, up to this much.
CACHE_LIMIT_BYTES = 10**9


def frames_for(seconds):
    """The next frame count the video VAE accepts, 17n + 5, within the 5 to 14 seconds it makes."""
    from mflux.models.minimax_h3.latent_creator.h3_layout import MAX_NUM_FRAMES, MIN_NUM_FRAMES, align_num_frames

    wanted = min(max(round(seconds * FRAME_RATE), MIN_NUM_FRAMES), MAX_NUM_FRAMES)

    return align_num_frames(wanted)


def use_bundled_encoder():
    """The app's small ffmpeg lacks what the library asks for. Without one it uses PyAV, which it brings."""
    import shutil
    import types

    from mflux.utils import video_util

    tools = {name: getattr(shutil, name) for name in dir(shutil) if not name.startswith("_")}
    tools["which"] = lambda *_args, **_kwargs: None
    video_util.shutil = types.SimpleNamespace(**tools)


def shift_of(sigmas):
    """Time shift behind the noise levels of a speed LoRA. None keeps the model's own, 12."""
    if not sigmas or len(sigmas) < 3:
        return None

    level, position = sigmas[1], 1 - 1 / (len(sigmas) - 1)

    return round(level * (1 - position) / (position * (1 - level)), 2)


class Engine:
    def __init__(self, send):
        self.send = send
        self.model = None

    def load(self, message):
        self.loras = message.get("loras") or []
        self.reference_path = next((lora["path"] for lora in self.loras if lora.get("role") == "reference-model"), None)

        if self.reference_path:
            self.load_with_references(message)
        else:
            self.load_plain(message)

    def load_with_references(self, message):
        """The transformer made for references. The other parts stay those of the installed model."""
        import mlx.core as mx
        from h3_ref_model import ReferenceH3

        mx.set_cache_limit(CACHE_LIMIT_BYTES)
        loras = [lora for lora in self.loras if lora["path"] != self.reference_path]

        self.model = ReferenceH3(
            self.reference_path,
            model_path=message["path"],
            lora_paths=[lora["path"] for lora in loras] or None,
            lora_scales=[lora["scale"] for lora in loras] or None,
        )

    def load_plain(self, message):
        import mlx.core as mx
        from mflux.models.common.config import ModelConfig
        from mflux.models.minimax_h3.variants.minimax_h3 import MiniMaxH3

        mx.set_cache_limit(CACHE_LIMIT_BYTES)
        loras = self.loras

        self.model = MiniMaxH3(
            model_config=ModelConfig.minimax_h3(),
            model_path=message["path"],
            quantize=message.get("bits"),
            lora_paths=[lora["path"] for lora in loras] or None,
            lora_scales=[lora["scale"] for lora in loras] or None,
            # Reads each block from disk at every step: slower by a few percent, a third of the memory.
            stream_blocks=bool(message.get("stream")),
        )

    def generate(self, message):
        if self.reference_path:
            self.generate_with_references(message)
        else:
            self.generate_plain(message)

    def generate_with_references(self, message):
        import h3_references as refs
        import h3_two_sizes as two_sizes
        import mlx.core as mx

        width, height, steps = message["width"], message["height"], message["steps"]
        total = steps + SAVE_STEPS
        use_bundled_encoder()
        mx.reset_peak_memory()

        def on_step(step):
            self.send("progress", id=message["id"], step=step + 1, total=total)

        speed = next((lora for lora in self.loras if lora.get("role") == "reference-speed"), {})

        def read(width, height):
            return refs.read(message["references"], width, height, message["seconds"])

        clip = {
            "prompt": message["prompt"],
            "width": width,
            "height": height,
            "frames": frames_for(message["seconds"]),
            "seed": message["seed"],
            "knots": message.get("sigmas"),
            "on_step": on_step,
        }

        if message.get("draft"):
            frames, audio = two_sizes.draw(self.model, message["draft"], read=read, **clip)
        else:
            is_renoised = speed.get("isRenoised") is True and bool(message.get("sigmas"))
            frames, audio = self.model.generate_from(
                read(width, height), steps=steps, is_renoised=is_renoised, **clip
            )

        self.save(self.model.video_of(frames, audio, message), message["output"])
        mx.clear_cache()

    def generate_plain(self, message):
        import mlx.core as mx

        if message.get("endImage"):
            raise InputError("This engine has no end frame for MiniMax-H3 yet")

        steps, job = message["steps"], message["id"]
        total = steps + SAVE_STEPS
        images = message.get("images") or []

        def on_progress(event):
            # Progress counts from one and names the step that runs now.
            if event.phase in ("start", "denoise", "decode"):
                self.send("progress", id=job, step=min(event.step + 1, total), total=total)

        width, height = message["width"], message["height"]
        use_bundled_encoder()
        mx.reset_peak_memory()

        with tempfile.TemporaryDirectory() as folder:
            # The library stretches a picture of another shape onto the clip.
            start = crop_to(images[0], width, height, folder) if images else None

            video = self.model.generate_video(
                seed=message["seed"],
                prompt=message["prompt"],
                width=width,
                height=height,
                num_frames=frames_for(message["seconds"]),
                num_inference_steps=steps,
                video_shift=shift_of(message.get("sigmas")),
                image_path=start,
                progress_callback=on_progress,
                # The decode needs the room more than the next run needs a warm start.
                release_transformer=True,
            )

        self.save(video, message["output"])
        mx.clear_cache()

    def save(self, video, output):
        """The library adds a number when the file exists, and a side file when sound fails."""
        saved = str(video.save(output, overwrite=True, validate_health=False))
        silent = os.path.splitext(output)[0] + ".wav"

        if os.path.exists(silent):
            os.remove(silent)
            raise RuntimeError("The sound could not be added to the video")

        if saved != output:
            os.replace(saved, output)
