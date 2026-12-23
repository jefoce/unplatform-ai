"""Renames LoRA tensors to a form mflux knows. Uploaders use many, and mflux skips the others."""

import hashlib
import os
import re

PREFIXES = re.compile(r"^(?:base_model\.model\.|transformer\.|diffusion_model\.)+")
SUFFIX = re.compile(
    r"\.(?:lora_A|lora_down|lora\.down|lora_B|lora_up|lora\.up|down|up)(?:\.default)?(?:\.weight)?$"
)
DOWN = ("lora_A", "lora_down", "lora.down", "down")

# XLabs names one attention per stream: lora1 is the image, lora2 the text.
XLABS = re.compile(r"\.processor\.(qkv|proj)_lora([12])$")


def parts_of(key):
    """Layer path and matrix (down, up or alpha) of one tensor. None for anything else."""
    if key.endswith(".alpha"):
        return PREFIXES.sub("", key[: -len(".alpha")]), "alpha"

    found = SUFFIX.search(key)

    if found is None:
        return None

    kind = found.group(0)[1:].replace(".default", "").replace(".weight", "")
    layer = PREFIXES.sub("", key[: found.start()])
    stream = XLABS.search(layer)

    if stream:
        side = "img" if stream.group(2) == "1" else "txt"
        layer = f"{layer[: stream.start()]}.{side}_attn.{stream.group(1)}"

    return layer, "down" if kind in DOWN else "up"


def peft(prefix):
    names = {"down": "lora_A.weight", "up": "lora_B.weight", "alpha": "alpha"}

    return lambda layer, matrix: f"{prefix}{layer}.{names[matrix]}"


def kohya(layer, matrix):
    names = {"down": "lora_down.weight", "up": "lora_up.weight", "alpha": "alpha"}

    return f"lora_unet_{layer.replace('.', '_')}.{names[matrix]}"


STYLES = (peft("diffusion_model."), peft("transformer."), peft(""), kohya)


def renamed(keys, is_known):
    """New name per key in the style mflux knows best. None when the file is fine as it is."""
    keys = [key for key in keys if not key.endswith(".alpha")]
    best, best_score = None, sum(map(is_known, keys))

    for style in STYLES:
        names = {}

        for key in keys:
            parts = parts_of(key)
            names[key] = key if parts is None else style(*parts)

        score = sum(map(is_known, names.values()))

        if score > best_score and len(set(names.values())) == len(names):
            best, best_score = names, score

    return best


def known_by(targets):
    """Tells if mflux has a layer for a name, by its own matching rules."""
    from mflux.models.common.lora.mapping.lora_loader import LoRALoader

    patterns = set()

    for mapping in LoRALoader._build_pattern_mappings(targets):
        source = re.escape(mapping.source_pattern).replace(re.escape("{block}"), r"\d+")
        patterns.add(source)
        patterns.add(source.removesuffix(re.escape(".weight")))

    pattern = re.compile("|".join(sorted(patterns)))

    return lambda name: pattern.fullmatch(name) is not None


def add_qwen_modulation():
    """mflux has no entry for these layers of Qwen-Image, so it drops a seventh of most LoRAs."""
    from mflux.models.common.lora.mapping.lora_mapping import LoRATarget
    from mflux.models.qwen.weights.qwen_lora_mapping import QwenLoRAMapping

    if getattr(QwenLoRAMapping, "has_modulation", False):
        return

    build = QwenLoRAMapping.get_mapping

    def with_modulation():
        targets = list(build())

        for side in ("img", "txt"):
            source = f"transformer_blocks.{{block}}.{side}_mod.1"
            flat = f"lora_unet_transformer_blocks_{{block}}_{side}_mod_1"
            targets.append(
                LoRATarget(
                    model_path=f"transformer_blocks.{{block}}.{side}_mod_linear",
                    possible_up_patterns=names_of(source, flat, "up"),
                    possible_down_patterns=names_of(source, flat, "down"),
                    possible_alpha_patterns=[f"diffusion_model.{source}.alpha", f"{source}.alpha", f"{flat}.alpha"],
                )
            )

        return targets

    QwenLoRAMapping.get_mapping = staticmethod(with_modulation)
    QwenLoRAMapping.has_modulation = True


def names_of(source, flat, side):
    letter = "B" if side == "up" else "A"
    ends = (f"lora_{letter}.weight", f"lora_{letter}.default.weight", f"lora_{side}.weight", f"lora.{side}.weight")

    return [f"{start}{source}.{end}" for start in ("diffusion_model.", "") for end in ends] + [
        f"{flat}.lora_{side}.weight"
    ]


def scale_of(key, weights, configs):
    """What the file multiplies one layer by: alpha / rank, from a tensor or from its metadata."""
    from mflux.models.common.lora.mapping.peft_lora_metadata import PeftLoRAMetadata

    rank = weights[key].shape[0]
    stored = weights.get(f"{key[: SUFFIX.search(key).start()]}.alpha")

    if stored is not None:
        return float(stored.item()) / rank

    alpha = PeftLoRAMetadata.alpha(key, configs, rank)

    return 1.0 if alpha is None else alpha / rank


def with_new_names(weights, metadata, names):
    """Renamed tensors with the scale inside, because mflux looks it up by the old names."""
    from mflux.models.common.lora.mapping.peft_lora_metadata import PeftLoRAMetadata

    configs = PeftLoRAMetadata.configs(metadata)
    scales = {}

    for key in weights:
        parts = parts_of(key)

        if parts is not None and parts[1] == "down":
            scales[parts[0]] = scale_of(key, weights, configs)

    result = {}

    for key, value in weights.items():
        parts = parts_of(key)

        if parts is not None and parts[1] == "alpha":
            continue

        if parts is not None and parts[1] == "up":
            value = value * scales.get(parts[0], 1.0)

        result[names[key]] = value

    return result


def split_fused(weights, is_known):
    """Some tools store query, key and value of one attention as one layer. Models with three get three."""
    result, is_split = {}, False

    for key, value in weights.items():
        layer, fused, ending = key.partition(".qkv.")

        if not fused or is_known(key) or not is_known(f"{layer}.q.{ending}".replace(".alpha", ".lora_A.weight")):
            result[key] = value
            continue

        is_split = True
        parts = parts_of(key)

        for index, name in enumerate("qkv"):
            rows = value

            # The down matrix is shared. The up matrix holds the three outputs one below the other.
            if parts is not None and parts[1] == "up":
                size = value.shape[0] // 3
                rows = value[index * size : (index + 1) * size]

            result[f"{layer}.{name}.{ending}"] = rows

    return result, is_split


def readable(path, targets, folder):
    """Path of a file mflux can read in full: the original, or a renamed copy in the work folder."""
    import mlx.core as mx

    source, metadata = mx.load(path, return_metadata=True)
    is_known = known_by(targets)
    weights, is_split = split_fused(source, is_known)
    names = renamed(list(weights), is_known)

    if names is None and not is_split:
        return path

    names = {key: (names or {}).get(key, key) for key in weights}
    stamp = hashlib.sha256(f"{path}:{os.path.getsize(path)}".encode()).hexdigest()[:16]
    copy = os.path.join(folder, f"lora-{stamp}.safetensors")

    if not os.path.exists(copy):
        mx.save_safetensors(f"{copy}.part", with_new_names(weights, metadata, names))
        os.replace(f"{copy}.part.safetensors", copy)

    return copy


def has_direct_changes(path):
    """A file that also replaces whole weights cannot stay a separate layer."""
    import mlx.core as mx

    return any(key.endswith((".diff", ".diff_b")) for key in mx.load(path))
