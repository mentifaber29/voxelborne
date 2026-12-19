from __future__ import annotations

import asyncio
from pathlib import Path


class FileSystemBlobStorage:
    def __init__(self, root: Path) -> None:
        self.root = root.resolve()

    async def put(self, key: str, value: bytes) -> None:
        path = self.local_path(key)
        await asyncio.to_thread(path.parent.mkdir, parents=True, exist_ok=True)
        temporary = path.with_suffix(path.suffix + ".tmp")
        await asyncio.to_thread(temporary.write_bytes, value)
        await asyncio.to_thread(temporary.replace, path)

    async def get(self, key: str) -> bytes:
        return await asyncio.to_thread(self.local_path(key).read_bytes)

    async def delete(self, key: str) -> None:
        path = self.local_path(key)

        def unlink() -> None:
            path.unlink(missing_ok=True)

        await asyncio.to_thread(unlink)

    def local_path(self, key: str) -> Path:
        path = (self.root / key).resolve()
        if path != self.root and self.root not in path.parents:
            raise ValueError("blob key leaves storage root")
        return path

