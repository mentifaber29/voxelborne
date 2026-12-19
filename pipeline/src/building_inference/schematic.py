from __future__ import annotations

import gzip
import io
import struct
from collections.abc import Sequence
from dataclasses import dataclass


def _utf(value: str) -> bytes:
    encoded = value.encode("utf-8")
    return struct.pack(">H", len(encoded)) + encoded


def _named(tag_type: int, name: str, payload: bytes) -> bytes:
    return bytes((tag_type,)) + _utf(name) + payload


def _int_tag(name: str, value: int) -> bytes:
    return _named(3, name, struct.pack(">i", value))


def _short_tag(name: str, value: int) -> bytes:
    return _named(2, name, struct.pack(">h", value))


def _byte_array_tag(name: str, value: bytes) -> bytes:
    return _named(7, name, struct.pack(">i", len(value)) + value)


def _int_array_tag(name: str, values: list[int]) -> bytes:
    payload = struct.pack(">i", len(values)) + b"".join(struct.pack(">i", value) for value in values)
    return _named(11, name, payload)


def _empty_list_tag(name: str) -> bytes:
    return _named(9, name, b"\x00" + struct.pack(">i", 0))


def _encode_varint(value: int) -> bytes:
    output = bytearray()
    while True:
        piece = value & 0x7F
        value >>= 7
        if value:
            output.append(piece | 0x80)
        else:
            output.append(piece)
            return bytes(output)


def write_sponge_schematic(
    width: int,
    height: int,
    length: int,
    data_version: int,
    palette: Sequence[str],
    block_data: Sequence[int],
) -> bytes:
    """Encode a gzip-compressed Sponge v2 schematic (x-fastest, then z, then y)."""
    if min(width, height, length) <= 0 or max(width, height, length) > 32_767:
        raise ValueError("schematic dimensions must be between 1 and 32767")
    if len(block_data) != width * height * length:
        raise ValueError("block data length must equal width*height*length")
    if not palette:
        raise ValueError("palette must not be empty")

    encoded_data = bytearray()
    for value in block_data:
        if value < 0 or value >= len(palette):
            raise ValueError(f"block data index {value} is outside the palette")
        encoded_data += _encode_varint(value)

    palette_payload = b"".join(_int_tag(name, value) for value, name in enumerate(palette)) + b"\x00"
    compound = b"".join(
        (
            _int_tag("Version", 2),
            _int_tag("DataVersion", data_version),
            _short_tag("Width", width),
            _short_tag("Height", height),
            _short_tag("Length", length),
            _int_tag("PaletteMax", len(palette)),
            _named(10, "Palette", palette_payload),
            _byte_array_tag("BlockData", bytes(encoded_data)),
            _int_array_tag("Offset", [0, 0, 0]),
            _empty_list_tag("Entities"),
            _empty_list_tag("BlockEntities"),
            b"\x00",
        )
    )
    return gzip.compress(b"\x0a" + _utf("Schematic") + compound)


def _placeholder_shell_index(x: int, y: int, z: int, width: int, height: int, length: int) -> int:
    shell = y in (0, height - 1) or z in (0, length - 1) or x in (0, width - 1)
    return 1 + ((x + y + z) & 1) if shell else 0


def make_placeholder_schematic(width: int, height: int, length: int, data_version: int) -> bytes:
    """Temporary local backend output; the real model adapter replaces only this call."""
    if min(width, height, length) <= 0 or max(width, height, length) > 32_767:
        raise ValueError("target dimensions must be between 1 and 32767")

    palette = ["minecraft:air", "minecraft:stone_bricks", "minecraft:mossy_stone_bricks"]
    block_data = [
        _placeholder_shell_index(x, y, z, width, height, length)
        for y in range(height)
        for z in range(length)
        for x in range(width)
    ]
    return write_sponge_schematic(width, height, length, data_version, palette, block_data)


