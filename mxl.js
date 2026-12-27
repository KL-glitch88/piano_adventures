export async function extractXmlFromMxl(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);

  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid .mxl archive (could not locate ZIP directory).');
  }

  const cdEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');
  const files = new Map();

  for (let i = 0; i < cdEntries; i++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const compression = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    const filename = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (filename.endsWith('/')) continue;

    // Read local file header to find exact data start
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compData = bytes.subarray(dataStart, dataStart + compSize);

    files.set(filename, { compression, compData });
  }

  async function readEntryText(entry) {
    if (entry.compression === 0) {
      return decoder.decode(entry.compData);
    }
    if (entry.compression === 8) {
      if (typeof DecompressionStream === 'undefined') {
        throw new Error('This browser cannot decompress .mxl files. Please export as uncompressed .musicxml or .xml.');
      }
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      writer.write(entry.compData);
      writer.close();
      const out = await new Response(ds.readable).arrayBuffer();
      return decoder.decode(out);
    }
    throw new Error(`Unsupported ZIP compression method (${entry.compression}) in .mxl file.`);
  }

  // Check META-INF/container.xml for rootfile path
  let targetPath = null;
  if (files.has('META-INF/container.xml')) {
    const containerXml = await readEntryText(files.get('META-INF/container.xml'));
    const containerDoc = new DOMParser().parseFromString(containerXml, 'application/xml');
    const rootfile = containerDoc.querySelector('rootfile');
    if (rootfile) {
      targetPath = rootfile.getAttribute('full-path');
    }
  }

  if (!targetPath || !files.has(targetPath)) {
    // Fallback: pick first .musicxml or .xml outside META-INF
    for (const key of files.keys()) {
      if (!key.startsWith('META-INF/') && /\.(musicxml|xml)$/i.test(key)) {
        targetPath = key;
        break;
      }
    }
  }

  if (!targetPath || !files.has(targetPath)) {
    throw new Error('No MusicXML score found inside the .mxl archive.');
  }

  return readEntryText(files.get(targetPath));
}
