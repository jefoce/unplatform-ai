"""LTX video with sound through ltx-2-mlx."""

import os

FRAME_RATE = 24


def use_plain_pipes():
    """ffmpeg reads "-" through a protocol the app's small build leaves out. "pipe:0" is the same input."""
    from ltx_core_mlx.model.video_vae import video_vae
    from ltx_pipelines_mlx.utils import blocks

    build = video_vae.build_ffmpeg_command

    def build_with_pipe(*args, **kwargs):
        return ["pipe:0" if part == "-" else part for part in build(*args, **kwargs)]

    video_vae.build_ffmpeg_command = build_with_pipe
    blocks.build_ffmpeg_command = build_with_pipe


# Steps of the distilled pipeline: a half-size pass, then a refine pass at full size.
STAGE_STEPS = (8, 3)

# Saving decodes video and sound, which takes about as long as two refine steps.
SAVE_STEPS = 2
TOTAL_STEPS = sum(STAGE_STEPS) + SAVE_STEPS


class Engine:
    def __init__(self, send):
        self.send = send
        self.path = None

    def load(self, message):
        """The pipeline loads its parts one after the other during a run."""
        use_plain_pipes()
        self.path = message["path"]
        self.loras = message.get("loras") or []

    def generate(self, message):
        import mlx.core as mx
        from ltx_core_mlx.guidance.nag import NAGConfig
        from ltx_pipelines_mlx.distilled import DistilledPipeline
        from ltx_pipelines_mlx.utils.types import ImageConditioningInput

        send, job = self.send, message["id"]

        class Pipeline(DistilledPipeline):
            def _stepwise_hook(self, *args, stage=1, **kwargs):
                """The library calls this once per stage and the result after every step."""
                state = {"done": 0 if stage == 1 else STAGE_STEPS[0]}

                # Progress counts from one and names the step that runs now.
                send("progress", id=job, step=state["done"] + 1, total=TOTAL_STEPS)

                def on_step(*_args, **_kwargs):
                    state["done"] += 1
                    step = min(state["done"] + 1, TOTAL_STEPS)
                    send("progress", id=job, step=step, total=TOTAL_STEPS)

                return on_step

        mx.reset_peak_memory()
        anchors = [ImageConditioningInput.at(path, 0, 1.0) for path in message.get("images") or []]

        if message.get("endImage"):
            anchors.append(ImageConditioningInput.last(message["endImage"], 1.0))

        # The video VAE works in groups of eight frames plus one.
        frames = round(message["seconds"] * FRAME_RATE / 8) * 8 + 1

        pipeline = Pipeline(model_dir=self.path, low_memory=True)

        # The diffusion decoder draws finer hair and skin. By default it cuts a clip into tiles above
        # half of the Mac's memory, which takes many times longer. The app checked the memory before.
        os.environ.pop("LTX2_VAE_DECODE_BUDGET_GB", None)

        if message.get("decoder") == "best":
            os.environ["LTX2_VAE_DECODE_BUDGET_GB"] = "1000"
            pipeline.video_decoder = "diffusion"

        if self.loras:
            pipeline._pending_loras = [(lora["path"], lora["scale"]) for lora in self.loras]

        options = {}

        # There is no guidance pass here, so a negative prompt acts inside the attention.
        if message.get("negativePrompt"):
            options = {"negative_prompt": message["negativePrompt"], "nag": NAGConfig()}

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
