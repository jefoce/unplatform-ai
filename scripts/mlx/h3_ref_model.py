"""MiniMax-H3 with references: the official ref2va pipeline on top of mlx-gen's model."""

import h3_references as refs
from h3_ref_weights import load_transformer
from h3_two_sizes import work_in_pieces

from mflux.models.common.config.model_config import ModelConfig
from mflux.models.minimax_h3.latent_creator import h3_layout as layout
from mflux.models.minimax_h3.minimax_h3_initializer import MiniMaxH3Initializer
from mflux.models.minimax_h3.variants.minimax_h3 import MiniMaxH3, prompt_sections_present

# Section names of a prompt with references. A plain prompt becomes the description.
SECTIONS = ("subject_definitions:", "summary:", "retention_analysis:", "detailed_description:")


def composed(prompt):
    text = prompt.strip()
    has_sections = prompt_sections_present(text) or any(section in text for section in SECTIONS)

    return text if has_sections else f"detailed_description: {text}"


def shifted(level, shift):
    return shift * level / (1 + (shift - 1) * level)


def frame_grid(height, width, patch):
    return layout._frame_position_grid(height, width, patch[1], patch[2])


def packed_layout(tags, blocks, clip, patch):
    """Row positions of [text | references | clip sound | clip picture] on one clock.

    blocks: per reference ("image" | "video" | "audio", its latent (frames, height, width), its sound length)
    clip: (frames, height, width, sound length)
    """
    import mlx.core as mx
    import numpy as np

    count = len(tags)
    text = np.zeros((count, 3))
    text[:, 0] = np.arange(count)
    rows, kinds = [text], [np.asarray(tags)]
    clock = float(count)
    clip_grid, clip_widths = frame_grid(clip[1], clip[2], patch)

    def add_sound(length, widths):
        times = np.tile(clock + np.arange(length), 2)
        sides = np.repeat([float(widths[0]), float(widths[-1])], length)
        rows.append(np.stack([times, np.zeros(2 * length), sides], axis=-1))
        kinds.append(np.full(2 * length, layout.AUDIO_TAG))

    def add_picture(times, grid):
        rows.append(np.concatenate([np.repeat(times, len(grid))[:, None], np.tile(grid, (len(times), 1))], axis=-1))
        kinds.append(np.full(len(times) * len(grid), layout.VIDEO_TAG))

    for kind, shape, sound in blocks:
        grid, widths = frame_grid(shape[1], shape[2], patch) if shape else (None, clip_widths)

        if sound:
            add_sound(sound, widths)

        if kind == "image":
            add_picture(np.array([clock]), grid)
            clock += 1
        elif kind == "video":
            add_picture(layout._temporal_position_grid(shape[0], clock), grid)
            spans = [layout._ROPE_FRAMES_PER_LATENT[index % 5] for index in range(shape[0])]
            clock += max(float(sound), sum(layout._ROPE_FRAME_RESCALE * span for span in spans))
        else:
            clock += sound

    before = np.concatenate(kinds[1:]) if len(kinds) > 1 else np.zeros(0)
    add_sound(clip[3], clip_widths)
    add_picture(layout._temporal_position_grid(clip[0], clock), clip_grid)

    kinds = np.concatenate(kinds).astype(np.int32)
    is_text = np.arange(len(kinds)) < count

    def places(tag):
        return mx.array(np.flatnonzero(~is_text & (kinds == tag)).astype(np.int32))

    return layout.H3PackedLayout(
        position_ids=mx.array(np.concatenate(rows).astype(np.float32)),
        token_tags=mx.array(kinds),
        video_indices=places(layout.VIDEO_TAG),
        audio_indices=places(layout.AUDIO_TAG),
        text_indices=mx.array(np.arange(count, dtype=np.int32)),
        num_condition_video_rows=int((before == layout.VIDEO_TAG).sum()),
        num_condition_audio_rows=int((before == layout.AUDIO_TAG).sum()),
    )


