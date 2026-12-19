import zlib from "node:zlib";

/**
 * A small reader and writer for Java NBT, the format of Sponge schematics (`.schem`): big-endian,
 * one named root compound, gzip around it. Written here (round w1) rather than taken from
 * prismarine-nbt, which only mineflayer depends on: a schematic needs these few tags, and a reader
 * of our own checks every length against the bytes that are left before it allocates anything, as
 * the pipeline's reader does (pipeline/src/building_inference/schematic.py).
 */

export type Nbt =
  | { type: "byte"; value: number }
  | { type: "short"; value: number }
  | { type: "int"; value: number }
  | { type: "long"; value: bigint }
  | { type: "float"; value: number }
  | { type: "double"; value: number }
  | { type: "byteArray"; value: Uint8Array }
  | { type: "string"; value: string }
  | { type: "list"; of: NbtType; value: Nbt[] }
  | { type: "compound"; value: NbtCompound }
  | { type: "intArray"; value: Int32Array }
  | { type: "longArray"; value: BigInt64Array };

export type NbtType = Nbt["type"] | "end";
export type NbtCompound = { [name: string]: Nbt };

/** The file is not NBT as expected, or is larger than allowed. */
export class NbtError extends Error {}

const TYPES: NbtType[] = ["end", "byte", "short", "int", "long", "float", "double", "byteArray", "string", "list", "compound", "intArray", "longArray"];
const ID = new Map(TYPES.map((t, i) => [t, i]));
/** Minecraft's own limit on nesting. */
const MAX_DEPTH = 512;

/** Builders for the tags a schematic writes. */
export const tag = {
  byte: (value: number): Nbt => ({ type: "byte", value }),
  short: (value: number): Nbt => ({ type: "short", value }),
  int: (value: number): Nbt => ({ type: "int", value }),
  long: (value: bigint): Nbt => ({ type: "long", value }),
  string: (value: string): Nbt => ({ type: "string", value }),
  byteArray: (value: Uint8Array): Nbt => ({ type: "byteArray", value }),
  intArray: (value: ArrayLike<number>): Nbt => ({ type: "intArray", value: Int32Array.from(value) }),
  list: (of: NbtType, value: Nbt[] = []): Nbt => ({ type: "list", of, value }),
  compound: (value: NbtCompound): Nbt => ({ type: "compound", value })
};

class Reader {
  private offset = 0;
  private readonly view: DataView;
  private readonly text = new TextDecoder("utf-8");

  constructor(private readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get left(): number {
    return this.bytes.length - this.offset;
  }

  private need(count: number, what: string): void {
    if (!Number.isSafeInteger(count) || count < 0 || count > this.left) {
      throw new NbtError(`truncated NBT: ${what} needs ${count} bytes at offset ${this.offset}, ${this.left} left`);
    }
  }

  private take<T>(size: number, what: string, read: (at: number) => T): T {
    this.need(size, what);
    const value = read(this.offset);
    this.offset += size;
    return value;
  }

  u8 = (): number => this.take(1, "a tag type", (at) => this.view.getUint8(at));
  private i8 = (): number => this.take(1, "a byte", (at) => this.view.getInt8(at));
  private i16 = (): number => this.take(2, "a short", (at) => this.view.getInt16(at));
  private u16 = (): number => this.take(2, "a string length", (at) => this.view.getUint16(at));
  private i32 = (): number => this.take(4, "an int", (at) => this.view.getInt32(at));
  private i64 = (): bigint => this.take(8, "a long", (at) => this.view.getBigInt64(at));
  private f32 = (): number => this.take(4, "a float", (at) => this.view.getFloat32(at));
  private f64 = (): number => this.take(8, "a double", (at) => this.view.getFloat64(at));

  string(): string {
    const length = this.u16();
    this.need(length, "a string");
    const value = this.text.decode(this.bytes.subarray(this.offset, this.offset + length));
    this.offset += length;
    return value;
  }

  /** A length prefix, checked against what is left: `size` bytes per element at least. */
  private count(size: number, what: string): number {
    const n = this.i32();
    if (n < 0) throw new NbtError(`negative NBT ${what} length ${n}`);
    this.need(n * size, what);
    return n;
  }

  payload(type: number, depth: number): Nbt {
    if (depth > MAX_DEPTH) throw new NbtError(`NBT nested deeper than ${MAX_DEPTH}`);
    switch (type) {
      case 1:
        return { type: "byte", value: this.i8() };
      case 2:
        return { type: "short", value: this.i16() };
      case 3:
        return { type: "int", value: this.i32() };
      case 4:
        return { type: "long", value: this.i64() };
      case 5:
        return { type: "float", value: this.f32() };
      case 6:
        return { type: "double", value: this.f64() };
      case 7: {
        const n = this.count(1, "byte array");
        // A copy as a plain Uint8Array (a Buffer's slice would share its memory).
        const value = new Uint8Array(this.bytes.subarray(this.offset, this.offset + n));
        this.offset += n;
        return { type: "byteArray", value };
      }
      case 8:
        return { type: "string", value: this.string() };
      case 9: {
        const of = this.u8();
        if (of >= TYPES.length) throw new NbtError(`unknown NBT list type ${of}`);
        // Every element takes a byte at least (an empty compound is its end tag), which bounds n.
        const n = this.count(of === 0 ? 0 : 1, "list");
        if (of === 0 && n > 0) throw new NbtError("NBT list of end tags with elements");
        const value: Nbt[] = [];
        for (let i = 0; i < n; i++) value.push(this.payload(of, depth + 1));
        return { type: "list", of: TYPES[of], value };
      }
      case 10:
        return { type: "compound", value: this.compound(depth + 1) };
      case 11: {
        const n = this.count(4, "int array");
        const value = new Int32Array(n);
        for (let i = 0; i < n; i++) value[i] = this.i32();
        return { type: "intArray", value };
      }
      case 12: {
        const n = this.count(8, "long array");
        const value = new BigInt64Array(n);
        for (let i = 0; i < n; i++) value[i] = this.i64();
        return { type: "longArray", value };
      }
      default:
        throw new NbtError(`unknown NBT tag type ${type}`);
    }
  }

  compound(depth: number): NbtCompound {
    const value: NbtCompound = {};
    for (;;) {
      const type = this.u8();
      if (type === 0) return value;
      const name = this.string();
      value[name] = this.payload(type, depth);
    }
  }
}

/** Uncompressed NBT: the root's name and its compound. */
export function decodeNbt(bytes: Uint8Array): { name: string; value: NbtCompound } {
  const reader = new Reader(bytes);
  const type = reader.u8();
  if (type !== 10) throw new NbtError(`the NBT root must be a compound, got tag type ${type}`);
  const name = reader.string();
  return { name, value: reader.compound(1) };
}

class Writer {
  private readonly chunks: Buffer[] = [];

