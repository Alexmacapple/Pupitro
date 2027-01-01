// Own the ZIP interpretation used by both WebAssembly and the legacy extractor.
// Return a bounded working archive without a comment: fflate otherwise searches
// for an EOCD signature inside that arbitrary comment instead of the real EOCD.
export function validateArchive(buffer) {
  const view = new DataView(buffer);
  if (buffer.byteLength < 22 || view.getUint32(0, true) !== 0x04034b50) throw new Error("Choisis un fichier MuseScore .mscz valide.");
  const failure = new Error("Archive MSCZ invalide, chiffrée ou trop volumineuse.");
  const invalid = () => { throw failure; };
  for (let pos = buffer.byteLength - 22; pos >= Math.max(0, buffer.byteLength - 65557); pos--) {
    if (view.getUint32(pos, true) === 0x06054b50 && pos + 22 + view.getUint16(pos + 20, true) === buffer.byteLength
      && view.getUint32(pos + 16, true) + view.getUint32(pos + 12, true) === pos) {
      try { return validateDirectory(buffer, view, pos, invalid); }
      catch (error) { if (error !== failure) throw error; }
    }
  }
  invalid();
}

function validateDirectory(buffer, view, end, invalid) {
  if (view.getUint16(end + 4, true) || view.getUint16(end + 6, true)) invalid();
  const count = view.getUint16(end + 10, true), directorySize = view.getUint32(end + 12, true);
  let pos = view.getUint32(end + 16, true), total = 0, hasScore = false;
  if (!count || count === 65535 || count !== view.getUint16(end + 8, true) || pos + directorySize !== end) invalid();
  const directoryStart = pos, directoryEnd = pos + directorySize, paths = {children: new Map(), type: null}, ranges = [];
  const utf8 = new TextDecoder("utf-8", {fatal: true});
  for (let i = 0; i < count; i++) {
    if (pos + 46 > directoryEnd || view.getUint32(pos, true) !== 0x02014b50) invalid();
    const flags = view.getUint16(pos + 8, true), method = view.getUint16(pos + 10, true);
    const nameSize = view.getUint16(pos + 28, true), extraSize = view.getUint16(pos + 30, true), commentSize = view.getUint16(pos + 32, true);
    const next = pos + 46 + nameSize + extraSize + commentSize;
    if (next > directoryEnd || flags & ~0x080e || ![0, 8].includes(method) || view.getUint16(pos + 34, true)) invalid();
    const crc = view.getUint32(pos + 16, true), packed = view.getUint32(pos + 20, true), unpacked = view.getUint32(pos + 24, true);
    // Stored entries are copied using packed bytes by fflate. The two sizes
    // must therefore agree before trusting unpacked as an allocation bound.
    total += unpacked;
    if (total > 200 * 1024 * 1024 || packed === 0xffffffff || unpacked === 0xffffffff || (!method && packed !== unpacked)) invalid();
    const encodedName = new Uint8Array(buffer, pos + 46, nameSize);
    let name;
    try { name = flags & 0x0800 ? utf8.decode(encodedName) : [...encodedName].map(byte => String.fromCharCode(byte)).join(""); }
    catch { invalid(); }
    const isDirectory = name.endsWith("/"), path = isDirectory ? name.slice(0, -1) : name, components = path.split("/");
    if (!path || path === "__proto__" || /[\0\\]/.test(name) || /^[a-z]:/i.test(name)
      || components.some(part => !part || part === "." || part === "..") || (isDirectory && unpacked)) invalid();
    // A trie checks parent/file conflicts without retaining every complete
    // prefix of a deeply nested filename (which would grow quadratically).
    let node = paths;
    for (const component of components) {
      if (node.type === "file") invalid();
      if (!node.children.has(component)) node.children.set(component, {children: new Map(), type: null});
      node = node.children.get(component);
    }
    if (node.type || (!isDirectory && node.children.size)) invalid();
    node.type = isDirectory ? "directory" : "file";
    const local = view.getUint32(pos + 42, true);
    if (local + 30 > directoryStart || view.getUint32(local, true) !== 0x04034b50
      || view.getUint16(local + 6, true) !== flags || view.getUint16(local + 8, true) !== method
      || view.getUint16(local + 26, true) !== nameSize) invalid();
    const dataStart = local + 30 + nameSize + view.getUint16(local + 28, true);
    let dataEnd = dataStart + packed;
    if (dataEnd > directoryStart) invalid();
    for (let n = 0; n < nameSize; n++) if (view.getUint8(local + 30 + n) !== encodedName[n]) invalid();
    const localValues = [view.getUint32(local + 14, true), view.getUint32(local + 18, true), view.getUint32(local + 22, true)];
    const expected = [crc, packed, unpacked];
    if (flags & 8) {
      if (localValues.some((value, index) => value && value !== expected[index])) invalid();
      const candidates = [dataEnd];
      if (dataEnd + 4 <= directoryStart && view.getUint32(dataEnd, true) === 0x08074b50) candidates.push(dataEnd + 4);
      const descriptors = candidates.filter(offset => offset + 12 <= directoryStart
        && expected.every((value, index) => view.getUint32(offset + index * 4, true) === value));
      if (descriptors.length !== 1) invalid();
      dataEnd = descriptors[0] + 12;
    } else if (localValues.some((value, index) => value !== expected[index])) invalid();
    ranges.push([local, dataEnd]);
    if (/\.mscx$/i.test(name)) hasScore = true;
    pos = next;
  }
  if (pos !== directoryEnd || !hasScore) invalid();
  ranges.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < ranges.length; i++) if (ranges[i][0] < ranges[i - 1][1]) invalid();
  if (end + 22 === buffer.byteLength) return buffer;
  const working = buffer.slice(0, end + 22);
  new DataView(working).setUint16(end + 20, 0, true);
  return working;
}

