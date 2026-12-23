"""Draws a finished LTX-2.5 clip once more over itself, with IC-LoRA-Refine-Details.

Lightricks runs the add-on with all eight steps, with the clip as the guide. The sound stays as it is.
"""

FRAME_RATE = 24

# Noise of its own, so the pass does not repeat that of the two before it.
SEED_SHIFT = 3
STEP_SEED_SHIFT = 30000


def with_detail(base, lora, release_loras):
    """The pipeline with one more pass. `release_loras` takes the add-ons of the other passes off."""
    from ltx_core_mlx.utils.positions import compute_audio_positions, compute_video_positions
    from ltx_pipelines_mlx import distilled
    from ltx_pipelines_mlx.scheduler import LTX_2_5_DISTILLED_SIGMAS
    from ltx_pipelines_mlx.utils._orchestration import attach_pending_loras
    from ltx_pipelines_mlx.utils.helpers import create_noised_state
    from ltx_references import guide

    class Pipeline(base):
        words = None

        def _stage1(self, *args, **options):
            result = super()._stage1(*args, **options)
            self.words = result[0]

            return result

        def generate_two_stage(self, **options):
            video, audio = super().generate_two_stage(**options)

            return self.redrawn(video, audio, options["seed"]), audio

        def redrawn(self, video, audio, seed):
            release_loras()
            handle = attach_pending_loras(self.dit, [(lora["path"], lora["scale"])])
            dims = tuple(video.shape[2:])
            tokens, _ = self.video_patchifier.patchify(video)
            sound, length = self.audio_patchifier.patchify(audio)
            self.voices = []

            picture = create_noised_state(
                base_shape=tokens.shape,
                conditionings=[guide(video)],
                spatial_dims=dims,
                positions=compute_video_positions(*dims, frame_rate=FRAME_RATE),
                seed=seed + SEED_SHIFT,
                sigma=1.0,
                initial_latent=None,
                legacy_scalar_blend=True,
            )
            still = create_noised_state(
                base_shape=sound.shape,
                conditionings=[],
                spatial_dims=dims,
                positions=compute_audio_positions(length),
                seed=seed + SEED_SHIFT,
                initial_latent=sound,
                frozen=True,
            )
            result = self._run_denoise_loop(
                model=distilled.X0Model(self.dit),
                video_state=picture,
                audio_state=still,
                video_text_embeds=self.words.video_embeds,
                audio_text_embeds=self.words.audio_embeds,
                sigmas=list(LTX_2_5_DISTILLED_SIGMAS),
                video_cross_attention_mask=None,
                on_step=self._stepwise_hook(*dims, stage=3),
                seed=seed,
                ancestral=False,
                noise_seed_offset=STEP_SEED_SHIFT,
            )
            handle.detach()

            return self.video_patchifier.unpatchify(result.video_latent[:, : tokens.shape[1]], dims)

    return Pipeline
