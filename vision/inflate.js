// 内置 gzip 解压兜底（纯 JS inflate 实现，无第三方依赖）。
// 背景：部分安卓浏览器/WebView 没有 DecompressionStream，或有它却没有
// Blob.stream()/pipeThrough，V6.3 在这类环境下载完分片就在解压阶段失败。
// 这里实现完整的 DEFLATE（RFC 1951）+ gzip（RFC 1952）解码，
// 输出预分配、按进度回调并主动让出主线程，避免长时间卡死页面。

const LENGTH_BASE = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
const LENGTH_EXTRA = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
const DIST_BASE = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
const DIST_EXTRA = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
const CLEN_ORDER = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
const TABLE_BITS = 9;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function reverseBits(code, len) {
  let r = 0;
  for (let i = 0; i < len; i++) r = (r << 1) | ((code >>> i) & 1);
  return r;
}

// 构建 Huffman 解码器：9 位查表覆盖绝大多数短码，长码走逐位规范解码。
function buildHuffman(lengths) {
  const maxBits = Math.max(...lengths, 1);
  const counts = new Uint16Array(maxBits + 1);
  for (const len of lengths) if (len) counts[len]++;
  const offsets = new Uint16Array(maxBits + 2);
  for (let i = 1; i <= maxBits; i++) offsets[i + 1] = offsets[i] + counts[i];
  const symbols = new Uint16Array(lengths.length);
  const nextCode = new Uint32Array(maxBits + 1);
  let code = 0;
  for (let bits = 1; bits <= maxBits; bits++) {
    code = (code + counts[bits - 1]) << 1;
    nextCode[bits] = code;
  }
  const codes = new Uint32Array(lengths.length);
  const fillAt = offsets.slice();
  for (let sym = 0; sym < lengths.length; sym++) {
    const len = lengths[sym];
    if (!len) continue;
    codes[sym] = nextCode[len]++;
    symbols[fillAt[len]++] = sym;
  }
  const table = new Int32Array(1 << TABLE_BITS).fill(-1);
  for (let sym = 0; sym < lengths.length; sym++) {
    const len = lengths[sym];
    if (!len || len > TABLE_BITS) continue;
    const rev = reverseBits(codes[sym], len);
    const entry = (sym << 4) | len;
    for (let i = rev; i < table.length; i += (1 << len)) table[i] = entry;
  }
  return { counts, offsets, symbols, maxBits, table };
}

class BitReader {
  constructor(bytes, pos) {
    this.bytes = bytes;
    this.pos = pos;
    this.bitBuf = 0;
    this.bitCnt = 0;
  }
  fill(need) {
    while (this.bitCnt < need && this.pos < this.bytes.length) {
      this.bitBuf |= this.bytes[this.pos++] << this.bitCnt;
      this.bitCnt += 8;
    }
  }
  bits(need) {
    if (!need) return 0;
    this.fill(need);
    const value = this.bitBuf & ((1 << need) - 1);
    this.bitBuf >>>= need;
    this.bitCnt -= need;
    return value;
  }
  decode(huff) {
    this.fill(TABLE_BITS);
    const entry = huff.table[this.bitBuf & ((1 << TABLE_BITS) - 1)];
    if (entry >= 0) {
      const len = entry & 15;
      this.bitBuf >>>= len;
      this.bitCnt -= len;
      return entry >> 4;
    }
    // 长码：逐位规范解码
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len <= huff.maxBits; len++) {
      code |= this.bits(1);
      const count = huff.counts[len];
      if (code - first < count) return huff.symbols[index + (code - first)];
      index += count;
      first = (first + count) << 1;
      code <<= 1;
    }
    throw new Error('地形数据损坏（压缩编码无效）');
  }
  alignByte() {
    const drop = this.bitCnt % 8;
    this.bitBuf >>>= drop;
    this.bitCnt -= drop;
  }
}

function fixedHuffman() {
  const litLengths = new Uint8Array(288);
  litLengths.fill(8, 0, 144);
  litLengths.fill(9, 144, 256);
  litLengths.fill(7, 256, 280);
  litLengths.fill(8, 280, 288);
  const distLengths = new Uint8Array(32).fill(5);
  return [buildHuffman(litLengths), buildHuffman(distLengths)];
}