// The web engine loses the augmentation dot of a slashed half note in SVG.
// When a score holds one, use the short stem instead; the stored original is untouched.
export async function restoreHalfNoteDots(bytes) {
  const {unzipSync, zipSync} = await import("./assets/fflate.js");
  const isScore = name => /\.mscx$/i.test(name), slashed = /<minimStyle>2<\/minimStyle>/g;
  const scores = Object.entries(unzipSync(new Uint8Array(bytes), {filter: file => isScore(file.name)}))
    .map(([name, content]) => [name, new TextDecoder().decode(content)])
    .filter(([, xml]) => xml.search(slashed) >= 0 && /<dots>[1-9]<\/dots>\s*<durationType>half</.test(xml));
  if (!scores.length) return bytes;
  const files = unzipSync(new Uint8Array(bytes));
  for (const [name, xml] of scores) files[name] = new TextEncoder().encode(xml.replace(slashed, "<minimStyle>1</minimStyle>"));
  return zipSync(files, {level: 0}).buffer;
}

function scoreDocument(xml) {
  const document = new DOMParser().parseFromString(new TextDecoder().decode(xml), "application/xml");
  if (document.querySelector("parsererror") || document.documentElement.tagName !== "museScore") {
    throw new Error("La conversion interne de cette partition a échoué.");
  }
  return document;
}

export async function normalizeLegacyArchive(xml, archive) {
  const {unzipSync, zipSync} = await import("./assets/fflate.js");
  const files = unzipSync(new Uint8Array(validateArchive(archive)));
  const container = files["META-INF/container.xml"];
  if (!container) throw new Error("Le fichier MSCZ ne décrit pas sa partition principale.");
  const document = new DOMParser().parseFromString(new TextDecoder().decode(container), "application/xml");
  const path = document.querySelector("rootfiles > rootfile")?.getAttribute("full-path");
  if (!path || !files[path]) throw new Error("La partition principale est absente du fichier MSCZ.");
  files[path] = new Uint8Array(normalizeLegacyScore(xml, files[path]));
  if (Object.values(files).reduce((total, bytes) => total + bytes.length, 0) > 200 * 1024 * 1024) {
    throw new Error("La copie préparée dépasse la capacité de l’import local (200 Mo).");
  }
  // Reload the complete MSCZ, including its Pictures directory. Plain MSCX
  // loses image resources when MuseScore destroys the first loaded score.
  return zipSync(files, {level: 0}).buffer;
}

