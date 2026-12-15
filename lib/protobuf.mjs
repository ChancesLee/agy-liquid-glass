/**
 * Minimal zero-dependency wire reader for local Antigravity protobuf blobs.
 * Unknown fields are skipped cleanly without throwing on nested helpers.
 */
function toBufferView(bytes) {
  if (!bytes) return Buffer.alloc(0);
  if (Buffer.isBuffer(bytes)) return bytes;
  if (ArrayBuffer.isView(bytes)) {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  return Buffer.from(bytes);
}

export function fields(bytes) {
  const data = toBufferView(bytes);
  const result = new Map();
  let offset = 0;

  const readVarintBig = (initValue, initShift) => {
    let value = BigInt(initValue);
    for (let shift = BigInt(initShift); shift < 70n && offset < data.length; shift += 7n) {
      const byte = data[offset++];
      value |= BigInt(byte & 127) << shift;
      if (!(byte & 128)) return value;
    }
    throw new Error('Invalid protobuf varint');
  };

  // Fast JS number path for <= 7 bytes (49 bits); falls back to BigInt for larger/negative 64-bit varints.
  const readVarintNumber = (signed64 = false) => {
    let val = 0;
    let mul = 1;
    for (let i = 0; i < 7 && offset < data.length; i++) {
      const byte = data[offset++];
      val += (byte & 127) * mul;
      if (!(byte & 128)) return val;
      mul *= 128;
    }
    if (offset >= data.length) {
      throw new Error('Invalid protobuf varint');
    }
    const big = readVarintBig(val, 49);
    return Number(signed64 ? BigInt.asIntN(64, big) : big);
  };

  while (offset < data.length) {
    const key = readVarintNumber(false);
    const number = key >>> 3;
    const wire = key & 7;
    if (!number) throw new Error('Invalid protobuf field number');

    let value;
    if (wire === 0) {
      value = readVarintNumber(true);
    } else if (wire === 1 || wire === 2 || wire === 5) {
      const length = wire === 2 ? readVarintNumber(false) : wire === 1 ? 8 : 4;
      if (length < 0 || offset + length > data.length) {
        throw new Error('Truncated protobuf payload');
      }
      value = data.subarray(offset, offset + length);
      offset += length;
    } else {
      throw new Error(`Unsupported protobuf wire type: ${wire}`);
    }

    let list = result.get(number);
    if (!list) {
      list = [];
      result.set(number, list);
    }
    list.push(value);
  }

  return result;
}

export const first = (map, number, fallback = null) => map?.get?.(number)?.[0] ?? fallback;

export const nested = (map, number) => {
  const raw = first(map, number);
  if (!raw || typeof raw === 'number') return new Map();
  try {
    return fields(raw);
  } catch {
    return new Map();
  }
};

export const string = (map, number) => {
  const raw = first(map, number);
  if (!raw || typeof raw === 'number') return '';
  return Buffer.isBuffer(raw) ? raw.toString('utf8') : toBufferView(raw).toString('utf8');
};

export function milliseconds(bytes) {
  if (!bytes || typeof bytes === 'number') return null;
  try {
    const map = fields(bytes);
    const secs = first(map, 1, 0);
    const nanos = first(map, 2, 0);
    if (typeof secs !== 'number' || typeof nanos !== 'number') return null;
    return secs * 1000 + nanos / 1e6;
  } catch {
    return null;
  }
}
