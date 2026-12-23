"""Image models through mflux."""

import importlib
import inspect
import math
import os
import re

import lora_names

from inputs import InputError

# Tiles of the second pass are about this large.
BASE_SIDE = 2048

# MLX keeps freed memory for reuse. Without a limit that pile grows to many times the model.
CACHE_LIMIT_BYTES = 2 * 1024**3

# The second pass keeps this much of the enlarged image and redraws only fine detail.
KEEP = 0.75
MAX_REDRAW_STEPS = 4
TILE_OVERLAP = 256

# Original model, lower case: (package, text class, edit class).
MODELS = {
    "baidu/ernie-image": ("ernie_image.variants.txt2img.ernie_image", "ErnieImage", None),
    "baidu/ernie-image-turbo": ("ernie_image.variants.txt2img.ernie_image", "ErnieImage", None),
    "boogu/boogu-image-0.1-turbo": ("boogu.variants.txt2img.boogu_image", "BooguImage", None),
    "briaai/fibo": ("fibo.variants.txt2img.fibo", "FIBO", None),
    "briaai/fibo-lite": ("fibo.variants.txt2img.fibo", "FIBO", None),
    "briaai/fibo-2.0-dev": (
        "fibo2.variants.txt2img.fibo2",
        "Fibo2",
        ("fibo2.variants.edit.fibo2_edit", "Fibo2Edit"),
    ),
    "circlestone-labs/anima": ("anima.variants.txt2img.anima", "Anima", None),
    "comfy-org/lens": ("lens.variants.txt2img.lens_image", "LensImage", None),
    "ideogram-ai/ideogram-4-fp8": ("ideogram4.variants.txt2img.ideogram4", "Ideogram4", None),
    "inclusionai/ming-image-0.1-design": ("ming_image.variants.ming_image", "MingImage", None),
    "krea/krea-2-raw": ("krea2.variants.txt2img.krea2", "Krea2", None),
    "krea/krea-2-turbo": ("krea2.variants.txt2img.krea2", "Krea2", None),
    "openmoss-team/moss-image-base": ("moss_image.variants.txt2img.moss_image", "MOSSImage", None),
    "openmoss-team/moss-image-sft": ("moss_image.variants.txt2img.moss_image", "MOSSImage", None),
    "sensenova/sensenova-u1.5-8b-mot": ("sensenova.variants.txt2img.sensenova", "SenseNova", None),
    "speridlabs/iris-3b": ("iris.variants.txt2img.iris", "Iris", None),
    "tongyi-mai/z-image": ("z_image.variants.z_image", "ZImage", None),
    "tongyi-mai/z-image-turbo": ("z_image.variants.z_image", "ZImage", None),
    "black-forest-labs/flux.1-dev": ("flux.variants.txt2img.flux", "Flux1", None),
    "black-forest-labs/flux.1-krea-dev": ("flux.variants.txt2img.flux", "Flux1", None),
    "black-forest-labs/flux.1-schnell": ("flux.variants.txt2img.flux", "Flux1", None),
    "qwen/qwen-image": ("qwen.variants.txt2img.qwen_image", "QwenImage", None),
    "qwen/qwen-image-2512": ("qwen.variants.txt2img.qwen_image", "QwenImage", None),
}

# Its limit is 20480 tokens of 32 x 32 pixels. A little less leaves room for rounding.
IDEOGRAM_REFERENCE_PIXELS = 20480 * 32 * 32 * 0.9

# Setting of the app: argument of mflux.
OPTIONS = {
    "guidance": "guidance",
    "negativePrompt": "negative_prompt",
    "scheduler": "scheduler",
    "stepCache": "step_cache_ratio",
}