export function normalizeLegacyScore(xml, originalXml) {
  const document = scoreDocument(xml), original = scoreDocument(originalXml);
  const diagrams = [...document.getElementsByTagName("FretDiagram")];
  const sources = [...original.getElementsByTagName("FretDiagram")];
  if (diagrams.length !== sources.length) throw new Error("Les diagrammes d’accords ne correspondent plus au fichier d’origine.");
  const children = (element, name) => [...element.children].filter(child => child.tagName === name);
  const dots = element => children(element, "string").flatMap(string => children(string, "dot").map(dot => [Number(string.getAttribute("no")), Number(dot.getAttribute("fret") || dot.textContent)]));
  for (const [index, source] of sources.entries()) {
    const oldBarre = children(source, "barre")[0], diagram = diagrams[index];
    const content = children(diagram, "fretDiagram")[0];
    if (oldBarre && Number(oldBarre.textContent) > 0) {
      // MuseScore 2 stored an actual fret; MuseScore 3's legacy reader reduces
      // it to a boolean and chooses the first dot instead. Recover source facts.
      const originalDots = dots(source).sort((a,b) => a[0]-b[0]);
      if (!content || JSON.stringify(originalDots) !== JSON.stringify(dots(content).sort((a,b) => a[0]-b[0]))) {
        throw new Error("Un diagramme d’accord ne correspond plus au fichier d’origine.");
      }
      for (const barre of children(content, "barre")) barre.remove();
      const fret = Number(oldBarre.textContent), start = originalDots.find(([,dot]) => dot === fret)?.[0];
      if (start !== undefined) {
        const barre = document.createElement("barre");
        barre.setAttribute("start", String(start));barre.setAttribute("end", "-1");
        barre.textContent = String(fret);content.append(barre);
      }
    }
    // The reloaded copy targets MuseScore 3; retain its single explicit format.
    if (content) for (const child of [...children(diagram,"string"),...children(diagram,"barre")]) child.remove();
  }
  // MuseScore 2 did not synthesize Harmony labels. MuseScore 3 enables that
  // feature by default during migration; preserve the old playback semantics.
  for (const harmony of document.getElementsByTagName("Harmony")) {
    let play = [...harmony.children].find(child => child.tagName === "play");
    if (!play) { play = document.createElement("play"); harmony.append(play); }
    play.textContent = "0";
  }
  // With showBackTied=0, MuseScore 2 hides the fret of a tied continuation but
  // keeps its arc; the web engine drops both. Hide those frets one by one instead.
  const elements = (parent, name) => [...parent.getElementsByTagName(name)];
  const staves = elements(document, "Staff"), bodies = staves.filter(staff => staff.parentNode.tagName === "Score");
  for (const [index, staff] of staves.filter(staff => staff.parentNode.tagName === "Part").entries()) {
    const shown = elements(staff, "showBackTied")[0];
    if (shown?.textContent !== "0" || !bodies[index]) continue;
    shown.textContent = "1";
    for (const note of elements(bodies[index], "Note")) {
      const continued = children(note, "Spanner").some(spanner => spanner.getAttribute("type") === "Tie" && children(spanner, "prev").length);
      if (!continued || children(note, "visible").length) continue;
      const visible = document.createElement("visible");
      visible.textContent = "0";note.append(visible);
    }
  }
  return new TextEncoder().encode(new XMLSerializer().serializeToString(document)).buffer;
}

export async function readScoreSource(file, signal) {
  if (signal?.aborted) throw new DOMException("Import annulé.","AbortError");
  if (!/\.mscz$/i.test(file.name)) throw new Error("Choisis un fichier .mscz.");
  if (file.size > 50 * 1024 * 1024) throw new Error("Le fichier dépasse la capacité de l’import local (50 Mo).");
  const original = await file.arrayBuffer();
  const bytes = validateArchive(original);
  if (signal?.aborted) throw new DOMException("Import annulé.", "AbortError");
  const id = [...new Uint8Array(await crypto.subtle.digest("SHA-256", original))].map(x => x.toString(16).padStart(2, "0")).join("");
  if (signal?.aborted) throw new DOMException("Import annulé.", "AbortError");
  return {id,bytes,original};
}

export async function importScore(file, onProgress, signal, {resolveExisting} = {}) {
  const {id,bytes,original} = await readScoreSource(file, signal);
  const existing = await resolveExisting?.(id);
  if (signal?.aborted) throw new DOMException("Import annulé.", "AbortError");
  if (existing) return existing;
  // Own the bytes that were verified. In WebKit, persisting a File made from a
  // slice of another file can retain its backing file instead of just the MSCZ.
  const source = new Blob([original], {type:"application/octet-stream"});
  const prepared = await restoreHalfNoteDots(bytes);
  if (signal?.aborted) throw new DOMException("Import annulé.", "AbortError");
  const result = await new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./import-worker.js", import.meta.url), {type: "module"});
    const finish = (error, value) => {
      clearTimeout(timer); worker.terminate(); signal?.removeEventListener("abort", abort);
      if (error) reject(error); else resolve(value);
    };
    const abort = () => finish(new DOMException("Import annulé.", "AbortError"));
    const timer = setTimeout(() => finish(new Error("La préparation a dépassé deux minutes. Essaie une partition plus petite.")), 120000);
    signal?.addEventListener("abort", abort, {once: true});
    worker.onmessage = async ({data, ports}) => {
      if (data.type === "progress") onProgress(data.message);
      else if (data.type === "migrate-v2") {
        try {
          const bytes = await normalizeLegacyArchive(data.xml, data.archive);
          ports[0].postMessage({bytes}, [bytes]);
        } catch (error) { ports[0].postMessage({error: error.message}); }
        finally { ports[0].close(); }
      }
      else if (data.type === "result") finish(null, data);
      else if (data.type === "error") finish(new Error(data.message));
    };
    worker.onerror = event => { event.preventDefault(); finish(new Error("Le moteur de lecture n’a pas pu préparer cette partition.")); };
    worker.postMessage({bytes: prepared, filename: file.name}, [prepared]);
  });
  return {id, title: result.manifest.title, filename: file.name, source,
    importedAt: Date.now(), manifest: result.manifest, pages: result.pages, midi: result.midi, pdf: result.pdf};
}