function dynamicHuffman(reader) {
  const hlit = reader.bits(5) + 257;
  const hdist = reader.bits(5) + 1;
  const hclen = reader.bits(4) + 4;
  const clenLengths = new Uint8Array(19);
  for (let i = 0; i < hclen; i++) clenLengths[CLEN_ORDER[i]] = reader.bits(3);
  const clenHuff = buildHuffman(clenLengths);
  const lengths = new Uint8Array(hlit + hdist);
  let i = 0;
  while (i < lengths.length) {
    const sym = reader.decode(clenHuff);
    if (sym < 16) {
      lengths[i++] = sym;
    } else if (sym === 16) {
      if (!i) throw new Error('地形数据损坏（重复编码无效）');
      const prev = lengths[i - 1];
      const repeat = 3 + reader.bits(2);
      for (let j = 0; j < repeat; j++) lengths[i++] = prev;
    } else if (sym === 17) {
      i += 3 + reader.bits(3);
    } else {
      i += 11 + reader.bits(7);
    }
  }
  if (i > lengths.length) throw new Error('地形数据损坏（码长溢出）');
  return [
    buildHuffman(lengths.subarray(0, hlit)),
    buildHuffman(lengths.subarray(hlit)),
  ];
}

// 解压 gzip 字节，返回 ArrayBuffer。onProgress(0..1) 可选。
export async function gunzip(bytes, onProgress) {
  if (bytes.length < 18 || bytes[0] !== 0x1f || bytes[1] !== 0x8b || bytes[2] !== 8) {
    throw new Error('地形数据不是有效的压缩包');
  }
  const flags = bytes[3];
  let pos = 10;
  if (flags & 0x04) { // FEXTRA
    const xlen = bytes[pos] | (bytes[pos + 1] << 8);
    pos += 2 + xlen;
  }
  if (flags & 0x08) { while (bytes[pos++]) { /* FNAME */ } }
  if (flags & 0x10) { while (bytes[pos++]) { /* FCOMMENT */ } }
  if (flags & 0x02) pos += 2; // FHCRC

  const trailer = bytes.length - 8;
  const expectedCrc = (bytes[trailer] | (bytes[trailer + 1] << 8) |
    (bytes[trailer + 2] << 16) | (bytes[trailer + 3] << 24)) >>> 0;
  const expectedSize = (bytes[trailer + 4] | (bytes[trailer + 5] << 8) |
    (bytes[trailer + 6] << 16) | (bytes[trailer + 7] << 24)) >>> 0;
  if (!expectedSize || expectedSize > 268435456) {
    throw new Error('地形数据大小异常');
  }

  const out = new Uint8Array(expectedSize);
  const reader = new BitReader(bytes, pos);
  let outPos = 0;
  let lastYield = performance.now();
  let lastReport = 0;

  for (;;) {
    const finalBlock = reader.bits(1);
    const blockType = reader.bits(2);
    if (blockType === 0) {
      reader.alignByte();
      // 对齐后 bitBuf 里可能还剩整字节，先取回
      const buffered = [];
      while (reader.bitCnt >= 8) {
        buffered.push(reader.bitBuf & 0xff);
        reader.bitBuf >>>= 8;
        reader.bitCnt -= 8;
      }
      const head = [...buffered];
      while (head.length < 4) head.push(bytes[reader.pos++]);
      const len = head[0] | (head[1] << 8);
      let copied = 0;
      for (let j = 4; j < head.length && copied < len; j++, copied++) {
        out[outPos++] = head[j];
      }
      while (copied < len) {
        out[outPos++] = bytes[reader.pos++];
        copied++;
      }
    } else {
      if (blockType === 3) throw new Error('地形数据损坏（压缩块类型无效）');
      const [litHuff, distHuff] = blockType === 1
        ? fixedHuffman()
        : dynamicHuffman(reader);
      for (;;) {
        const sym = reader.decode(litHuff);
        if (sym < 256) {
          out[outPos++] = sym;
        } else if (sym === 256) {
          break;
        } else {
          const li = sym - 257;
          if (li >= LENGTH_BASE.length) throw new Error('地形数据损坏（长度编码无效）');
          const length = LENGTH_BASE[li] + reader.bits(LENGTH_EXTRA[li]);
          const distSym = reader.decode(distHuff);
          if (distSym >= DIST_BASE.length) throw new Error('地形数据损坏（距离编码无效）');
          const dist = DIST_BASE[distSym] + reader.bits(DIST_EXTRA[distSym]);
          if (dist > outPos) throw new Error('地形数据损坏（回溯距离越界）');
          let from = outPos - dist;
          if (dist >= length) {
            out.set(out.subarray(from, from + length), outPos);
            outPos += length;
          } else {
            for (let j = 0; j < length; j++) out[outPos++] = out[from++];
          }
        }
        if (outPos - lastReport >= 4194304) {
          lastReport = outPos;
          if (onProgress) onProgress(outPos / expectedSize);
          const now = performance.now();
          if (now - lastYield > 60) {
            lastYield = now;
            await new Promise(r => setTimeout(r, 0));
          }
        }
      }
    }
    if (finalBlock) break;
  }

  if (outPos !== expectedSize) {
    throw new Error(`地形数据不完整（${outPos}/${expectedSize}）`);
  }
  if (crc32(out) !== expectedCrc) {
    throw new Error('地形数据校验失败，请重试');
  }
  if (onProgress) onProgress(1);
  return out.buffer;
}
