"""Runs one MLX model for the app. One JSON message per line on stdin and stdout.

in:  {"type": "load", "path": "...", "base": "owner/model"}
in:  {"type": "generate", "id": "...", "prompt": "...", "width": 1024, "height": 1024,
      "seed": 1, "steps": null, "images": [], "output": "/path/out.png"}
out: ready, loaded, progress, done, error

The app cancels a run by ending this process, which also frees the memory.
"""

import inspect
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))

# Only the app downloads. A missing file must fail here, not fetch from the network.
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
sys.path.insert(0, os.path.join(HERE, "site-mflux"))

# Libraries print to stdout. Keep the real one for messages and send the rest to stderr.
WIRE = os.fdopen(os.dup(1), "w", buffering=1, encoding="utf-8")
os.dup2(2, 1)

# Original model, lower case: (package, text class, edit class).
MODELS = {
    "baidu/ernie-image": ("ernie_image.variants.txt2img.ernie_image", "ErnieImage", None),
    "baidu/ernie-image-turbo": ("ernie_image.variants.txt2img.ernie_image", "ErnieImage", None),
    "boogu/boogu-image-0.1-turbo": ("boogu.variants.txt2img.boogu_image", "BooguImage", None),
    "briaai/fibo": ("fibo.variants.txt2img.fibo", "FIBO", None),
    "briaai/fibo-lite": ("fibo.variants.txt2img.fibo", "FIBO", None),
    "briaai/fibo-2.0-dev": ("fibo2.variants.txt2img.fibo2", "Fibo2", None),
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


def send(kind, **fields):
    WIRE.write(json.dumps({"type": kind, **fields}) + "\n")
    WIRE.flush()


class Progress:
    """mflux calls this after every step."""

    def __init__(self):
        self.job = None

    def call_in_loop(self, t, seed, prompt, latents, config, time_steps):
        total = int(getattr(time_steps, "total", 0) or config.num_inference_steps)
        done = int(getattr(time_steps, "n", t)) + 1
        send("progress", id=self.job, step=min(done, total), total=total)


class Engine:
    def __init__(self):
        self.path = None
        self.base = None
        self.is_edit = None
        self.model = None
        self.progress = Progress()

    def spec(self, is_edit):
        base = self.base.lower()

        if base in EDIT_ONLY:
            return EDIT_ONLY[base]

        if base not in MODELS:
            raise ValueError(f"No runner for {self.base}")

        module, name, edit = MODELS[base]

        if not is_edit:
            return module, name

        if edit is None:
            raise ValueError("This model takes no reference images")

        return edit

    def prepare(self, is_edit):
        import importlib

        import mlx.core as mx
        from mflux.models.common.config import ModelConfig

        if self.model is not None and self.is_edit == is_edit:
            return

        # Two copies would double the memory, so drop the old one first.
        self.model = None
        mx.clear_cache()

        module, name = self.spec(is_edit)
        cls = getattr(importlib.import_module(f"mflux.models.{module}"), name)
        config = ModelConfig.from_name(self.base)
        self.model = cls(model_path=self.path, model_config=config)
        self.model.callbacks.register(self.progress)
        self.is_edit = is_edit

    def load(self, message):
        self.path = message["path"]
        self.base = message["base"]
        self.prepare(self.base.lower() in EDIT_ONLY)
        send("loaded")

    def generate(self, message):
        import mlx.core as mx
        from mflux.cli.defaults.defaults import model_inference_steps

        images = message.get("images") or []
        is_edit = bool(images) or self.base.lower() in EDIT_ONLY

        if is_edit and not images:
            raise ValueError("This model needs a reference image")

        self.prepare(is_edit)
        self.progress.job = message["id"]
        mx.reset_peak_memory()

        options = {
            "seed": message["seed"],
            "prompt": message["prompt"],
            "width": message["width"],
            "height": message["height"],
            "num_inference_steps": message.get("steps") or model_inference_steps(self.base),
            "image_paths": images,
        }

        accepted = inspect.signature(self.model.generate_image).parameters

        if images and "image_paths" not in accepted:
            options["image_path"] = images[0]

        options = {key: value for key, value in options.items() if key in accepted}
        image = self.model.generate_image(**options)

        # The app reads size and type from the file, so save plain pixels and no metadata.
        image.image.save(message["output"], format="PNG")
        send("done", id=message["id"], peakBytes=int(mx.get_peak_memory()))


def main():
    engine = Engine()
    send("ready")

    for line in sys.stdin:
        if not line.strip():
            continue

        message = json.loads(line)

        try:
            if message["type"] == "load":
                engine.load(message)
            elif message["type"] == "generate":
                engine.generate(message)
        except Exception as error:  # noqa: BLE001 - every failure goes to the app
            import traceback

            traceback.print_exc()
            send("error", id=message.get("id"), message=f"{type(error).__name__}: {error}"[:500])


if __name__ == "__main__":
    main()
