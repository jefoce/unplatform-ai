"""Runs one MLX model for the app. One JSON message per line on stdin and stdout.

Usage: worker.py mflux|ltx-2-mlx|mlx-gen

in:  {"type": "load", "path": "...", "base": "owner/model", "bits": null,
      "loras": [{"path": "...", "scale": 1.0, "role": null, "isRenoised": false}], "workDir": "..."}
in:  {"type": "generate", "id": "...", "prompt": "...", "width": 1024, "height": 1024, "seed": 1,
      "steps": 4, "guidance": null, "negativePrompt": null, "scheduler": null, "stepCache": null,
      "decoder": null, "enlarge": false, "seconds": null, "images": [], "endImage": null, "audio": null,
      "references": [{"kind": "image", "path": "..."}], "output": "/path/out.png"}
out: ready, loaded, progress, done, error

The app cancels a run by ending this process, which also frees the memory.
"""

import importlib
import json
import os
import sys
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))

# Runtime: (its packages, its runner). The packages of two runtimes never meet in one process.
RUNTIMES = {
    "mflux": ("site-mflux", "runner_mflux"),
    "ltx-2-mlx": ("site-ltx", "runner_ltx"),
    "mlx-gen": ("site-mlxgen", "runner_h3"),
}

# Only the app downloads. A missing file must fail here, not fetch from the network.
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"

# Libraries print to stdout. Keep the real one for messages and send the rest to stderr.
WIRE = os.fdopen(os.dup(1), "w", buffering=1, encoding="utf-8")
os.dup2(2, 1)


def send(kind, **fields):
    WIRE.write(json.dumps({"type": kind, **fields}) + "\n")
    WIRE.flush()


def watch_parent():
    """Ends the run when the app is gone. A crash would leave it computing for hours."""
    parent = os.getppid()

    while os.getppid() == parent:
        time.sleep(2)

    os._exit(1)


def text_of(error):
    from inputs import InputError

    if isinstance(error, InputError):
        return f"Input: {error}"

    return f"{type(error).__name__}: {error}"


def main():
    threading.Thread(target=watch_parent, daemon=True).start()
    site, runner = RUNTIMES[sys.argv[1]]
    sys.path[:0] = [HERE, os.path.join(HERE, site)]
    engine = importlib.import_module(runner).Engine(send)
    send("ready")

    for line in sys.stdin:
        if not line.strip():
            continue

        message = json.loads(line)

        try:
            if message["type"] == "load":
                engine.load(message)
                send("loaded")
            elif message["type"] == "generate":
                import mlx.core as mx

                engine.generate(message)
                send("done", id=message["id"], peakBytes=int(mx.get_peak_memory()))
        except Exception as error:  # noqa: BLE001 - every failure goes to the app
            import traceback

            traceback.print_exc()
            send("error", id=message.get("id"), message=text_of(error)[:500])


if __name__ == "__main__":
    main()
