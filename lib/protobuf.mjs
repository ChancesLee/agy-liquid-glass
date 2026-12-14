/**
 * Minimal zero-dependency wire reader for local Antigravity protobuf blobs.
 * Unknown fields are skipped cleanly without throwing on nested helpers.
 */
export function fields(bytes) {
  const data = Buffer.from(bytes || []);
  const result = new Map();
  let offset = 0;

  const readVarint = () => {
    let value = 0n;
    for (let shift = 0n; shift < 70n && offset < data.length; shift += 7n) {
      const byte = data[offset++];
      value |= BigInt(byte & 127) << shift;
      if (!(byte & 128)) return value;
    }
    throw new Error('Invalid protobuf varint');
  };

  while (offset < data.length) {
    const key = Number(readVarint());
    const number = key >>> 3;
    const wire = key & 7;
    if (!number) throw new Error('Invalid protobuf field number');

    let value;
    if (wire === 0) {
      value = Number(BigInt.asIntN(64, readVarint()));
    } else if (wire === 1 || wire === 2 || wire === 5) {
      const length = wire === 2 ? Number(readVarint()) : wire === 1 ? 8 : 4;
      if (length < 0 || offset + length > data.length) {
        throw new Error('Truncated protobuf payload');
      }
      value = data.subarray(offset, offset + length);
      offset += length;
    } else {
      throw new Error(`Unsupported protobuf wire type: ${wire}`);
    }

    if (!result.has(number)) result.set(number, []);
    result.get(number).push(value);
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
  return Buffer.from(raw).toString('utf8');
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