EDIT_ONLY = {
    "black-forest-labs/flux.1-kontext-dev": ("flux.variants.kontext.flux_kontext", "Flux1Kontext"),
    "briaai/fibo-2.0-edit-turbo": ("fibo2.variants.edit.fibo2_edit", "Fibo2Edit"),
    "qwen/qwen-image-edit": ("qwen.variants.edit.qwen_image_edit", "QwenImageEdit"),
    "qwen/qwen-image-edit-2509": ("qwen.variants.edit.qwen_image_edit", "QwenImageEdit"),
    "qwen/qwen-image-edit-2511": ("qwen.variants.edit.qwen_image_edit", "QwenImageEdit"),
}

for base in ("4b", "9b", "9b-kv", "base-4b", "base-9b"):
    MODELS[f"black-forest-labs/flux.2-klein-{base}"] = (
        "flux2.variants.txt2img.flux2_klein",
        "Flux2Klein",
        ("flux2.variants.edit.flux2_klein_edit", "Flux2KleinEdit"),
    )

for base in ("flux-3-image-klein", "flux-3-image-klein-base"):
    MODELS[f"black-forest-labs/{base}"] = (
        "flux3.variants.txt2img.flux3_klein",
        "Flux3Klein",
        ("flux3.variants.edit.flux3_klein_edit", "Flux3KleinEdit"),
    )

for base in ("qwen-image-2.1", "qwen-image-2.1-turbo"):
    MODELS[f"qwen/{base}"] = (
        "qwen21.variants.txt2img.qwen_image_21",
        "QwenImage21",
        ("qwen21.variants.edit.qwen_image_21_edit", "QwenImage21Edit"),
    )

MODELS["ideogram-ai/ideogram-4.6-dev"] = (
    "ideogram4_6.variants.txt2img.ideogram4_6",
    "Ideogram46",
    ("ideogram4_6.variants.edit.ideogram4_6_edit", "Ideogram46Edit"),
)


class Sigmas:
    """Noise levels for one run. A speed LoRA works only on the ones it was trained on."""

    values = None

    @classmethod
    def install(cls):
        """Puts them in place of the levels mflux works out itself."""
        import mlx.core as mx
        from mflux.models.common.config.config import Config
        from mflux.models.common.schedulers.linear_scheduler import LinearScheduler
        from mflux.models.flux3.model.flux3_scheduler.flux3_flow_map_scheduler import Flux3FlowMapScheduler

        if getattr(Config, "has_sigmas", False):
            return

        build, start = Config.scheduler.fget, Flux3FlowMapScheduler.__init__

        def scheduler(config):
            result = build(config)

            if cls.values and isinstance(result, LinearScheduler):
                result._sigmas = mx.array(cls.values, dtype=mx.float32)

            return result

        def start_flux3(self, *args, **kwargs):
            start(self, *args, **kwargs)

            if cls.values:
                self.timesteps = mx.array(cls.values, dtype=mx.float32)

        Config.scheduler = property(scheduler)
        Config.has_sigmas = True
        Flux3FlowMapScheduler.__init__ = start_flux3


class Progress:
    """mflux calls this once per step. One run can take several passes."""

    def __init__(self, send):
        self.send = send
        self.job = None
        self.done = 0
        self.total = 1

    def start(self, job, total):
        self.job, self.total, self.done = job, total, 0

    def call_in_loop(self, *_args, **_kwargs):
        # The step that starts now, from 1. The app counts only the ones before it as finished.
        self.done += 1
        self.send("progress", id=self.job, step=min(self.done, self.total), total=self.total)


