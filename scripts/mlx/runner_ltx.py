"""LTX video with sound through ltx-2-mlx."""

import os
import subprocess
import tempfile
import wave

import ltx_detail
import ltx_references as refs
from inputs import InputError

FRAME_RATE = 24

# Part of every macOS. The app's small ffmpeg cannot write the raw samples the library asks it for.
AFCONVERT = "/usr/bin/afconvert"

# Enough for tiles of the size the makers use, and less than drawing the clip takes.
FAST_DECODE_BUDGET_GB = "16"

# The model reads sound in short pieces, and a clip needs its last one whole.
SPARE_SOUND_SECONDS = 0.5


def load_track(path, target_sample_rate=16000, start_time=0.0, max_duration=None, mono=False):
    """Stands in for the library's reader. A track shorter than the clip goes on as silence."""
    import mlx.core as mx
    import numpy as np
    from ltx_core_mlx.utils.audio import AudioData

    channels = 1 if mono else 2

    with tempfile.TemporaryDirectory() as folder:
        plain = os.path.join(folder, "track.wav")
        sound = ["-f", "WAVE", "-d", f"LEI16@{target_sample_rate}", "-c", str(channels), "--mix"]
        result = subprocess.run([AFCONVERT, *sound, str(path), plain], capture_output=True, timeout=120)

        if result.returncode != 0:
            raise InputError("The audio track could not be read. Try a WAV or MP3 file.")

        with wave.open(plain, "rb") as file:
            file.setpos(min(int(start_time * target_sample_rate), file.getnframes()))
            wanted = file.getnframes()

            if max_duration is not None:
                wanted = int((max_duration + SPARE_SOUND_SECONDS) * target_sample_rate)

            raw = file.readframes(wanted)

    samples = np.frombuffer(raw, dtype="<i2").reshape(-1, channels).T.astype(np.float32) / 32768

    if max_duration is not None and samples.shape[1] < wanted:
        samples = np.pad(samples, ((0, 0), (0, wanted - samples.shape[1])))

    return AudioData(waveform=mx.array(samples)[None, :, :], sample_rate=target_sample_rate)


def use_plain_pipes():
    """ffmpeg reads "-" through a protocol the app's small build leaves out. "pipe:0" is the same input."""
    from ltx_core_mlx.model.video_vae import video_vae
    from ltx_pipelines_mlx.utils import blocks

    build = video_vae.build_ffmpeg_command

    def build_with_pipe(*args, **kwargs):
        return ["pipe:0" if part == "-" else part for part in build(*args, **kwargs)]

    video_vae.build_ffmpeg_command = build_with_pipe
    blocks.build_ffmpeg_command = build_with_pipe


# The distilled pipeline draws at half size first, then refines at full size in this many steps.
REFINE_STEPS = 3

# Saving decodes video and sound, which takes about as long as two refine steps.
SAVE_STEPS = 2

# The detail pass draws the whole clip again.
DETAIL_STEPS = 8


def first_pass(sigmas):
    """Sets the noise levels of the first pass and returns its number of steps."""
    from ltx_pipelines_mlx import distilled, scheduler

    # The pipeline reads this name again for every run.
    distilled.LTX_2_5_DISTILLED_SIGMAS = sigmas or scheduler.LTX_2_5_DISTILLED_SIGMAS

    return len(distilled.LTX_2_5_DISTILLED_SIGMAS) - 1


class FirstPassLoras:
    """LoRAs trained for the first pass only. They come off before the refine pass."""

    def __init__(self, loras):
        self.paths = {lora["path"] for lora in loras if lora.get("isFirstPass")}
        self.handles, self.others = [], []

    def watch(self, pipeline, keep_others=False):
        """The pipeline attaches all LoRAs in one call and forgets them. This keeps ours apart."""
        from ltx_pipelines_mlx.utils import _orchestration as parts

        attach = getattr(parts, "attach_all_loras", parts.attach_pending_loras)
        parts.attach_all_loras = attach
        parts.attach_pending_loras = attach

        if not self.paths and not keep_others:
            return

        def attach_apart(dit, loras):
            first = [lora for lora in loras if lora[0] in self.paths]
            others = [lora for lora in loras if lora[0] not in self.paths]

            if others:
                self.others.append(attach(dit, others))

            if first:
                self.handles.append(attach(dit, first))

            return (self.handles or self.others)[-1]

        parts.attach_pending_loras = attach_apart

        # Merged into the weights, a LoRA cannot come off again.
        pipeline.lora_mode = "unfused"

    def remove(self):
        while self.handles:
            self.handles.pop().detach()

    def remove_all(self):
        self.remove()

        while self.others:
            self.others.pop().detach()