  bytes(): Buffer {
    return Buffer.concat(this.chunks);
  }

  private raw(size: number, write: (b: Buffer) => void): void {
    const b = Buffer.alloc(size);
    write(b);
    this.chunks.push(b);
  }

  u8(v: number): void {
    this.raw(1, (b) => b.writeUInt8(v));
  }

  i32(v: number): void {
    this.raw(4, (b) => b.writeInt32BE(v));
  }

  string(v: string): void {
    const encoded = Buffer.from(v, "utf8");
    if (encoded.length > 0xffff) throw new NbtError(`NBT string longer than 65535 bytes`);
    this.raw(2, (b) => b.writeUInt16BE(encoded.length));
    this.chunks.push(encoded);
  }

  payload(n: Nbt): void {
    switch (n.type) {
      case "byte":
        return this.raw(1, (b) => b.writeInt8(n.value));
      case "short":
        return this.raw(2, (b) => b.writeInt16BE(n.value));
      case "int":
        return this.i32(n.value);
      case "long":
        return this.raw(8, (b) => b.writeBigInt64BE(n.value));
      case "float":
        return this.raw(4, (b) => b.writeFloatBE(n.value));
      case "double":
        return this.raw(8, (b) => b.writeDoubleBE(n.value));
      case "byteArray":
        this.i32(n.value.length);
        this.chunks.push(Buffer.from(n.value));
        return;
      case "string":
        return this.string(n.value);
      case "list":
        if (n.value.some((item) => item.type !== n.of)) throw new NbtError(`NBT list of ${n.of} holds another type`);
        this.u8(ID.get(n.of) ?? 0);
        this.i32(n.value.length);
        for (const item of n.value) this.payload(item);
        return;
      case "compound":
        return this.compound(n.value);
      case "intArray":
        this.i32(n.value.length);
        for (const v of n.value) this.i32(v);
        return;
      case "longArray":
        this.i32(n.value.length);
        for (const v of n.value) this.raw(8, (b) => b.writeBigInt64BE(v));
        return;
    }
  }

  compound(value: NbtCompound): void {
    for (const [name, n] of Object.entries(value)) {
      this.u8(ID.get(n.type) ?? 0);
      this.string(name);
      this.payload(n);
    }
    this.u8(0);
  }
}

/** Uncompressed NBT with a named root compound. */
export function encodeNbt(name: string, value: NbtCompound): Buffer {
  const w = new Writer();
  w.u8(10);
  w.string(name);
  w.compound(value);
  return w.bytes();
}

export interface NbtLimits {
  /** The file as it is (gzip). */
  maxCompressedBytes: number;
  /** After gunzip, checked while it inflates: a small file cannot unpack into a huge one. */
  maxUncompressedBytes: number;
}

/** Gzipped NBT, as a .schem file holds it; refuses a file over the limits before it parses. */
export function readGzipNbt(bytes: Uint8Array, limits: NbtLimits): { name: string; value: NbtCompound } {
  if (bytes.length > limits.maxCompressedBytes) throw new NbtError(`the file has ${bytes.length} bytes, more than the ${limits.maxCompressedBytes} allowed`);
  if (bytes.length < 2 || bytes[0] !== 0x1f || bytes[1] !== 0x8b) throw new NbtError("not gzip-compressed NBT");
  let raw: Buffer;
  try {
    raw = zlib.gunzipSync(bytes, { maxOutputLength: limits.maxUncompressedBytes });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ERR_BUFFER_TOO_LARGE" || error instanceof RangeError) throw new NbtError(`it unpacks to more than the ${limits.maxUncompressedBytes} bytes allowed`);
    throw new NbtError(`invalid gzip stream: ${error instanceof Error ? error.message : String(error)}`);
  }
  return decodeNbt(raw);
}

export function writeGzipNbt(name: string, value: NbtCompound): Buffer {
  return zlib.gzipSync(encodeNbt(name, value));
}