def make_placeholder_with_keep_regions(
    target_size: tuple[int, int, int],
    target_offset: tuple[int, int, int],
    keep_regions: Sequence[tuple[tuple[int, int, int], tuple[int, int, int]]],
    context_schematic: bytes,
    data_version: int,
    max_uncompressed_bytes: int,
) -> bytes:
    """Placeholder shell that copies keep-region voxels bit-exactly from the context.

    ``keep_regions`` are ``(offset, size)`` pairs relative to the target
    minimum corner, matching the manifest. This keeps the placeholder honest
    about the keep-region contract so the mod and the API tests can verify the
    full loop without the ML stack.
    """
    context = read_sponge_schematic(context_schematic, max_uncompressed_bytes)
    width, height, length = target_size
    for axis, extent in enumerate((context.width, context.height, context.length)):
        if target_offset[axis] + target_size[axis] > extent:
            raise ValueError("target box does not fit inside the provided context schematic")

    palette = ["minecraft:air", "minecraft:stone_bricks", "minecraft:mossy_stone_bricks"]
    palette_ids = {name: index for index, name in enumerate(palette)}
    block_data = [0] * (width * height * length)

    index = 0
    for y in range(height):
        for z in range(length):
            for x in range(width):
                kept = any(
                    all(offset[axis] <= (x, y, z)[axis] < offset[axis] + size[axis] for axis in range(3))
                    for offset, size in keep_regions
                )
                if kept:
                    name = context.block_at(
                        target_offset[0] + x,
                        target_offset[1] + y,
                        target_offset[2] + z,
                    )
                    palette_id = palette_ids.get(name)
                    if palette_id is None:
                        palette_id = len(palette)
                        palette.append(name)
                        palette_ids[name] = palette_id
                    block_data[index] = palette_id
                else:
                    block_data[index] = _placeholder_shell_index(x, y, z, width, height, length)
                index += 1
    return write_sponge_schematic(width, height, length, data_version, palette, block_data)


def validate_schematic_envelope(value: bytes, max_uncompressed_bytes: int) -> None:
    if len(value) < 2 or value[:2] != b"\x1f\x8b":
        raise ValueError("schematic must be gzip-compressed NBT")
    try:
        total = 0
        first = b""
        with gzip.GzipFile(fileobj=io.BytesIO(value)) as stream:
            while chunk := stream.read(1024 * 1024):
                if not first:
                    first = chunk[:1]
                total += len(chunk)
                if total > max_uncompressed_bytes:
                    raise ValueError("decompressed schematic exceeds configured limit")
    except (EOFError, OSError) as exception:
        raise ValueError("schematic contains an invalid gzip stream") from exception
    if first != b"\x0a":
        raise ValueError("schematic NBT root must be a compound tag")


# --------------------------------------------------------------- minimal reader
#
# Dependency-free Sponge v2 reader for the placeholder backend and tests. It
# only understands what this service itself produces and what the mod uploads:
# a gzip stream with a single named root compound holding the standard
# Schematic fields. It is not a general NBT library.


@dataclass(frozen=True, slots=True)
class SpongeSchematic:
    width: int
    height: int
    length: int
    data_version: int
    palette: tuple[str, ...]
    block_data: tuple[int, ...]

    def block_at(self, x: int, y: int, z: int) -> str:
        if not (0 <= x < self.width and 0 <= y < self.height and 0 <= z < self.length):
            raise ValueError(f"voxel ({x},{y},{z}) is outside the schematic")
        return self.palette[self.block_data[x + self.width * (z + self.length * y)]]


