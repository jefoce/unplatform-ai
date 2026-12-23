"""Things every runner needs for the files a user gives."""


class InputError(ValueError):
    """An input the user can change. The app shows the text as it is."""


def crop_to(path, width, height, folder):
    """A copy that fills the clip with nothing stretched, the right way up. The middle stays."""
    import os

    from PIL import Image, ImageOps

    target = os.path.join(folder, os.path.basename(path) + ".png")

    with Image.open(path) as image:
        upright = ImageOps.exif_transpose(image).convert("RGB")
        ImageOps.fit(upright, (width, height), Image.Resampling.LANCZOS).save(target)

    return target
