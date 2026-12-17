// A small ZIP writer for the .xlsx export (an .xlsx file is a ZIP of XML files).
// Entries are deflated with the browser's CompressionStream when available, otherwise stored.

export interface ZipEntry {
  name: string
  data: Uint8Array<ArrayBuffer>
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

async function deflateRaw(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer> | null> {
  if (typeof CompressionStream === 'undefined') return null
  try {
    const stream = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'))
    return new Uint8Array(await new Response(stream).arrayBuffer())
  } catch {
    return null
  }
}

function concat(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const result = new Uint8Array(parts.reduce((size, part) => size + part.length, 0))
  let offset = 0
  for (const part of parts) {
    result.set(part, offset)
    offset += part.length
  }
  return result
}

export async function createZip(entries: ZipEntry[], date = new Date()): Promise<Uint8Array<ArrayBuffer>> {
  const encoder = new TextEncoder()
  // MS-DOS date and time, as stored in ZIP headers
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1)
  const dosDate = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()

  const files: Uint8Array[] = []
  const directory: Uint8Array[] = []
  let offset = 0

  for (const entry of entries) {
    const name = encoder.encode(entry.name)
    const crc = crc32(entry.data)
    const deflated = await deflateRaw(entry.data)
    const compressed = deflated !== null && deflated.length < entry.data.length
    const body = compressed ? deflated : entry.data
    const method = compressed ? 8 : 0

    const local = new Uint8Array(30 + name.length)
    const header = new DataView(local.buffer)
    header.setUint32(0, 0x04034b50, true) // local file header signature
    header.setUint16(4, 20, true) // version needed to extract
    header.setUint16(6, 0x0800, true) // flags: UTF-8 file names
    header.setUint16(8, method, true)
    header.setUint16(10, dosTime, true)
    header.setUint16(12, dosDate, true)
    header.setUint32(14, crc, true)
    header.setUint32(18, body.length, true)
    header.setUint32(22, entry.data.length, true)
    header.setUint16(26, name.length, true)
    local.set(name, 30)
    files.push(local, body)

    const central = new Uint8Array(46 + name.length)
    const record = new DataView(central.buffer)
    record.setUint32(0, 0x02014b50, true) // central directory signature
    record.setUint16(4, 20, true) // version made by
    record.setUint16(6, 20, true) // version needed to extract
    record.setUint16(8, 0x0800, true)
    record.setUint16(10, method, true)
    record.setUint16(12, dosTime, true)
    record.setUint16(14, dosDate, true)
    record.setUint32(16, crc, true)
    record.setUint32(20, body.length, true)
    record.setUint32(24, entry.data.length, true)
    record.setUint16(28, name.length, true)
    record.setUint32(42, offset, true) // offset of the local header
    central.set(name, 46)
    directory.push(central)

    offset += local.length + body.length
  }

  const directorySize = directory.reduce((size, part) => size + part.length, 0)
  const end = new Uint8Array(22)
  const footer = new DataView(end.buffer)
  footer.setUint32(0, 0x06054b50, true) // end of central directory signature
  footer.setUint16(8, entries.length, true)
  footer.setUint16(10, entries.length, true)
  footer.setUint32(12, directorySize, true)
  footer.setUint32(16, offset, true)

  return concat([...files, ...directory, end])
}