class _NbtReader:
    def __init__(self, data: bytes) -> None:
        self.data = data
        self.offset = 0

    def _take(self, count: int) -> bytes:
        if count < 0 or self.offset + count > len(self.data):
            raise ValueError("truncated NBT payload")
        value = self.data[self.offset : self.offset + count]
        self.offset += count
        return value

    def _unpack(self, fmt: str) -> int | float:
        (value,) = struct.unpack(fmt, self._take(struct.calcsize(fmt)))
        return value

    def _string(self) -> str:
        size = self._unpack(">H")
        return self._take(size).decode("utf-8")

    def _payload(self, tag_type: int) -> object:
        match tag_type:
            case 1:
                return self._unpack(">b")
            case 2:
                return self._unpack(">h")
            case 3:
                return self._unpack(">i")
            case 4:
                return self._unpack(">q")
            case 5:
                return self._unpack(">f")
            case 6:
                return self._unpack(">d")
            case 7:
                return self._take(self._unpack(">i"))
            case 8:
                return self._string()
            case 9:
                item_type = self._unpack(">b")
                count = self._unpack(">i")
                if count < 0:
                    raise ValueError("negative NBT list length")
                return [self._payload(item_type) for _ in range(count)]
            case 10:
                return self._compound()
            case 11:
                count = self._unpack(">i")
                return list(struct.unpack(f">{count}i", self._take(4 * count)))
            case 12:
                count = self._unpack(">i")
                return list(struct.unpack(f">{count}q", self._take(8 * count)))
            case _:
                raise ValueError(f"unsupported NBT tag type {tag_type}")

    def _compound(self) -> dict[str, object]:
        result: dict[str, object] = {}
        while True:
            tag_type = self._unpack(">b")
            if tag_type == 0:
                return result
            name = self._string()
            result[name] = self._payload(tag_type)

    def root(self) -> dict[str, object]:
        tag_type = self._unpack(">b")
        if tag_type != 10:
            raise ValueError("schematic NBT root must be a compound tag")
        self._string()  # root name, typically "Schematic"
        return self._compound()


def _decompress_limited(value: bytes, max_uncompressed_bytes: int) -> bytes:
    output = bytearray()
    try:
        with gzip.GzipFile(fileobj=io.BytesIO(value)) as stream:
            while chunk := stream.read(1024 * 1024):
                output.extend(chunk)
                if len(output) > max_uncompressed_bytes:
                    raise ValueError("decompressed schematic exceeds configured limit")
    except (EOFError, OSError) as exception:
        raise ValueError("schematic contains an invalid gzip stream") from exception
    return bytes(output)


def read_sponge_schematic(value: bytes, max_uncompressed_bytes: int) -> SpongeSchematic:
    """Decode dimensions, palette and block indices of a Sponge v2 schematic."""
    root = _NbtReader(_decompress_limited(value, max_uncompressed_bytes)).root()
    nested = root.get("Schematic")
    if isinstance(nested, dict):
        root = nested

    version = root.get("Version")
    if version != 2:
        raise ValueError(f"unsupported schematic version {version!r}")
    width, height, length = (int(root[key]) for key in ("Width", "Height", "Length"))  # type: ignore[call-overload]
    if min(width, height, length) <= 0:
        raise ValueError("schematic dimensions must be positive")

    palette_compound = root.get("Palette")
    if not isinstance(palette_compound, dict) or not palette_compound:
        raise ValueError("schematic palette is missing or empty")
    palette: list[str | None] = [None] * len(palette_compound)
    for name, palette_id in palette_compound.items():
        if not isinstance(palette_id, int) or not 0 <= palette_id < len(palette):
            raise ValueError("schematic palette ids must be gapless and in range")
        if palette[palette_id] is not None:
            raise ValueError("schematic palette ids must be unique")
        palette[palette_id] = name

    raw = root.get("BlockData")
    if not isinstance(raw, (bytes, bytearray)):
        raise ValueError("schematic BlockData is missing")
    expected = width * height * length
    block_data: list[int] = []
    current = 0
    shift = 0
    for byte in raw:
        current |= (byte & 0x7F) << shift
        if byte & 0x80:
            shift += 7
            if shift > 28:
                raise ValueError("schematic BlockData varint is too long")
            continue
        if current >= len(palette):
            raise ValueError("schematic BlockData index is outside the palette")
        block_data.append(current)
        current = 0
        shift = 0
    if shift != 0:
        raise ValueError("schematic BlockData ends inside a varint")
    if len(block_data) != expected:
        raise ValueError(f"schematic BlockData holds {len(block_data)} voxels, expected {expected}")

    return SpongeSchematic(
        width=width,
        height=height,
        length=length,
        data_version=int(root.get("DataVersion", 0)),  # type: ignore[arg-type]
        palette=tuple(palette),  # type: ignore[arg-type]
        block_data=tuple(block_data),
    )
