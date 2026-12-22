"""LTX video with sound through ltx-2-mlx."""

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

    def generate(self, message):
        import mlx.core as mx
        from ltx_pipelines_mlx.distilled import DistilledPipeline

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
        images = message.get("images") or []

        # The video VAE works in groups of eight frames plus one.
        frames = round(message["seconds"] * FRAME_RATE / 8) * 8 + 1

        Pipeline(model_dir=self.path, low_memory=True).generate_and_save(
            prompt=message["prompt"],
            output_path=message["output"],
            width=message["width"],
            height=message["height"],
            num_frames=frames,
            frame_rate=FRAME_RATE,
            seed=message["seed"],
            image=images[0] if images else None,
        )

        mx.clear_cache()