class Engine:
    def __init__(self, send):
        self.send = send
        self.path = None
        self.base = None
        self.bits = None
        self.loras = []
        self.is_edit = None
        self.model = None
        self.progress = Progress(send)

    def spec(self, is_edit):
        base = self.base.lower()

        if base in EDIT_ONLY:
            return EDIT_ONLY[base]

        if base not in MODELS:
            raise InputError(f"No runner for {self.base}")

        module, name, edit = MODELS[base]

        if not is_edit:
            return module, name

        if edit is None:
            raise InputError("This model takes no reference images")

        return edit

    def prepare(self, is_edit):
        import mlx.core as mx
        from mflux.models.common.config import ModelConfig

        if self.model is not None and self.is_edit == is_edit:
            return

        # Two copies would double the memory, so drop the old one first.
        self.model = None
        mx.clear_cache()

        module, name = self.spec(is_edit)
        cls = getattr(importlib.import_module(f"mflux.models.{module}"), name)
        config = ModelConfig.from_name(known_name(self.base))
        accepted = inspect.signature(cls.__init__).parameters
        extra = {}

        if self.bits is not None:
            extra["quantize"] = self.bits

        # Kept as separate layers. Merged into reduced weights, a LoRA loses part of its effect.
        if self.loras and "lora_paths" in accepted:
            extra["lora_paths"] = self.lora_files(module)
            extra["lora_scales"] = [lora["scale"] for lora in self.loras]
            extra["bake_lora"] = any(map(lora_names.has_direct_changes, extra["lora_paths"]))

        self.model = cls(model_path=self.path, model_config=config, **extra)
        self.model.callbacks.register(self.progress)
        self.is_edit = is_edit

    def lora_files(self, module):
        """The LoRA files with names this model's table knows."""
        family = module.split(".")[0]
        lora_names.add_qwen_modulation()
        folder = importlib.import_module(f"mflux.models.{family}.weights").__path__[0]
        table = next(name[:-3] for name in os.listdir(folder) if name.endswith("_lora_mapping.py"))
        names = vars(importlib.import_module(f"mflux.models.{family}.weights.{table}"))
        mapping = next(names[name] for name in names if re.fullmatch(r"\w+LoRAMapping", name))

        return [lora_names.readable(lora["path"], mapping.get_mapping(), self.work_dir) for lora in self.loras]

    def load(self, message):
        self.path = message["path"]
        self.base = message["base"]
        self.bits = message.get("bits")
        self.loras = message.get("loras") or []
        self.work_dir = message.get("workDir")
        self.prepare(self.base.lower() in EDIT_ONLY)

    def generate(self, message):
        import mlx.core as mx

        images = fit_references(message.get("images") or [], self.base, message["output"])
        is_edit = bool(images) or self.base.lower() in EDIT_ONLY

        if is_edit and not images:
            raise InputError("This model needs a reference image")

        self.prepare(is_edit)
        steps = message["steps"]
        Sigmas.install()
        Sigmas.values = message.get("sigmas")
        mx.set_cache_limit(CACHE_LIMIT_BYTES)
        mx.reset_peak_memory()

        options = {
            "seed": message["seed"],
            "prompt": message["prompt"],
            "width": message["width"],
            "height": message["height"],
            "num_inference_steps": steps,
            "image_paths": images,
        }

        # The app sends each one only to models that use it.
        for name, option in OPTIONS.items():
            if message.get(name) is not None:
                options[option] = message[name]

        # Set by the app when the size is above what the model can draw itself.
        if message["enlarge"]:
            self.generate_large(message, options)

            return

        self.progress.start(message["id"], steps)
        self.run(options, images).save(message["output"], format="PNG")

    def run(self, options, images):
        accepted = inspect.signature(self.model.generate_image).parameters

        if images and "image_paths" not in accepted:
            options["image_path"] = images[0]

        options = {key: value for key, value in options.items() if key in accepted}

        # Plain pixels: the app keeps the prompt and seed itself.
        return self.model.generate_image(**options).image

    def generate_large(self, message, options):
        """Half size first, then enlarged and redrawn in overlapping tiles by the same model."""
        import numpy as np
        from PIL import Image

        width, height = message["width"], message["height"]
        steps = options["num_inference_steps"]
        module, name = self.spec(False)
        cls = getattr(importlib.import_module(f"mflux.models.{module}"), name)

        # Say so now, not after the first pass.
        if "image_strength" not in inspect.signature(cls.generate_image).parameters:
            raise InputError("This model cannot make images this large")

        tiles = [(x, y) for x in spans(width) for y in spans(height)]

        # mflux starts at this step, so what is left is redrawn for every tile.
        first_step = max(round(steps * KEEP), steps - MAX_REDRAW_STEPS, 1)
        self.progress.start(message["id"], steps + len(tiles) * (steps - first_step))

        half = {**options, "width": round(width / 64) * 32, "height": round(height / 64) * 32}
        small = self.run(half, message.get("images") or [])
        large = small.convert("RGB").resize((width, height), Image.LANCZOS)

        # Reference edits use another class, and tiles need the one that starts from an image.
        self.prepare(False)
        self.tile_encoder()

        total = np.zeros((height, width, 3), dtype=np.float32)
        weights = np.zeros((height, width, 1), dtype=np.float32)
        source = f"{message['output']}.tile.png"

        try:
            for (left, tile_width), (top, tile_height) in tiles:
                box = (left, top, left + tile_width, top + tile_height)
                large.crop(box).save(source)

                tile = self.run(
                    {
                        **options,
                        "width": tile_width,
                        "height": tile_height,
                        "image_path": source,
                        "image_strength": (first_step + 0.01) / steps,
                    },
                    [],
                )

                mask = feather(tile_width, tile_height)
                area = (slice(top, box[3]), slice(left, box[2]))
                total[area] += np.asarray(tile.convert("RGB"), dtype=np.float32) * mask
                weights[area] += mask
        finally:
            if os.path.exists(source):
                os.remove(source)

        pixels = np.clip(total / weights, 0, 255).astype(np.uint8)
        Image.fromarray(pixels).save(message["output"], format="PNG")

    def tile_encoder(self):
        """Reading a 2K tile whole takes four times the memory of drawing it."""
        from mflux.models.common.vae.tiling_config import TilingConfig

        # Models that also decode by this setting would show colour shifts, so they keep theirs.
        implicit = getattr(getattr(self.model, "vae", None), "supports_implicit_tiling", True)

        if hasattr(self.model, "tiling_config") and not implicit:
            self.model.tiling_config = TilingConfig()