class ReferenceH3(MiniMaxH3):
    """The parts stay those of the installed MiniMax-H3. Only the transformer comes from another file."""

    def __init__(self, transformer_path, **options):
        MiniMaxH3Initializer.load_transformer = staticmethod(lambda model: load_transformer(model, transformer_path))
        super().__init__(model_config=ModelConfig.minimax_h3(), **options)
        work_in_pieces(self.vae)

    def encode_words(self, prompt, references):
        """The text encoder sees every picture in its place, and only the name of a sound."""
        import mlx.core as mx
        import numpy as np
        from mflux.models.minimax_h3.model.h3_text_encoder import qwen3_vl_model as names
        from mflux.models.minimax_h3.model.h3_text_encoder.qwen3_vl_vision_model import preprocess_image

        tokenizer = self.tokenizers["minimax_h3"].tokenizer
        ids, tags, patches, grids = [], [], [], []
        seen = {"image": 0, "video": 0, "audio": 0}

        def say(text):
            words = tokenizer(text, add_special_tokens=False)["input_ids"]
            ids.extend(words)
            tags.extend([layout.TEXT_TAG] * len(words))

        def show(part, grid):
            patches.append(part)
            grids.append(grid)
            tokens = grid[0] * grid[1] * grid[2] // self.conditioner.spatial_merge_size**2
            # A frame of a video has a token of its own, which the picture replaces all the same.
            ids.extend([names.VISION_START_TOKEN_ID] + [names.IMAGE_TOKEN_ID] * tokens + [names.VISION_END_TOKEN_ID])
            tags.extend([layout.VIDEO_TAG] * (tokens + 2))

        for reference in references:
            if reference.has_sound:
                seen["audio"] += 1
                say(f"<Audio {seen['audio']}>: ")

            if reference.kind == "image":
                seen["image"] += 1
                say(f"<Picture {seen['image']}>: ")
                show(*preprocess_image(reference.frames[0]))
            elif reference.kind == "video":
                seen["video"] += 1
                say(f"<Video {seen['video']}>: ")
                pairs, count = refs.video_blocks(reference.frames)

                for time, pair in pairs:
                    say(f"<{time:.1f} seconds>")
                    show(*refs.pair_patches(pair, count))

        say(prompt)
        words = self.conditioner.encode(np.array(ids, dtype=np.int32), patches or None, grids or None)
        words = words.astype(ModelConfig.precision)
        mx.eval(words)

        return words, tags

    def encode_picture(self, frames):
        """The recipe of the release: a fixed seed, and half precision before the scaling."""
        import mlx.core as mx
        import numpy as np

        if len(frames) > 1:
            frames = frames[: (len(frames) - 5) // 17 * 17 + 5]

        pixels = np.stack([np.asarray(frame, dtype=np.float32) for frame in frames]) / 255.0
        pixels = (pixels - np.array(layout.PIXEL_MEAN, np.float32)) / np.array(layout.PIXEL_STD, np.float32)
        pixels = mx.array(pixels.transpose(3, 0, 1, 2))[None].astype(self._component_dtype(self.vae))
        mean, logvar = (part.astype(mx.float32) for part in self.vae.encode(pixels))
        noise = mx.random.normal(mean.shape, key=mx.random.key(layout.KEYFRAME_ENCODE_SEED))
        latents = (mean + mx.exp(0.5 * logvar) * noise).astype(mx.float16).astype(mx.float32)
        average, spread = (value.reshape(1, -1, 1, 1, 1) for value in (self.vae.latents_mean, self.vae.latents_std))
        latents = (latents - average) / spread
        mx.eval(latents)

        return latents

    def encode_sound(self, samples):
        import mlx.core as mx

        latents = self.audio_vae.encode(mx.array(samples)[:, None]).astype(mx.float32)
        average, spread = (value.reshape(1, -1, 1) for value in (self.audio_vae.latents_mean, self.audio_vae.latents_std))
        latents = (latents - average) / spread
        mx.eval(latents)

        return latents

    def levels(self, steps, knots, shifts):
        """Noise levels of picture and sound. A speed LoRA brings its own, given before the shift."""
        from mflux.models.minimax_h3.scheduler.minimax_h3_scheduler import MiniMaxH3Scheduler

        if knots:
            return [[shifted(knot, shift) for knot in knots] for shift in shifts]

        schedulers = [MiniMaxH3Scheduler(shift=shift) for shift in shifts]

        for scheduler in schedulers:
            scheduler.set_timesteps(steps + 1)

        return [[float(level) for level in scheduler.sigmas] for scheduler in schedulers]

    def generate_from(
        self,
        references,
        *,
        prompt,
        width,
        height,
        frames,
        seed,
        steps,
        knots,
        is_renoised,
        on_step,
        start=None,
        stop=None,
    ):
        """Frames and sound of a clip.

        start: a clean picture and sound to continue from, at the first noise level
        stop: ends after this many steps with the clip as the model sees it by then, and raw sound
        """
        import mlx.core as mx

        if any(reference.kind == "video" for reference in references):
            # Reading a video takes about as much memory as the transformer, which comes back in seconds.
            self.release_transformer()

        plan = self._plan(width, height, frames, steps, None, None)
        words, tags = self.encode_words(composed(refs.name_tags(prompt, references)), references)
        (patch, channels), noise_keys = self.transformer_geometry, mx.random.split(mx.random.key(seed), 4)
        blocks, picture_rows, sound_rows = [], [], []

        for index, reference in enumerate(references):
            sound = self.encode_sound(reference.sound) if reference.has_sound else None
            picture = self.encode_picture(reference.frames) if reference.frames else None
            length = sound.shape[-1] if reference.has_sound else 0
            blocks.append((reference.kind, picture.shape[2:] if reference.frames else None, length))

            if reference.has_sound:
                sound_rows.append(layout.pack_audio_rows(sound))

            if reference.frames:
                noise = mx.random.normal(picture.shape, key=mx.random.split(noise_keys[0], refs.MAX_FILES)[index])
                clean = layout.KEYFRAME_NOISE_AUG
                picture_rows.append(layout.patchify_video_latents(clean * picture + (1 - clean) * noise, patch))

        mx.eval(picture_rows, sound_rows)
        mx.clear_cache()

        if self.transformer is None:
            MiniMaxH3Initializer.load_transformer(self)

        clip = (plan.num_latent_frames, plan.latent_height, plan.latent_width, plan.num_audio_latents)
        places = packed_layout(tags, blocks, clip, patch)
        shape = (1, channels, *clip[:3])
        video = layout.patchify_video_latents(mx.random.normal(shape, key=noise_keys[1]), patch)
        audio = mx.random.normal((clip[3] * 2, self.transformer.audio_in_channels), key=noise_keys[2])
        video_levels, audio_levels = self.levels(steps, knots, (plan.video_shift, plan.audio_shift))

        if start:
            now, heard = video_levels[0], audio_levels[0]
            video = (1 - now) * layout.patchify_video_latents(start[0], patch) + now * video
            audio = (1 - heard) * start[1] + heard * audio

        rows = [
            layout.build_row_timesteps(places, 1 - now, 1 - heard, max(1 - now, layout.KEYFRAME_NOISE_AUG), 1.0)
            for now, heard in zip(video_levels[:-1], audio_levels[:-1])
        ]
        tables = self.modulation_tables and self.modulation_tables.for_schedule(self.transformer, [row[0] for row in rows])
        fresh = mx.random.split(noise_keys[3], 2 * len(rows))

        for step, (times, time_rows) in enumerate(rows):
            on_step(step)
            moves = self.transformer(
                hidden_states=mx.concatenate([*picture_rows, video])[None],
                audio_hidden_states=mx.concatenate([*sound_rows, audio])[None],
                encoder_hidden_states=words,
                timestep=times,
                timestep_indices=time_rows,
                token_tags=places.token_tags,
                position_ids=places.position_ids,
                video_indices=places.video_indices,
                audio_indices=places.audio_indices,
                text_indices=places.text_indices,
                modulation=tables[step] if tables else None,
            )
            firsts = (places.num_condition_video_rows, places.num_condition_audio_rows)
            moved = [move[0, first:].astype(mx.float32) for move, first in zip(moves, firsts)]
            results, clean_parts = [], []

            for part, (state, move, noise_levels) in enumerate(
                zip((video, audio), moved, (video_levels, audio_levels))
            ):
                level, following = noise_levels[step], noise_levels[step + 1]
                clean = state + level * move
                clean_parts.append(clean)

                if is_renoised:
                    noise = mx.random.normal(state.shape, key=fresh[2 * step + part])
                    results.append((1 - following) * clean + following * noise)
                else:
                    results.append(following / level * state + (1 - following / level) * clean)

            video, audio = results
            mx.eval(video, audio)

            if step + 1 == stop:
                video, audio = clean_parts
                mx.eval(video, audio)
                break
        else:
            on_step(len(rows))

        # The decode needs the room more than the next run needs a warm start.
        self.release_transformer()

        frames = self._decode_video(video, plan)

        return frames, audio if stop else self._decode_audio(audio, plan)

    def video_of(self, frames, audio, message):
        from mflux.utils.generated_video import GeneratedVideo

        return GeneratedVideo(
            frames=frames,
            fps=layout.FPS,
            model_config=self.model_config,
            seed=message["seed"],
            prompt=message["prompt"],
            steps=message["steps"],
            guidance=None,
            precision=ModelConfig.precision,
            quantization=self.bits,
            generation_time=0,
            height=message["height"],
            width=message["width"],
            task="reference-to-video",
            audio=audio,
        )
