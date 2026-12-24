"""A clip with references in two sizes: the first steps small, the rest at full size."""


def work_in_pieces(vae):
    """Finishes every tile of the picture decoder and encoder before the next one starts.

    The library plans all tiles at once, which takes far more memory. The result is the same.
    """
    import mlx.core as mx

    for part in {type(vae.encoder), type(vae.decoder)}:
        if hasattr(part, "whole_call"):
            continue

        part.whole_call = part.__call__

        def in_pieces(module, *args, **options):
            result = type(module).whole_call(module, *args, **options)
            mx.eval(result)
            mx.clear_cache()

            return result

        part.__call__ = in_pieces


def draw(model, draft, *, read, width, height, seed, knots, on_step, **options):
    """Movement and layout come from the small clip. Faces and objects are drawn at full size.

    draft: the small size and how many of the steps it gets
    read: gives the references for a clip of this size
    """
    from PIL import Image

    split = draft["steps"]
    small = {"width": draft["width"], "height": draft["height"]}
    options["is_renoised"] = True

    frames, sound = model.generate_from(
        read(**small), **small, seed=seed, steps=len(knots) - 1, knots=knots, on_step=on_step, stop=split, **options
    )
    large = [frame.resize((width, height), Image.Resampling.LANCZOS) for frame in frames]
    start = (model.encode_picture(large), sound)

    return model.generate_from(
        read(width=width, height=height),
        width=width,
        height=height,
        # Other noise than in the small steps, or its pattern stays in the picture.
        seed=seed + 1,
        steps=len(knots) - 1 - split,
        knots=knots[split:],
        on_step=lambda step: on_step(step + split),
        start=start,
        **options,
    )