def known_name(base):
    """The name as mflux writes it. Tags on repos differ in case, and mflux compares exactly."""
    from mflux.models.common.config.model_config import AVAILABLE_MODELS

    for config in AVAILABLE_MODELS.values():
        if (config.model_name or "").lower() == base.lower():
            return config.model_name

    return base


def fit_references(paths, base, output):
    """Ideogram 4.6 has one budget for all its references. Share it, so none is refused."""
    from PIL import Image, ImageOps

    if base.lower() != "ideogram-ai/ideogram-4.6-dev" or not paths:
        return list(paths)

    limit = IDEOGRAM_REFERENCE_PIXELS / len(paths)
    fitted = []

    for index, path in enumerate(paths):
        image = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
        scale = min(1.0, math.sqrt(limit / (image.width * image.height)))
        target = f"{output}.reference-{index}.png"
        image.resize((int(image.width * scale), int(image.height * scale)), Image.LANCZOS).save(target)
        fitted.append(target)

    return fitted


def spans(length):
    """Start and size of tiles along one side, all the same size, in steps of 32."""
    count = max(1, math.ceil((length - TILE_OVERLAP) / BASE_SIDE))

    if count == 1:
        return [(0, length)]

    size = math.ceil((length + TILE_OVERLAP * (count - 1)) / count / 32) * 32
    step = (length - size) / (count - 1)

    return [(round(step * index), size) for index in range(count)]


def feather(width, height):
    """Weights that fall off toward the edges, so neighbours blend without a seam."""
    import numpy as np

    def ramp(length):
        distance = np.minimum(np.arange(length) + 1, length - np.arange(length))

        return np.clip(distance / TILE_OVERLAP, 1e-3, 1).astype(np.float32)

    return (ramp(height)[:, None] * ramp(width)[None, :])[:, :, None]