class Engine:
    def __init__(self, send):
        self.send = send
        self.path = None

    def load(self, message):
        """The pipeline loads its parts one after the other during a run."""
        use_plain_pipes()
        self.path = message["path"]
        self.loras = message.get("loras") or []

    def references_of(self, message):
        """The pictures and voices of the prompt, for the add-on that reads them."""
        files = message.get("references") or []
        add_on = next((lora for lora in self.loras if lora.get("role") in ("slots", "sheet")), None)

        if not files:
            return refs.References()

        if add_on is None:
            raise InputError("LTX-2.5 needs an add-on for reference pictures. Choose one in the model settings.")

        def paths(kind):
            return [file["path"] for file in files if file["kind"] == kind]

        return refs.References(add_on["role"], add_on["path"], paths("image"), paths("audio"))

    def generate(self, message):
        import mlx.core as mx
        from ltx_core_mlx.guidance.nag import NAGConfig
        from ltx_pipelines_mlx import a2vid_two_stage
        from ltx_pipelines_mlx.a2vid_distilled import A2VidDistilledPipeline
        from ltx_pipelines_mlx.distilled import DistilledPipeline
        from ltx_pipelines_mlx.utils.types import ImageConditioningInput

        send, job = self.send, message["id"]
        first_steps = first_pass(message.get("sigmas"))
        detail = next((lora for lora in self.loras if lora.get("role") == "detail"), None)
        loras = [lora for lora in self.loras if lora is not detail]
        first_pass_loras = FirstPassLoras(loras)

        audio = message.get("audio")
        guidance = {}

        # There is no guidance pass here, so a negative prompt acts inside the attention.
        if message.get("negativePrompt"):
            guidance = {"negative_prompt": message["negativePrompt"], "nag": NAGConfig()}

        base = A2VidDistilledPipeline if audio else DistilledPipeline
        references = self.references_of(message)

        if references.images:
            refs.check(references)
            base = refs.with_references(base, references, load_track)

        # A sheet of references is drawn at the full size, in one pass.
        drawing_steps = first_steps + (0 if references.mode == "sheet" else REFINE_STEPS)
        total = drawing_steps + SAVE_STEPS

        if detail:
            total += DETAIL_STEPS
            base = ltx_detail.with_detail(base, detail, first_pass_loras.remove_all)

        class Pipeline(base):
            def generate_two_stage(self, **kwargs):
                """The audio pipeline does not pass a negative prompt on, so it joins here for both."""
                return super().generate_two_stage(**{**kwargs, **guidance})

            def _stepwise_hook(self, *args, stage=1, **kwargs):
                """The library calls this once per stage and the result after every step."""
                state = {"done": {1: 0, 2: first_steps}.get(stage, drawing_steps)}

                if stage != 1:
                    first_pass_loras.remove()

                # Progress counts from one and names the step that runs now.
                send("progress", id=job, step=state["done"] + 1, total=total)

                def on_step(*_args, **_kwargs):
                    state["done"] += 1
                    step = min(state["done"] + 1, total)
                    send("progress", id=job, step=step, total=total)

                return on_step

        mx.reset_peak_memory()
        anchors = [ImageConditioningInput.at(path, 0, 1.0) for path in message.get("images") or []]

        if message.get("endImage"):
            anchors.append(ImageConditioningInput.last(message["endImage"], 1.0))

        # The video VAE works in groups of eight frames plus one.
        frames = round(message["seconds"] * FRAME_RATE / 8) * 8 + 1

        pipeline = Pipeline(model_dir=self.path, low_memory=True)

        # Without a budget a decoder takes up to half of the Mac's memory, far more than the rest of the run.
        os.environ["LTX2_VAE_DECODE_BUDGET_GB"] = FAST_DECODE_BUDGET_GB

        if message.get("decoder") == "best":
            # Finer hair and skin. In tiles it takes many times longer, so the app checked the memory before.
            os.environ["LTX2_VAE_DECODE_BUDGET_GB"] = "1000"
            pipeline.video_decoder = "diffusion"

        first_pass_loras.watch(pipeline, keep_others=bool(detail))

        if loras:
            pipeline._pending_loras = [(lora["path"], lora["scale"]) for lora in loras]

        options = {}

        if audio:
            a2vid_two_stage.load_audio = load_track
            options = {"audio_path": audio}

        pipeline.generate_and_save(
            prompt=message["prompt"],
            output_path=message["output"],
            width=message["width"],
            height=message["height"],
            num_frames=frames,
            frame_rate=FRAME_RATE,
            seed=message["seed"],
            images=anchors or None,
            **options,
        )

        mx.clear_cache()
