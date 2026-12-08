import { PublicKey } from "@solana/web3.js";

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export class BorshWriter {
  private chunks: Uint8Array[] = [];

  u8(v: number): this {
    this.chunks.push(new Uint8Array([v & 0xff]));
    return this;
  }

  u16(v: number): this {
    const buf = new Uint8Array(2);
    new DataView(buf.buffer).setUint16(0, v, true);
    this.chunks.push(buf);
    return this;
  }

  u32(v: number): this {
    const buf = new Uint8Array(4);
    new DataView(buf.buffer).setUint32(0, v, true);
    this.chunks.push(buf);
    return this;
  }

  u64(v: bigint): this {
    const buf = new Uint8Array(8);
    new DataView(buf.buffer).setBigUint64(0, v, true);
    this.chunks.push(buf);
    return this;
  }

  fixedBytes(bytes: Uint8Array, expectedLen: number): this {
    if (bytes.length !== expectedLen) {
      throw new Error(`Expected ${expectedLen} bytes, got ${bytes.length}`);
    }
    this.chunks.push(bytes);
    return this;
  }

  string(s: string): this {
    const encoded = textEncoder.encode(s);
    this.u32(encoded.length);
    this.chunks.push(encoded);
    return this;
  }

  toBuffer(): Buffer {
    const total = this.chunks.reduce((acc, c) => acc + c.length, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of this.chunks) {
      out.set(c, offset);
      offset += c.length;
    }
    return Buffer.from(out);
  }
}

export class BorshReader {
  private view: DataView;
  private offset = 0;

  constructor(private bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  u8(): number {
    const v = this.view.getUint8(this.offset);
    this.offset += 1;
    return v;
  }

  u16(): number {
    const v = this.view.getUint16(this.offset, true);
    this.offset += 2;
    return v;
  }

  u32(): number {
    const v = this.view.getUint32(this.offset, true);
    this.offset += 4;
    return v;
  }

  u64(): bigint {
    const v = this.view.getBigUint64(this.offset, true);
    this.offset += 8;
    return v;
  }

  fixedBytes(len: number): Uint8Array {
    const slice = this.bytes.slice(this.offset, this.offset + len);
    this.offset += len;
    return slice;
  }

  pubkey(): PublicKey {
    return new PublicKey(this.fixedBytes(32));
  }

  string(): string {
    const len = this.u32();
    const slice = this.fixedBytes(len);
    return textDecoder.decode(slice);
  }

  ascii(len: number): string {
    return textDecoder.decode(this.fixedBytes(len));
  }
}
