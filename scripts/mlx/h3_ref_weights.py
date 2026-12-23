"""Loads the reference version of MiniMax-H3 into the model that mlx-gen already has.

The file keeps the names of the original release. Renaming and splitting its rows changes no value,
so it happens in memory and the 36 GB are stored once.
"""

import gc

OUTER_NAMES = {
    "video_patch_proj": "proj_in",
    "audio_patch_proj": "audio_proj_in",
    "condition_proj": "context_embedder",
    "time_embedder.proj_in": "time_embedder.linear_1",
    "time_embedder.proj_out": "time_embedder.linear_2",
    "final_layer.adaln_proj.linear": "norm_out.linear",
    "final_layer.norm": "norm_out.norm",
    "final_layer.video_out": "proj_out",
    "final_layer.audio_out": "audio_proj_out",
    "token_refiner.final_norm": "token_refiner.final_norm",
}

INNER_NAMES = {
    "attn.q_norm": "attn.norm_q",
    "attn.k_norm": "attn.norm_k",
    "attn.out_proj": "attn.to_out.0",
    "mlp.fc2": "ff.net.2",
    "norm1": "norm1",
    "norm2": "norm2",
    "adaln_proj.linear": "adaln_proj.linear",
}


def split_block_name(module):
    """("transformer_blocks.3", "attn.q_norm") of "blocks.3.attn.q_norm"."""
    is_refiner = module.startswith("token_refiner.blocks.")
    rest = module.removeprefix("token_refiner.").removeprefix("blocks.")
    index, _, inner = rest.partition(".")

    return f"{'token_refiner.refiner_blocks' if is_refiner else 'transformer_blocks'}.{index}", inner


def renamed(name, tensor):
    """The tensors one stored tensor becomes, under the names of the model."""
    import mlx.core as mx

    module, _, leaf = name.rpartition(".")

    if module in OUTER_NAMES:
        return [(f"{OUTER_NAMES[module]}.{leaf}", tensor)]

    if ".blocks." not in f".{module}.":
        # The rotary table, which the model computes itself.
        return []

    block, inner = split_block_name(module)

    if inner == "attn.qkv_proj":
        parts = mx.split(tensor, 3, axis=0)

        return [(f"{block}.attn.{part}.{leaf}", value) for part, value in zip(("to_q", "to_k", "to_v"), parts)]

    if inner == "mlp.fc1":
        # The release stores the gate first, the model reads the value first.
        gate, value = mx.split(tensor, 2, axis=0)

        return [(f"{block}.ff.net.0.proj.{leaf}", mx.concatenate([value, gate], axis=0))]

    return [(f"{block}.{INNER_NAMES[inner]}.{leaf}", tensor)]


def read_weights(path):
    """All tensors of the file under the model's names, none of them read from disk yet."""
    import mlx.core as mx

    return dict(pair for name, tensor in mx.load(path).items() for pair in renamed(name, tensor))


def modulation_tables(weights):
    """Reads each block's modulation once per run instead of holding 13 GB of it."""
    from mflux.models.minimax_h3.model.h3_transformer.h3_modulation_tables import H3ModulationTables

    class Tables(H3ModulationTables):
        def __init__(self):
            self.files, self.signatures, self.precision, self.bits = {}, {}, None, None
            self._schedules = {}

        def _projection(self, block_index):
            from mlx import nn

            prefix = f"transformer_blocks.{block_index}.adaln_proj.linear."
            part = {name[len(prefix) :]: value for name, value in weights().items() if name.startswith(prefix)}
            inputs = part["scales"].shape[-1] * 64
            linear = nn.QuantizedLinear(64, 1, bias=True, bits=part["weight"].shape[-1] * 32 // inputs)
            linear.weight, linear.scales, linear.biases = part["weight"], part["scales"], part["biases"]
            linear.bias = part["bias"]

            return linear, part["bias"].shape[0] // (self.MODULATION_PARTS * 3)

    return Tables()


def load_transformer(model, path):
    """Stands in for the library's own loader, for a model that takes references."""
    import mlx.core as mx
    from mflux.models.common.weights.loading.streaming_weight_loader import StreamingWeightLoader
    from mflux.models.minimax_h3.minimax_h3_initializer import MiniMaxH3Initializer
    from mflux.models.minimax_h3.model.h3_transformer.h3_transformer import MiniMaxH3Transformer
    from mlx.utils import tree_unflatten

    component = MiniMaxH3Initializer._component(model.weight_definition, MiniMaxH3Initializer.TRANSFORMER)
    transformer = MiniMaxH3Transformer()
    weights = read_weights(path)

    if not model.resident_modulation:
        for block in transformer.transformer_blocks:
            block.adaln_proj = None

        weights = {name: value for name, value in weights.items() if ".adaln_proj." not in name}

        if model.modulation_tables is None:
            model.modulation_tables = modulation_tables(lambda: read_weights(path))

    shapes = {name: tuple(value.shape) for name, value in weights.items()}
    StreamingWeightLoader._quantize_as_stored(transformer, component, shapes)
    StreamingWeightLoader._require_stored_parameters(transformer, component, shapes)
    names = list(weights)

    # A few at a time, so the file's pages and the copies never stand in memory together.
    for start in range(0, len(names), 40):
        part = {name: weights.pop(name) for name in names[start : start + 40]}
        mx.eval(*part.values())
        transformer.update(tree_unflatten(list(part.items())), strict=False)

    model.bits, model.block_stream, model.transformer = 8, None, transformer
    model.transformer_geometry = (transformer.patch_size, transformer.in_channels)
    gc.collect()
    mx.clear_cache()
    MiniMaxH3Initializer._apply_lora(model)
