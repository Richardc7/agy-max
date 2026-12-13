(() => {
  const MODULE_ID = 'mobile-link';
  const DEFAULT_DIRECT_PORT = 47200;
  const OFFICIAL_RELAY = 'https://relay-hk1.baocode.dev';
  const POLL_FAST_MS = 1500;
  const POLL_NORMAL_MS = 5000;

  // =========================================================================
  // Pure-JS ISO/IEC 18004 QR Code Encoder (Byte Mode, Versions 1..40, L/M/Q/H)
  // Zero external dependencies, zero network requests.
  // =========================================================================

  const QR_EC_LEVELS = {
    L: { formatBits: 1, index: 0 },
    M: { formatBits: 0, index: 1 },
    Q: { formatBits: 3, index: 2 },
    H: { formatBits: 2, index: 3 }
  };

  // ISO/IEC 18004 Table 9: EC codewords per block, indexed by [levelIndex][version] (version 1..40)
  const QR_ECC_PER_BLOCK = [
    // L
    [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    // M
    [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    // Q
    [0, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    // H
    [0, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]
  ];

  // ISO/IEC 18004 Table 9: Number of EC blocks, indexed by [levelIndex][version] (version 1..40)
  const QR_NUM_BLOCKS = [
    // L
    [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    // M
    [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    // Q
    [0, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    // H
    [0, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81]
  ];

  // Precomputed GF(256) exp/log tables with primitive polynomial 0x11D
  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (() => {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11D;
    }
    for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = new Uint8Array([1]);
    for (let i = 0; i < degree; i++) {
      const next = new Uint8Array(poly.length + 1);
      const root = GF_EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], root);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeRemainder(data, ecLen, gen) {
    const rem = new Uint8Array(ecLen);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ rem[0];
      rem.copyWithin(0, 1);
      rem[ecLen - 1] = 0;
      if (factor !== 0) {
        for (let j = 0; j < ecLen; j++) {
          rem[j] ^= gfMul(gen[j + 1], factor);
        }
      }
    }
    return rem;
  }

  function qrRawDataModules(version) {
    let result = (16 * version + 128) * version + 64;
    if (version >= 2) {
      const numAlign = Math.floor(version / 7) + 2;
      result -= (25 * numAlign - 10) * numAlign - 55;
      if (version >= 7) result -= 36;
    }
    return result;
  }

  function qrTotalDataCodewords(version, levelIdx) {
    return Math.floor(qrRawDataModules(version) / 8) - QR_ECC_PER_BLOCK[levelIdx][version] * QR_NUM_BLOCKS[levelIdx][version];
  }

  function qrAlignmentPositions(version) {
    if (version === 1) return [];
    const size = version * 4 + 17;
    const numAlign = Math.floor(version / 7) + 2;
    const step = version === 32 ? 26 : Math.ceil((size - 13) / (numAlign * 2 - 2)) * 2;
    const result = [6];
    for (let pos = size - 7; result.length < numAlign; pos -= step) {
      result.splice(1, 0, pos);
    }
    return result;
  }

  function utf8BytesOf(str) {
    const s = String(str ?? '');
    if (typeof TextEncoder === 'function') {
      return new TextEncoder().encode(s);
    }
    const out = [];
    for (let i = 0; i < s.length; i++) {
      let cp = s.charCodeAt(i);
      if (cp >= 0xD800 && cp <= 0xDBFF && i + 1 < s.length) {
        const lo = s.charCodeAt(i + 1);
        if (lo >= 0xDC00 && lo <= 0xDFFF) {
          cp = ((cp - 0xD800) << 10) + (lo - 0xDC00) + 0x10000;
          i++;
        }
      }
      if (cp < 0x80) {
        out.push(cp);
      } else if (cp < 0x800) {
        out.push(0xC0 | (cp >> 6), 0x80 | (cp & 0x3F));
      } else if (cp < 0x10000) {
        out.push(0xE0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3F), 0x80 | (cp & 0x3F));
      } else {
        out.push(0xF0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3F), 0x80 | ((cp >> 6) & 0x3F), 0x80 | (cp & 0x3F));
      }
    }
    return Uint8Array.from(out);
  }

  function buildDataCodewords(bytes, version, levelIdx) {
    const dataCap = qrTotalDataCodewords(version, levelIdx);
    const dataCapBits = dataCap * 8;
    const countBits = version <= 9 ? 8 : 16;
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };
    pushBits(0b0100, 4); // Byte mode
    pushBits(bytes.length, countBits);
    for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);
    // Terminator (up to 4 zero bits)
    const termLen = Math.min(4, dataCapBits - bits.length);
    for (let i = 0; i < termLen; i++) bits.push(0);
    // Pad to byte boundary
    while (bits.length % 8 !== 0) bits.push(0);
    const codewords = new Uint8Array(dataCap);
    let idx = 0;
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      codewords[idx++] = b;
    }
    for (let padByte = 0xEC; idx < dataCap; padByte ^= 0xEC ^ 0x11) {
      codewords[idx++] = padByte;
    }
    return codewords;
  }

  function interleaveCodewords(dataCodewords, version, levelIdx) {
    const rawCodewords = Math.floor(qrRawDataModules(version) / 8);
    const numBlocks = QR_NUM_BLOCKS[levelIdx][version];
    const ecLen = QR_ECC_PER_BLOCK[levelIdx][version];
    const numShortBlocks = numBlocks - (rawCodewords % numBlocks);
    const shortBlockLen = Math.floor(rawCodewords / numBlocks);
    const shortDataLen = shortBlockLen - ecLen;
    const gen = rsGeneratorPoly(ecLen);

    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let b = 0; b < numBlocks; b++) {
      const dLen = shortDataLen + (b < numShortBlocks ? 0 : 1);
      const block = dataCodewords.subarray(offset, offset + dLen);
      offset += dLen;
      dataBlocks.push(block);
      ecBlocks.push(rsComputeRemainder(block, ecLen, gen));
    }

    const result = new Uint8Array(rawCodewords);
    let outIdx = 0;
    const maxDataLen = shortDataLen + (numShortBlocks < numBlocks ? 1 : 0);
    for (let i = 0; i < maxDataLen; i++) {
      for (let b = 0; b < numBlocks; b++) {
        if (i < dataBlocks[b].length) result[outIdx++] = dataBlocks[b][i];
      }
    }
    for (let i = 0; i < ecLen; i++) {
      for (let b = 0; b < numBlocks; b++) {
        result[outIdx++] = ecBlocks[b][i];
      }
    }
    return result;
  }

  function computeFormatBits(formatEcBits, mask) {
    const data = (formatEcBits << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) {
      rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function computeVersionBits(version) {
    let rem = version;
    for (let i = 0; i < 12; i++) {
      rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
    }
    return (version << 12) | rem;
  }

  function maskCondition(mask, r, c) {
    switch (mask) {
      case 0: return ((r + c) & 1) === 0;
      case 1: return (r & 1) === 0;
      case 2: return (c % 3) === 0;
      case 3: return ((r + c) % 3) === 0;
      case 4: return (((r >> 1) + Math.floor(c / 3)) & 1) === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return ((((r * c) % 2) + ((r * c) % 3)) & 1) === 0;
      case 7: return ((((r + c) % 2) + ((r * c) % 3)) & 1) === 0;
      default: return false;
    }
  }

  function evaluatePenalty(modules, size) {
    let penalty = 0;

    // Rule 1 (adjacent same-color runs >= 5) & Rule 3 (finder-like 1:1:3:1:1 patterns)
    const countFinderPattern = runs => {
      const n = runs[1];
      if (n <= 0) return 0;
      const core = runs[2] === n && runs[3] === n * 3 && runs[4] === n && runs[5] === n;
      if (!core) return 0;
      return (runs[0] >= n * 4 && runs[6] >= n ? 1 : 0) + (runs[6] >= n * 4 && runs[0] >= n ? 1 : 0);
    };
    const pushRun = (runs, len) => {
      runs[0] = runs[1];
      runs[1] = runs[2];
      runs[2] = runs[3];
      runs[3] = runs[4];
      runs[4] = runs[5];
      runs[5] = runs[6];
      runs[6] = len;
    };

    // Horizontal scan
    for (let r = 0; r < size; r++) {
      const rowOffset = r * size;
      let runColor = 0;
      let runLen = 0;
      const runs = [0, 0, 0, 0, 0, 0, 0];
      for (let c = 0; c < size; c++) {
        const cur = modules[rowOffset + c];
        if (cur === runColor) {
          runLen++;
          if (runLen === 5) penalty += 3;
          else if (runLen > 5) penalty += 1;
        } else {
          pushRun(runs, runLen);
          if (runColor === 0) penalty += countFinderPattern(runs) * 40;
          runColor = cur;
          runLen = 1;
        }
      }
      pushRun(runs, runLen);
      if (runColor === 0) {
        penalty += countFinderPattern(runs) * 40;
      } else {
        pushRun(runs, 0);
        penalty += countFinderPattern(runs) * 40;
      }
    }

    // Vertical scan
    for (let c = 0; c < size; c++) {
      let runColor = 0;
      let runLen = 0;
      const runs = [0, 0, 0, 0, 0, 0, 0];
      for (let r = 0; r < size; r++) {
        const cur = modules[r * size + c];
        if (cur === runColor) {
          runLen++;
          if (runLen === 5) penalty += 3;
          else if (runLen > 5) penalty += 1;
        } else {
          pushRun(runs, runLen);
          if (runColor === 0) penalty += countFinderPattern(runs) * 40;
          runColor = cur;
          runLen = 1;
        }
      }
      pushRun(runs, runLen);
      if (runColor === 0) {
        penalty += countFinderPattern(runs) * 40;
      } else {
        pushRun(runs, 0);
        penalty += countFinderPattern(runs) * 40;
      }
    }

    // Rule 2: 2x2 same-color blocks
    for (let r = 0; r < size - 1; r++) {
      const o1 = r * size;
      const o2 = o1 + size;
      for (let c = 0; c < size - 1; c++) {
        const color = modules[o1 + c];
        if (color === modules[o1 + c + 1] && color === modules[o2 + c] && color === modules[o2 + c + 1]) {
          penalty += 3;
        }
      }
    }

    // Rule 4: Balance of dark vs light modules
    let dark = 0;
    const total = size * size;
    for (let i = 0; i < total; i++) dark += modules[i];
    const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
    if (k > 0) penalty += k * 10;

    return penalty;
  }

  function encodeQrMatrix(input, ecLevelName = 'M') {
    const levelKey = String(ecLevelName || 'M').toUpperCase();
    const ecSpec = QR_EC_LEVELS[levelKey] || QR_EC_LEVELS.M;
    const levelIdx = ecSpec.index;
    const bytes = input instanceof Uint8Array ? input : utf8BytesOf(input);

    // Choose minimal version 1..40 that fits Byte Mode payload
    let version = 0;
    for (let v = 1; v <= 40; v++) {
      const capBits = qrTotalDataCodewords(v, levelIdx) * 8;
      const neededBits = 4 + (v <= 9 ? 8 : 16) + bytes.length * 8;
      if (neededBits <= capBits) {
        version = v;
        break;
      }
    }
    if (!version) {
      throw new Error(`QR payload too large (${bytes.length} bytes) for EC level ${levelKey}`);
    }

    const size = version * 4 + 17;
    const baseModules = new Uint8Array(size * size);
    const isFunction = new Uint8Array(size * size);
    const setFunc = (r, c, dark) => {
      if (r < 0 || r >= size || c < 0 || c >= size) return;
      const idx = r * size + c;
      baseModules[idx] = dark ? 1 : 0;
      isFunction[idx] = 1;
    };

    // Timing patterns
    for (let i = 0; i < size; i++) {
      setFunc(6, i, (i & 1) === 0);
      setFunc(i, 6, (i & 1) === 0);
    }

    // Finder patterns + 1-module white separators
    const drawFinder = (cr, cc) => {
      for (let dr = -4; dr <= 4; dr++) {
        for (let dc = -4; dc <= 4; dc++) {
          const r = cr + dr;
          const c = cc + dc;
          if (r < 0 || r >= size || c < 0 || c >= size) continue;
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFunc(r, c, dist !== 2 && dist !== 4);
        }
      }
    };
    drawFinder(3, 3);
    drawFinder(3, size - 4);
    drawFinder(size - 4, 3);

    // Alignment patterns
    const alignPos = qrAlignmentPositions(version);
    const nAlign = alignPos.length;
    for (let i = 0; i < nAlign; i++) {
      for (let j = 0; j < nAlign; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === nAlign - 1) || (i === nAlign - 1 && j === 0)) continue;
        const cr = alignPos[i];
        const cc = alignPos[j];
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dist = Math.max(Math.abs(dr), Math.abs(dc));
            setFunc(cr + dr, cc + dc, dist !== 1);
          }
        }
      }
    }

    // Reserve format information areas (values written per mask below)
    const writeFormatBits = (mods, maskPattern, markFunction) => {
      const bits = computeFormatBits(ecSpec.formatBits, maskPattern);
      const put = (r, c, val) => {
        const idx = r * size + c;
        mods[idx] = val ? 1 : 0;
        if (markFunction) isFunction[idx] = 1;
      };
      // Copy 1 (around top-left finder)
      for (let i = 0; i <= 5; i++) put(i, 8, (bits >>> i) & 1);
      put(7, 8, (bits >>> 6) & 1);
      put(8, 8, (bits >>> 7) & 1);
      put(8, 7, (bits >>> 8) & 1);
      for (let i = 9; i < 15; i++) put(8, 14 - i, (bits >>> i) & 1);
      // Copy 2 (top-right and bottom-left)
      for (let i = 0; i < 8; i++) put(8, size - 1 - i, (bits >>> i) & 1);
      for (let i = 8; i < 15; i++) put(size - 15 + i, 8, (bits >>> i) & 1);
      // Always-dark module
      put(size - 8, 8, 1);
    };
    writeFormatBits(baseModules, 0, true);

    // Version information (versions 7..40)
    if (version >= 7) {
      const vBits = computeVersionBits(version);
      for (let i = 0; i < 18; i++) {
        const bit = (vBits >>> i) & 1;
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setFunc(b, a, bit);
        setFunc(a, b, bit);
      }
    }

    // Build & interleave data + Reed-Solomon EC codewords
    const dataCW = buildDataCodewords(bytes, version, levelIdx);
    const allCW = interleaveCodewords(dataCW, version, levelIdx);

    // Place codeword bits in zigzag scan
    let bitIdx = 0;
    const totalBits = allCW.length * 8;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      const upward = (((right + 1) & 2) === 0);
      for (let vert = 0; vert < size; vert++) {
        const r = upward ? size - 1 - vert : vert;
        for (let j = 0; j < 2; j++) {
          const c = right - j;
          const idx = r * size + c;
          if (!isFunction[idx]) {
            let dark = 0;
            if (bitIdx < totalBits) {
              dark = (allCW[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
              bitIdx++;
            }
            baseModules[idx] = dark;
          }
        }
      }
    }

    // Evaluate all 8 masks and choose minimal penalty
    let bestMask = 0;
    let bestPenalty = Infinity;
    let bestModules = null;
    for (let mask = 0; mask < 8; mask++) {
      const cand = new Uint8Array(baseModules);
      for (let r = 0; r < size; r++) {
        const rowOff = r * size;
        for (let c = 0; c < size; c++) {
          const idx = rowOff + c;
          if (!isFunction[idx] && maskCondition(mask, r, c)) {
            cand[idx] ^= 1;
          }
        }
      }
      writeFormatBits(cand, mask, false);
      const pen = evaluatePenalty(cand, size);
      if (pen < bestPenalty) {
        bestPenalty = pen;
        bestMask = mask;
        bestModules = cand;
      }
    }

    return {
      version,
      ecLevel: levelKey,
      mask: bestMask,
      size,
      modules: bestModules
    };
  }

  function buildQrSvgPath(qr, quietZone = 4) {
    const { size, modules } = qr;
    const q = Math.max(0, Number(quietZone) || 0);
    const parts = [];
    for (let r = 0; r < size; r++) {
      const rowOff = r * size;
      let c = 0;
      while (c < size) {
        if (!modules[rowOff + c]) {
          c++;
          continue;
        }
        const start = c;
        while (c < size && modules[rowOff + c]) c++;
        const len = c - start;
        parts.push(`M${start + q},${r + q}h${len}v1h-${len}z`);
      }
    }
    return {
      viewBoxSize: size + q * 2,
      pathD: parts.join('')
    };
  }

  function renderQrSvgString(text, ecLevel = 'M', quietZone = 4) {
    const qr = encodeQrMatrix(text, ecLevel);
    const { viewBoxSize, pathD } = buildQrSvgPath(qr, quietZone);
    return {
      ...qr,
      viewBoxSize,
      pathD,
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewBoxSize} ${viewBoxSize}" shape-rendering="crispEdges"><rect width="${viewBoxSize}" height="${viewBoxSize}" fill="#ffffff"/><path d="${pathD}" fill="#000000"/></svg>`
    };
  }

  // =========================================================================
  // Helpers
  // =========================================================================

  function normalizeRelayUrl(raw) {
    if (typeof raw !== 'string') return { ok: false, error: 'invalid' };
    let value = raw.trim();
    if (!value) return { ok: false, error: 'empty' };
    if (/\s/.test(value)) return { ok: false, error: 'invalid' };
    if (!value.includes('://')) value = `https://${value}`;

    let parsed;
    try {
      parsed = new URL(value);
    } catch {
      return { ok: false, error: 'invalid' };
    }

    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return { ok: false, error: 'protocol' };
    if (!parsed.hostname) return { ok: false, error: 'invalid' };
    if (parsed.username || parsed.password) return { ok: false, error: 'auth' };
    if (parsed.search || parsed.hash) return { ok: false, error: 'params' };
    if (parsed.pathname && parsed.pathname !== '/') return { ok: false, error: 'path' };

    const rawHost = parsed.hostname;
    const host = rawHost.includes(':') && !rawHost.startsWith('[') ? `[${rawHost}]` : rawHost;
    const port = parsed.port ? `:${parsed.port}` : '';
    return { ok: true, url: `${parsed.protocol}//${host}${port}` };
  }

  function formatSafetyCodeGroups(pending) {
    if (!pending || typeof pending !== 'object') return [];
    if (Array.isArray(pending.codeGroups) && pending.codeGroups.length > 0) {
      return pending.codeGroups.map(g => String(g || '').trim()).filter(Boolean);
    }
    const raw = String(pending.safetyCode || '').trim();
    if (!raw) return [];
    const parts = raw.split(/\s+/).filter(Boolean);
    if (parts.length > 1) return parts;
    const digits = raw.replace(/\D/g, '');
    if (digits.length === 12) {
      return [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6, 9), digits.slice(9, 12)];
    }
    return [raw];
  }

  function normalizeDirectPort(raw, fallback = DEFAULT_DIRECT_PORT) {
    const n = Number(String(raw ?? '').trim());
    if (!Number.isInteger(n) || n < 1024 || n > 65535) return fallback;
    return n;
  }

  function isPortConflictError(errText) {
    const raw = String(errText || '').trim();
    if (!raw) return false;
    return /EADDRINUSE|address already in use|port\s+\d+\s+.*in use|already in use|already bound|端口.*占用|連接埠.*佔用|only one usage of each socket address/i.test(raw);
  }

  function createMobileLink(env = {}) {
    const doc = env.document || (typeof document !== 'undefined' ? document : null);
    const win = env.window || (typeof window !== 'undefined' ? window : globalThis);
    const requestFn = typeof env.request === 'function' ? env.request : async () => ({ ok: false });
    const getOptions = typeof env.options === 'function' ? env.options : () => ({});
    const hasMod = typeof env.hasModule === 'function' ? env.hasModule : () => true;
    const isSsh = typeof env.isSsh === 'function' ? env.isSsh : () => false;
    const defaultWriteClipboard = typeof env.writeClipboardText === 'function' ? env.writeClipboardText : null;
    const envUiText = typeof env.uiText === 'function' ? env.uiText : null;

    let disposed = false;
    let cachedState = null;
    const activeCleanups = new Set();

    const LONG_TIMEOUT_METHODS = new Set(['mobileLink.setConfig', 'mobileLink.beginPairing', 'mobileLink.restart']);

    async function callRpc(method, payload = {}) {
      if (disposed) return { ok: false, error: 'disposed' };
      const res = await (LONG_TIMEOUT_METHODS.has(method)
        ? requestFn(method, payload, 30000)
        : requestFn(method, payload));
      if (res && typeof res === 'object' && res.ok !== false && ('status' in res || 'enabled' in res || 'phones' in res)) {
        cachedState = res;
      }
      return res;
    }

    async function fetchState() {
      return callRpc('mobileLink.getState', {});
    }

    async function copyToClipboard(textVal, apiWriteClipboard) {
      const value = String(textVal || '');
      if (!value) return false;
      const writer = typeof apiWriteClipboard === 'function' ? apiWriteClipboard : defaultWriteClipboard;
      if (typeof writer === 'function') {
        try {
          await writer(value);
          return true;
        } catch {}
      }
      try {
        if (win?.navigator?.clipboard?.writeText) {
          await win.navigator.clipboard.writeText(value);
          return true;
        }
      } catch {}
      return false;
    }

    function resolveLanguage(optsObj, apiTextFn) {
      const lg = String(optsObj?.language || getOptions()?.language || '').trim();
      if (lg) return lg;
      const probe = typeof apiTextFn === 'function' ? apiTextFn : envUiText;
      if (typeof probe === 'function') {
        try {
          const out = probe('连接', 'Link');
          if (out === 'Link') return 'en';
          if (out === '連線') return 'zh-TW';
        } catch {}
      }
      return 'zh-CN';
    }

    function createTranslator(optsObj, apiTextFn) {
      const lang = resolveLanguage(optsObj, apiTextFn);
      const tr = (zh, tw, en) => {
        if (lang === 'en' || lang === 'ja' || lang === 'ko') return en;
        if (lang === 'zh-TW' || lang === 'yue') {
          if (tw) return tw;
          return typeof globalThis.__agyToZhTw === 'function' ? globalThis.__agyToZhTw(zh) : zh;
        }
        return zh;
      };
      return { lang, tr };
    }

    function formatLastSeen(ts, tr, lang) {
      const n = Number(ts);
      if (!Number.isFinite(n) || n <= 0) return tr('离线', '離線', 'Offline');
      const diffSec = Math.max(0, Math.floor((Date.now() - n) / 1000));
      if (diffSec < 60) return tr('上次在线：刚刚', '上次在線：剛剛', 'Last seen: just now');
      if (diffSec < 3600) {
        const m = Math.floor(diffSec / 60);
        return tr(`上次在线：${m} 分钟前`, `上次在線：${m} 分鐘前`, `Last seen: ${m}m ago`);
      }
      if (diffSec < 86400) {
        const hrs = Math.floor(diffSec / 3600);
        return tr(`上次在线：${hrs} 小时前`, `上次在線：${hrs} 小時前`, `Last seen: ${hrs}h ago`);
      }
      try {
        const formatted = new Date(n).toLocaleString(lang || 'zh-CN', { hour12: false });
        return tr(`上次在线：${formatted}`, `上次在線：${formatted}`, `Last seen: ${formatted}`);
      } catch {
        return tr('离线', '離線', 'Offline');
      }
    }

    function formatRemaining(expiresAt, remainingSeconds, nowMs, tr) {
      let secs = null;
      if (Number.isFinite(Number(expiresAt)) && Number(expiresAt) > 0) {
        secs = Math.max(0, Math.floor((Number(expiresAt) - nowMs) / 1000));
      } else if (Number.isFinite(Number(remainingSeconds))) {
        secs = Math.max(0, Math.floor(Number(remainingSeconds)));
      }
      if (secs == null) return '';
      if (secs <= 0) {
        return tr('二维码已过期，请点击「换一个」重新生成', 'QR 碼已過期，請點擊「換一個」重新產生', 'QR code expired. Click "Refresh" to generate a new one.');
      }
      const m = Math.floor(secs / 60);
      const s = secs % 60;
      const padS = String(s).padStart(2, '0');
      if (m > 0) {
        return tr(`有效期剩余 ${m} 分 ${padS} 秒`, `有效期限剩餘 ${m} 分 ${padS} 秒`, `Expires in ${m}m ${padS}s`);
      }
      return tr(`有效期剩余 ${s} 秒`, `有效期限剩餘 ${s} 秒`, `Expires in ${s}s`);
    }

    function renderPanelContent(api) {
      if (disposed || !api || !api.h) return null;
      const { R, h, text, settingsSection, Select, UP, TP, Uy, XP, writeClipboardText } = api;
      const opts = api.options || getOptions();
      const { lang, tr } = createTranslator(opts, text);
      const useState = typeof R?.useState === 'function' ? R.useState : null;
      const useEffect = typeof R?.useEffect === 'function' ? R.useEffect : null;
      const useRef = typeof R?.useRef === 'function' ? R.useRef : null;
      const useMemo = typeof R?.useMemo === 'function' ? R.useMemo : null;

      const defaultState = {
        ok: true,
        enabled: Boolean(opts.mobileLinkEnabled),
        status: opts.mobileLinkEnabled ? 'starting' : 'off',
        error: '',
        errorCode: '',
        deviceName: String(opts.mobileLinkDeviceName || ''),
        fingerprint: '',
        publicKey: '',
        nodeId: '',
        relayMode: String(opts.mobileLinkRelayMode || 'direct'),
        relays: Array.isArray(opts.mobileLinkRelays) ? opts.mobileLinkRelays : [OFFICIAL_RELAY],
        activeRelays: [],
        direct: (opts.mobileLinkRelayMode || 'direct') === 'direct',
        directPort: normalizeDirectPort(opts.mobileLinkDirectPort, DEFAULT_DIRECT_PORT),
        publicAddress: String(opts.mobileLinkPublicAddress || ''),
        discoverable: opts.mobileLinkDiscoverable !== false,
        lanDiscoverySupported: true,
        lanAddrs: [],
        publicAddrs: [],
        addrs: [],
        config: {
          mobileLinkEnabled: Boolean(opts.mobileLinkEnabled),
          mobileLinkRelayMode: String(opts.mobileLinkRelayMode || 'direct'),
          mobileLinkDirectPort: normalizeDirectPort(opts.mobileLinkDirectPort, DEFAULT_DIRECT_PORT),
          mobileLinkRelays: Array.isArray(opts.mobileLinkRelays) ? opts.mobileLinkRelays : [OFFICIAL_RELAY],
          mobileLinkPublicAddress: String(opts.mobileLinkPublicAddress || ''),
          mobileLinkDiscoverable: opts.mobileLinkDiscoverable !== false,
          mobileLinkDeviceName: String(opts.mobileLinkDeviceName || '')
        },
        pairing: null,
        pairingPending: false,
        pending: null,
        phones: []
      };

      const [linkState, setLinkState] = useState ? useState(() => cachedState || defaultState) : [cachedState || defaultState, () => {}];
      const [busyAction, setBusyAction] = useState ? useState('') : ['', () => {}];
      const [feedback, setFeedback] = useState ? useState('') : ['', () => {}];
      const [feedbackTone, setFeedbackTone] = useState ? useState('muted') : ['muted', () => {}];
      const [networkOpen, setNetworkOpen] = useState ? useState(false) : [false, () => {}];
      const [portDraft, setPortDraft] = useState ? useState(() => String((cachedState || defaultState).directPort || DEFAULT_DIRECT_PORT)) : [String((cachedState || defaultState).directPort || DEFAULT_DIRECT_PORT), () => {}];
      const [publicAddrDraft, setPublicAddrDraft] = useState ? useState(() => String((cachedState || defaultState).publicAddress || '')) : [String((cachedState || defaultState).publicAddress || ''), () => {}];
      const [deviceNameDraft, setDeviceNameDraft] = useState ? useState(() => String((cachedState || defaultState).config?.mobileLinkDeviceName || '')) : [String((cachedState || defaultState).config?.mobileLinkDeviceName || ''), () => {}];
      const [relayInput, setRelayInput] = useState ? useState('') : ['', () => {}];
      const [copiedKey, setCopiedKey] = useState ? useState('') : ['', () => {}];
      const [nowMs, setNowMs] = useState ? useState(() => Date.now()) : [Date.now(), () => {}];

      const copyTimerRef = useRef ? useRef(null) : { current: null };
      const copyCleanupRef = useRef ? useRef(null) : { current: null };
      const lastServerDraftsRef = useRef ? useRef({
        port: String((cachedState || defaultState).directPort || DEFAULT_DIRECT_PORT),
        publicAddr: String((cachedState || defaultState).publicAddress || ''),
        deviceName: String((cachedState || defaultState).config?.mobileLinkDeviceName || ''),
        hydrated: Boolean(cachedState)
      }) : { current: { port: '', publicAddr: '', deviceName: '', hydrated: false } };

      const clearCopyTimer = () => {
        if (copyCleanupRef.current) {
          activeCleanups.delete(copyCleanupRef.current);
          copyCleanupRef.current = null;
        }
        if (copyTimerRef.current) {
          clearTimeout(copyTimerRef.current);
          copyTimerRef.current = null;
        }
      };

      const applyStateUpdate = next => {
        if (!next || typeof next !== 'object') return;
        cachedState = next;
        setLinkState(next);
        const srvPort = String(next.directPort ?? next.config?.mobileLinkDirectPort ?? DEFAULT_DIRECT_PORT);
        const srvPub = String(next.publicAddress ?? next.config?.mobileLinkPublicAddress ?? '');
        const srvName = String(next.config?.mobileLinkDeviceName ?? '');
        const prev = lastServerDraftsRef.current;
        if (!prev.hydrated || prev.port !== srvPort) {
          prev.port = srvPort;
          setPortDraft(srvPort);
        }
        if (!prev.hydrated || prev.publicAddr !== srvPub) {
          prev.publicAddr = srvPub;
          setPublicAddrDraft(srvPub);
        }
        if (!prev.hydrated || prev.deviceName !== srvName) {
          prev.deviceName = srvName;
          setDeviceNameDraft(srvName);
        }
        prev.hydrated = true;
      };

      // Initial fetch on mount
      if (useEffect) {
        useEffect(() => {
          let cancelled = false;
          void fetchState().then(res => {
            if (!cancelled && res && typeof res === 'object' && res.ok !== false) {
              applyStateUpdate(res);
            }
          }).catch(() => {});
          return () => {
            cancelled = true;
            clearCopyTimer();
          };
        }, []);

        // Lightweight status polling when active (fast while pairing/pending/starting/installing/connecting, slower when online/degraded)
        const activeStatus = String(linkState?.status || '');
        const shouldPollFast = Boolean(
          linkState?.pairing ||
          linkState?.pairingPending ||
          linkState?.pending ||
          activeStatus === 'starting' ||
          activeStatus === 'installing' ||
          activeStatus === 'connecting'
        );
        const shouldPollSlow = Boolean(
          linkState?.enabled && (activeStatus === 'online' || activeStatus === 'degraded')
        );
        const pollMs = shouldPollFast ? POLL_FAST_MS : (shouldPollSlow ? POLL_NORMAL_MS : 0);

        useEffect(() => {
          if (!pollMs || disposed) return;
          let cancelled = false;
          const tick = () => {
            if (cancelled || disposed) return;
            if (doc?.visibilityState === 'hidden') return;
            void fetchState().then(res => {
              if (!cancelled && res && typeof res === 'object' && res.ok !== false) {
                applyStateUpdate(res);
              }
            }).catch(() => {});
          };
          const timer = setInterval(tick, pollMs);
          const cleanup = () => {
            cancelled = true;
            clearInterval(timer);
          };
          activeCleanups.add(cleanup);
          return () => {
            activeCleanups.delete(cleanup);
            cleanup();
          };
        }, [pollMs]);

        // Local 1s countdown ticker while pairing QR is visible
        const expiresAtVal = Number(linkState?.pairing?.expiresAt || 0);
        useEffect(() => {
          if (!expiresAtVal || disposed) return;
          let cancelled = false;
          let expiredRefetched = false;
          setNowMs(Date.now());
          const timer = setInterval(() => {
            if (cancelled || disposed) return;
            const cur = Date.now();
            setNowMs(cur);
            if (cur >= expiresAtVal + 1000) {
              clearInterval(timer);
              if (!expiredRefetched) {
                expiredRefetched = true;
                void fetchState().then(res => {
                  if (!cancelled && !disposed && res && typeof res === 'object' && res.ok !== false) {
                    applyStateUpdate(res);
                  }
                }).catch(() => {});
              }
            }
          }, 1000);
          const cleanup = () => {
            cancelled = true;
            clearInterval(timer);
          };
          activeCleanups.add(cleanup);
          return () => {
            activeCleanups.delete(cleanup);
            cleanup();
          };
        }, [expiresAtVal]);
      }

      const showFeedback = (msg, tone = 'muted') => {
        setFeedback(msg);
        setFeedbackTone(tone);
      };

      const runRpcAction = async (actionKey, rpcMethod, payload, okMsg) => {
        setBusyAction(actionKey);
        showFeedback('', 'muted');
        try {
          const res = await callRpc(rpcMethod, payload);
          if (res && typeof res === 'object' && res.ok === false) {
            showFeedback(String(res.error || tr('操作失败', '操作失敗', 'Action failed')), 'error');
            return res;
          }
          if (res && typeof res === 'object' && ('status' in res || 'enabled' in res || 'phones' in res)) {
            applyStateUpdate(res);
          } else {
            const latest = await fetchState().catch(() => null);
            if (latest && latest.ok !== false) applyStateUpdate(latest);
          }
          if (okMsg) showFeedback(okMsg, 'ok');
          return res;
        } catch (err) {
          showFeedback(String(err?.message || err || tr('操作失败', '操作失敗', 'Action failed')), 'error');
          return { ok: false, error: String(err?.message || err) };
        } finally {
          setBusyAction('');
        }
      };

      const handleCopy = async (key, value, okMsg) => {
        const ok = await copyToClipboard(value, writeClipboardText);
        if (ok) {
          setCopiedKey(key);
          showFeedback(okMsg, 'ok');
          clearCopyTimer();
          if (typeof setTimeout === 'function' && !disposed) {
            const timerId = setTimeout(() => {
              clearCopyTimer();
              if (!disposed) setCopiedKey('');
            }, 2500);
            copyTimerRef.current = timerId;
            const cleanup = () => {
              clearTimeout(timerId);
              if (copyTimerRef.current === timerId) copyTimerRef.current = null;
              if (copyCleanupRef.current === cleanup) copyCleanupRef.current = null;
            };
            copyCleanupRef.current = cleanup;
            activeCleanups.add(cleanup);
          }
        } else {
          showFeedback(tr('无法写入剪贴板，请手动复制', '無法寫入剪貼簿，請手動複製', 'Could not write to clipboard.'), 'error');
        }
      };

      const handleBeginPairing = async (isRefresh = false) => {
        setBusyAction(isRefresh ? 'refreshQr' : 'beginPairing');
        showFeedback('', 'muted');
        try {
          const res = await callRpc('mobileLink.beginPairing', {});
          if (res && res.ok === false) {
            showFeedback(String(res.error || tr('生成二维码失败', '產生 QR 碼失敗', 'Failed to generate QR code')), 'error');
          } else if (res && typeof res === 'object') {
            applyStateUpdate(res);
            if (isRefresh && res.pairing?.uri) {
              showFeedback(tr('已刷新配对二维码', '已重新整理配對 QR 碼', 'Pairing QR code refreshed'), 'ok');
            }
          }
        } catch (err) {
          showFeedback(String(err?.message || err || tr('生成二维码失败', '產生 QR 碼失敗', 'Failed to generate QR code')), 'error');
        } finally {
          setBusyAction('');
        }
      };

      const renderBtn = (label, onClick, { testId, disabled = false, primary = false, danger = false, style } = {}) => {
        const baseStyle = danger
          ? { color: 'var(--pt-error-text, var(--error))', borderColor: 'color-mix(in srgb, var(--error) 42%, var(--border))', ...(style || {}) }
          : style;
        if (Uy) {
          return h(Uy, {
            key: testId || label,
            type: 'button',
            variant: primary ? 'primary' : 'secondary',
            size: 'sm',
            disabled,
            style: baseStyle,
            'data-testid': testId,
            onClick
          }, label);
        }
        return h('button', {
          key: testId || label,
          type: 'button',
          className: primary ? 'pt-btn pt-btn-primary' : 'pt-btn',
          disabled,
          style: baseStyle,
          'data-testid': testId,
          onClick
        }, label);
      };

      const renderSwitch = (key, label, description, checked, onToggle, { disabled = false } = {}) => h(UP, {
        key,
        label,
        description,
        descriptionId: description ? `agy-setting-description-${key}` : undefined,
        'data-testid': `agy-setting-row-${key}`,
        rightElement: XP
          ? h(XP, {
              checked: Boolean(checked),
              disabled: Boolean(disabled),
              onCheckedChange: val => { void onToggle(Boolean(val)); },
              'aria-label': label,
              'aria-describedby': description ? `agy-setting-description-${key}` : undefined,
              'data-testid': `agy-setting-${key}`
            })
          : h('input', {
              type: 'checkbox',
              checked: Boolean(checked),
              disabled: Boolean(disabled),
              onChange: ev => { void onToggle(Boolean(ev?.target?.checked)); },
              'aria-label': label,
              'data-testid': `agy-setting-${key}`
            })
      });

      const enabled = Boolean(linkState?.enabled);
      const statusCode = String(linkState?.status || (enabled ? 'starting' : 'off'));
      const errorCode = statusCode === 'error' ? String(linkState?.errorCode || '').trim().toUpperCase() : '';
      const relayMode = ['direct', 'auto', 'custom'].includes(linkState?.relayMode) ? linkState.relayMode : 'direct';
      const isDirectActive = Boolean(linkState?.direct ?? (relayMode === 'direct'));
      const relaysList = Array.isArray(linkState?.relays) ? linkState.relays : [];
      const activeRelays = Array.isArray(linkState?.activeRelays) ? linkState.activeRelays : [];
      const lanAddrs = Array.isArray(linkState?.lanAddrs) ? linkState.lanAddrs : [];
      const publicAddrs = Array.isArray(linkState?.publicAddrs) ? linkState.publicAddrs : [];
      const fallbackAddrs = Array.isArray(linkState?.addrs) ? linkState.addrs : [];
      const phones = Array.isArray(linkState?.phones) ? linkState.phones : [];
      const onlineCount = phones.filter(p => p && p.online).length;
      const pairing = linkState?.pairing && typeof linkState.pairing === 'object' ? linkState.pairing : null;
      const pairingPending = Boolean(linkState?.pairingPending);
      const pending = linkState?.pending && typeof linkState.pending === 'object' ? linkState.pending : null;
      const fingerprint = String(linkState?.fingerprint || '').trim();
      const discoverable = linkState?.discoverable !== false;
      const lanDiscoverySupported = linkState?.lanDiscoverySupported !== false;

      // QR SVG computation (memoized by URI)
      const pairingUri = pairing?.uri ? String(pairing.uri) : '';
      const computeQr = () => {
        if (!pairingUri) return null;
        try {
          const qr = encodeQrMatrix(pairingUri, 'M');
          return { ...qr, ...buildQrSvgPath(qr, 4) };
        } catch (err) {
          try {
            const qrL = encodeQrMatrix(pairingUri, 'L');
            return { ...qrL, ...buildQrSvgPath(qrL, 4) };
          } catch (err2) {
            return { error: String(err2?.message || err?.message || 'QR encode failed') };
          }
        }
      };
      const qrData = useMemo ? useMemo(computeQr, [pairingUri]) : computeQr();

      // Status display metadata
      const statusMeta = (() => {
        if (statusCode === 'error') {
          return {
            color: '#ef4444',
            label: tr('启动失败', '啟動失敗', 'Start failed'),
            detail: String(linkState?.error || '')
          };
        }
        if (!enabled || statusCode === 'off') {
          return {
            color: '#94a3b8',
            label: tr('已关闭', '已關閉', 'Off'),
            detail: ''
          };
        }
        if (statusCode === 'installing') {
          return {
            color: '#3b82f6',
            label: tr('正在下载 P2P 网络组件…', '正在下載 P2P 網路元件…', 'Downloading P2P network runtime…'),
            detail: ''
          };
        }
        if (statusCode === 'starting') {
          return {
            color: '#f59e0b',
            label: tr('启动中…', '啟動中…', 'Starting…'),
            detail: ''
          };
        }
        if (statusCode === 'connecting') {
          return {
            color: '#f59e0b',
            label: tr('正在连接中继…', '正在連線中繼…', 'Connecting to relay…'),
            detail: ''
          };
        }
        if (statusCode === 'degraded') {
          return {
            color: '#f59e0b',
            label: tr('已开启 - 中继暂不可达（仅直连）', '已開啟 - 中繼暫時無法連線（僅直連）', 'Online - Relay unreachable (Direct only)'),
            detail: ''
          };
        }
        if (isDirectActive) {
          return {
            color: '#10b981',
            label: tr('已开启 - 仅直连', '已開啟 - 僅直連', 'Online - Direct only'),
            detail: ''
          };
        }
        return {
          color: '#10b981',
          label: tr('已开启 - 经中继', '已開啟 - 經中繼', 'Online - Via relay'),
          detail: ''
        };
      })();

      const currentDirectPort = normalizeDirectPort(
        linkState?.directPort ?? linkState?.config?.mobileLinkDirectPort,
        DEFAULT_DIRECT_PORT
      );
      const isNonDefaultDirectPort = currentDirectPort !== DEFAULT_DIRECT_PORT;
      const hasPortConflict = errorCode === 'PORT_CONFLICT' || Boolean(statusMeta.detail && isPortConflictError(statusMeta.detail));

      const errorGuide = (() => {
        if (statusCode !== 'error') return null;
        if (errorCode === 'SYSTEM_NODE_UNAVAILABLE') {
          return {
            title: tr('未检测到可用的系统 Node.js（需要 Node.js 20+）', '未偵測到可用的系統 Node.js（需要 Node.js 20+）', 'System Node.js 20+ not found'),
            body: tr(
              'macOS 代码签名限制需要借助系统 Node.js 运行 P2P 网络组件。请先安装 Node.js 20 或更新版本（如 Homebrew 执行 brew install node 或访问 nodejs.org），然后点击重试。',
              'macOS 程式碼簽章限制需要借助系統 Node.js 執行 P2P 網路元件。請先安裝 Node.js 20 或更新版本（如 Homebrew 執行 brew install node 或造訪 nodejs.org），然後點擊重試。',
              'macOS code-signing requires a system Node.js 20+ runtime for P2P networking. Install Node.js 20+ (via Homebrew or nodejs.org), then click Retry.'
            ),
            retryable: true
          };
        }
        if (errorCode === 'IROH_PLATFORM_UNSUPPORTED') {
          return {
            title: tr('当前系统架构暂不支持 P2P 网络组件', '目前系統架構暫不支援 P2P 網路元件', 'P2P runtime is not available for this platform'),
            body: tr(
              '当前仅提供 Apple Silicon macOS (arm64)、Windows (x64/arm64) 与 Linux (x64/arm64) 预编译网络组件，暂不支持 Intel Mac (x64) 等架构。',
              '目前僅提供 Apple Silicon macOS (arm64)、Windows (x64/arm64) 與 Linux (x64/arm64) 預編譯網路元件，暫不支援 Intel Mac (x64) 等架構。',
              'Prebuilt P2P binaries are available for Apple Silicon macOS (arm64), Windows (x64/arm64), and Linux (x64/arm64). Intel Mac (x64) is not supported yet.'
            ),
            retryable: false
          };
        }
        if (errorCode === 'IROH_INSTALL_FAILED' || errorCode === 'IROH_NATIVE_UNAVAILABLE') {
          return {
            title: tr('P2P 网络组件下载或加载失败', 'P2P 網路元件下載或載入失敗', 'Failed to download or load P2P runtime'),
            body: tr(
              '自动从 npm 官方源与国内镜像拉取并校验组件未成功。请检查网络连接或代理配置后点击重试。',
              '自動從 npm 官方來源與鏡像下載並校驗元件未成功。請檢查網路連線或代理設定後點擊重試。',
              'Could not download and verify the prebuilt P2P runtime from registry mirrors. Check your network or proxy settings and click Retry.'
            ),
            retryable: true
          };
        }
        return null;
      })();

      const handleRetryStart = () => {
        void runRpcAction(
          'retryStart',
          'mobileLink.setConfig',
          { mobileLinkEnabled: true },
          ''
        );
      };

      const handleResetDirectPort = () => {
        setPortDraft(String(DEFAULT_DIRECT_PORT));
        void runRpcAction(
          'resetDirectPort',
          'mobileLink.setConfig',
          { mobileLinkDirectPort: DEFAULT_DIRECT_PORT },
          tr('已切换至默认端口 47200', '已切換至預設連接埠 47200', 'Switched to default port 47200')
        );
      };

      // Mode summary pill for collapsible network bar
      const modeSummary = (() => {
        if (relayMode === 'direct') {
          return tr(`仅直连 / UDP ${currentDirectPort}`, `僅直連 / UDP ${currentDirectPort}`, `Direct only / UDP ${currentDirectPort}`);
        }
        if (relayMode === 'auto') {
          return tr('自动中继 / relay-hk1', '自動中繼 / relay-hk1', 'Auto relay / relay-hk1');
        }
        return tr(`自定义中继 (${relaysList.length})`, `自訂中繼 (${relaysList.length})`, `Custom relays (${relaysList.length})`);
      })();

      // 1. Optional SSH window notice
      const sshNotice = isSsh()
        ? h('div', {
            className: 'pt-acct-warn-box',
            role: 'status',
            'data-testid': 'agy-mobile-link-ssh-notice'
          }, h('span', null, tr(
            '手机连接由本机统一运行，配对后会自动同步本机与当前已开启的 SSH 项目。',
            '手機連線由本機統一執行，配對後會自動同步本機與目前已開啟的 SSH 專案。',
            'Mobile Link runs locally and automatically syncs both local projects and open SSH windows.'
          )))
        : null;

      // 2. Status Banner + Core Switches
      const statusCard = h('div', {
        className: 'pt-card',
        'data-testid': 'agy-mobile-link-status-card',
        style: { padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 10 }
      },
        h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' } },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 } },
            h('span', {
              'aria-hidden': true,
              style: {
                display: 'inline-block',
                width: 8,
                height: 8,
                borderRadius: '50%',
                flex: 'none',
                background: statusMeta.color
              }
            }),
            h('strong', { style: { fontSize: 13 }, 'data-testid': 'agy-mobile-link-status-text' }, statusMeta.label)
          ),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
            linkState?.deviceName && h('span', {
              className: 'pt-muted',
              style: { fontSize: 11.5 }
            }, linkState.deviceName),
            onlineCount > 0 && h('span', {
              'data-testid': 'agy-mobile-link-online-pill',
              style: {
                fontSize: 11,
                padding: '2px 8px',
                borderRadius: 9999,
                background: 'color-mix(in srgb, var(--success, #10b981) 16%, transparent)',
                color: 'var(--pt-success-text, #10b981)',
                fontWeight: 500
              }
            }, tr(`${onlineCount} 台手机在线`, `${onlineCount} 台手機在線`, `${onlineCount} online`))
          )
        ),
        statusCode === 'installing' && h('div', {
          role: 'status',
          'data-testid': 'agy-mobile-link-installing-hint',
          style: {
            fontSize: 12,
            lineHeight: 1.45,
            padding: '7px 10px',
            borderRadius: 8,
            background: 'color-mix(in srgb, var(--primary) 10%, transparent)',
            border: '1px solid color-mix(in srgb, var(--primary) 26%, transparent)',
            color: 'var(--foreground)'
          }
        }, tr(
          '首次启用将按当前系统架构自动下载并校验 P2P 预编译网络组件，完成后自动上线，无需手动干预。',
          '首次啟用將依目前系統架構自動下載並校驗 P2P 預編譯網路元件，完成後自動上線，無需手動介入。',
          'Downloading and verifying the prebuilt P2P runtime for this platform. Mobile Link will come online automatically once ready.'
        )),
        (statusCode === 'error' && (errorGuide || statusMeta.detail || hasPortConflict)) && h('div', {
          role: 'alert',
          'data-testid': 'agy-mobile-link-error',
          'data-error-code': errorCode || undefined,
          style: {
            fontSize: 12,
            padding: '8px 10px',
            borderRadius: 8,
            background: 'color-mix(in srgb, var(--error, #ef4444) 12%, transparent)',
            border: '1px solid color-mix(in srgb, var(--error, #ef4444) 32%, transparent)',
            color: 'var(--pt-error-text, var(--error, #ef4444))',
            wordBreak: 'break-word',
            display: 'flex',
            flexDirection: 'column',
            gap: 6
          }
        },
          errorGuide
            ? h('div', {
                'data-testid': 'agy-mobile-link-error-guide',
                style: { display: 'flex', flexDirection: 'column', gap: 6 }
              },
                h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' } },
                  h('strong', { style: { fontSize: 12.5 } }, errorGuide.title),
                  errorGuide.retryable && renderBtn(
                    tr('重试', '重試', 'Retry'),
                    handleRetryStart,
                    { testId: 'agy-mobile-link-retry-btn', disabled: Boolean(busyAction), primary: true }
                  )
                ),
                h('div', { style: { fontSize: 11.5, lineHeight: 1.45, color: 'var(--foreground)' } }, errorGuide.body),
                statusMeta.detail && h('details', { style: { fontSize: 11, color: 'var(--muted-foreground)' } },
                  h('summary', { style: { cursor: 'pointer', userSelect: 'none' } }, tr('查看技术详情', '查看技術詳情', 'Technical details')),
                  h('div', { style: { marginTop: 4, fontFamily: 'var(--font-mono, ui-monospace, monospace)', whiteSpace: 'pre-wrap' } }, statusMeta.detail)
                )
              )
            : h('div', { style: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' } },
                h('span', { style: { flex: '1 1 180px' } }, statusMeta.detail || tr('手机连接启动失败', '手機連線啟動失敗', 'Failed to start Mobile Link')),
                !hasPortConflict && renderBtn(
                  tr('重试', '重試', 'Retry'),
                  handleRetryStart,
                  { testId: 'agy-mobile-link-retry-btn', disabled: Boolean(busyAction) }
                )
              ),
          hasPortConflict && h('div', {
            'data-testid': 'agy-mobile-link-port-conflict-hint',
            style: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
              paddingTop: 4,
              borderTop: '1px dashed color-mix(in srgb, var(--error, #ef4444) 32%, transparent)',
              color: 'var(--foreground)'
            }
          },
            h('span', { style: { fontSize: 11.5, lineHeight: 1.45, flex: '1 1 180px' } }, isNonDefaultDirectPort
              ? tr(
                  `UDP 端口 ${currentDirectPort} 可能正被 BaoCode 桌面端或其他进程占用，建议切换为默认端口 47200（切换后请重新扫码配对）。`,
                  `UDP 連接埠 ${currentDirectPort} 可能正被 BaoCode 桌面端或其他行程佔用，建議切換為預設連接埠 47200（切換後請重新掃碼配對）。`,
                  `UDP port ${currentDirectPort} may be in use by BaoCode desktop or another process. Switch to default port 47200 (then re-pair).`
                )
              : tr(
                  `UDP 端口 ${currentDirectPort} 已被其他进程占用，可展开下方「网络与中继设置」改用其他空闲端口（如 ${DEFAULT_DIRECT_PORT + 1}）。`,
                  `UDP 連接埠 ${currentDirectPort} 已被其他行程佔用，可展開下方「網路與中繼設定」改用其他空閒連接埠（如 ${DEFAULT_DIRECT_PORT + 1}）。`,
                  `UDP port ${currentDirectPort} is already in use. Open "Network & Relay" below to choose another free port (e.g. ${DEFAULT_DIRECT_PORT + 1}).`
                )),
            isNonDefaultDirectPort
              ? renderBtn(
                  tr('一键改用 47200', '一鍵改用 47200', 'Switch to 47200'),
                  handleResetDirectPort,
                  { testId: 'agy-mobile-link-conflict-use-default', disabled: Boolean(busyAction), primary: true }
                )
              : (!networkOpen && renderBtn(
                  tr('更改端口', '變更連接埠', 'Change port'),
                  () => setNetworkOpen(true),
                  { testId: 'agy-mobile-link-conflict-open-network', disabled: Boolean(busyAction) }
                ))
          )
        ),
        feedback && h('div', {
          role: 'status',
          'data-testid': 'agy-mobile-link-feedback',
          style: {
            fontSize: 12,
            color: feedbackTone === 'error'
              ? 'var(--pt-error-text, var(--error, #ef4444))'
              : feedbackTone === 'ok'
                ? 'var(--pt-success-text, var(--success, #10b981))'
                : 'var(--muted-foreground)'
          }
        }, feedback)
      );

      const coreSwitches = h(TP, null,
        renderSwitch(
          'mobileLinkEnabled',
          tr('允许手机连接', '允許手機連線', 'Allow mobile connection'),
          tr(
            '开启端到端加密通道，使用 BaoCode 手机端随时查看并操控本机与已开启的 SSH 对话。',
            '開啟端對端加密通道，使用 BaoCode 手機端隨時查看並操控本機與已開啟的 SSH 對話。',
            'Start the end-to-end encrypted link so BaoCode mobile app can view and control local & open SSH chats.'
          ),
          enabled,
          next => runRpcAction(
            'toggleEnabled',
            'mobileLink.setConfig',
            { mobileLinkEnabled: next },
            next ? tr('已开启手机连接', '已開啟手機連線', 'Mobile link enabled') : tr('已关闭手机连接', '已關閉手機連線', 'Mobile link disabled')
          ),
          { disabled: busyAction === 'toggleEnabled' }
        ),
        renderSwitch(
          'mobileLinkDiscoverable',
          tr('局域网发现', '區域網路探索', 'LAN discovery'),
          tr(
            '在当前 Wi-Fi 广播本机（mDNS），让手机在「附近的电脑」中直接发起配对。',
            '在目前 Wi-Fi 廣播本機（mDNS），讓手機在「附近的電腦」中直接發起配對。',
            'Advertise this computer on local Wi-Fi (mDNS) so nearby phones can discover and request pairing.'
          ),
          discoverable,
          next => runRpcAction(
            'toggleDiscoverable',
            'mobileLink.setConfig',
            { mobileLinkDiscoverable: next },
            next ? tr('已开启局域网发现', '已開啟區域網路探索', 'LAN discovery enabled') : tr('已关闭局域网发现', '已關閉區域網路探索', 'LAN discovery disabled')
          ),
          { disabled: !lanDiscoverySupported || busyAction === 'toggleDiscoverable' }
        ),
        !lanDiscoverySupported && h('div', {
          'data-testid': 'agy-mobile-link-lan-unsupported-note',
          className: 'pt-muted',
          style: { fontSize: 11.5, lineHeight: 1.45, padding: '0 14px 10px' }
        }, tr(
          '当前系统（非 macOS）暂不支持局域网 mDNS 自动发现，仍可正常通过扫码或复制链接完成局域网/外网配对。',
          '目前系統（非 macOS）暫不支援區域網路 mDNS 自動探索，仍可正常透過掃碼或複製連結完成區域網路/外網配對。',
          'LAN mDNS discovery is currently supported on macOS only. You can still pair and connect normally via QR code or pairing link.'
        ))
      );

      // 3. Pairing Section (Pending Safety Code -> Active QR -> Idle Show QR)
      const renderPairingSection = () => {
        if (pending) {
          const groups = formatSafetyCodeGroups(pending);
          const needsApproval = Boolean(pending.needsApproval);
          const approved = Boolean(pending.approved);
          const deviceLabel = [pending.name || tr('未知手机', '未知手機', 'Unknown phone'), pending.system].filter(Boolean).join(' / ');

          return h('div', {
            className: 'pt-card',
            'data-testid': 'agy-mobile-link-pending-card',
            style: {
              padding: '14px 16px',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              borderColor: 'color-mix(in srgb, var(--primary) 45%, var(--border))'
            }
          },
            h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' } },
              h('strong', { style: { fontSize: 13.5 } }, needsApproval
                ? tr('附近手机请求配对', '附近手機請求配對', 'Nearby phone requests pairing')
                : tr('核对安全码', '核對安全碼', 'Verify safety code')),
              h('span', { className: 'pt-muted', style: { fontSize: 12 } }, deviceLabel)
            ),
            h('div', { className: 'pt-muted', style: { fontSize: 12, lineHeight: 1.5 } }, needsApproval
              ? tr(
                  '请确认对方设备名称与下方 12 位安全码与手机屏幕完全一致，再点击「允许」。',
                  '請確認對方裝置名稱與下方 12 位安全碼與手機螢幕完全一致，再點擊「允許」。',
                  'Confirm the device name and 12-digit safety code match your phone screen before approving.'
                )
              : tr(
                  '请核对手机屏幕上的 12 位安全码与下方完全一致，并在手机上点击确认。',
                  '請核對手機螢幕上的 12 位安全碼與下方完全一致，並在手機上點擊確認。',
                  'Check that the 12-digit safety code matches your phone screen, then confirm on your phone.'
                )
            ),
            h('div', {
              'data-testid': 'agy-mobile-link-safety-code',
              style: {
                padding: '14px 12px',
                borderRadius: 10,
                background: 'color-mix(in srgb, var(--secondary) 65%, var(--background))',
                border: '1px solid var(--border)',
                textAlign: 'center',
                fontFamily: 'var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace)',
                fontSize: 22,
                fontWeight: 700,
                letterSpacing: '0.12em',
                fontVariantNumeric: 'tabular-nums',
                userSelect: 'all',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 14,
                flexWrap: 'wrap'
              }
            }, ...(groups.length > 0
              ? groups.map((g, idx) => h('span', { key: `${idx}-${g}` }, g))
              : [h('span', { key: 'raw' }, String(pending.safetyCode || '---'))])
            ),
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' } },
              needsApproval
                ? (approved
                    ? [
                        h('span', { key: 'wait', className: 'pt-muted', style: { fontSize: 12, marginRight: 'auto' } },
                          tr('已允许，等待手机端完成确认…', '已允許，等待手機端完成確認…', 'Approved, waiting for phone confirmation…')),
                        renderBtn(
                          tr('取消', '取消', 'Cancel'),
                          () => void runRpcAction('rejectPending', 'mobileLink.rejectPending', { id: pending.id }, tr('已取消配对', '已取消配對', 'Pairing cancelled')),
                          { testId: 'agy-mobile-link-reject-btn', disabled: Boolean(busyAction) }
                        )
                      ]
                    : [
                        renderBtn(
                          tr('拒绝', '拒絕', 'Reject'),
                          () => void runRpcAction('rejectPending', 'mobileLink.rejectPending', { id: pending.id }, tr('已拒绝配对请求', '已拒絕配對請求', 'Pairing request rejected')),
                          { testId: 'agy-mobile-link-reject-btn', disabled: Boolean(busyAction), danger: true }
                        ),
                        renderBtn(
                          tr('允许', '允許', 'Approve'),
                          () => void runRpcAction('approvePending', 'mobileLink.approvePending', { id: pending.id }, tr('已允许连接', '已允許連線', 'Connection approved')),
                          { testId: 'agy-mobile-link-approve-btn', disabled: Boolean(busyAction), primary: true }
                        )
                      ])
                : renderBtn(
                    tr('安全码不一致（取消）', '安全碼不一致（取消）', 'Codes do not match (Cancel)'),
                    () => void runRpcAction('rejectPending', 'mobileLink.rejectPending', { id: pending.id }, tr('已取消此次配对', '已取消此次配對', 'Pairing cancelled')),
                    { testId: 'agy-mobile-link-mismatch-btn', disabled: Boolean(busyAction), danger: true }
                  )
            )
          );
        }

        if (pairing && pairingUri) {
          const expiryText = formatRemaining(pairing.expiresAt, pairing.remainingSeconds, nowMs, tr);
          const qrBox = qrData && !qrData.error
            ? h('button', {
                type: 'button',
                'data-testid': 'agy-mobile-link-qr-copy-trigger',
                'aria-label': tr('点击复制配对链接', '點擊複製配對連結', 'Click to copy pairing link'),
                title: tr('点击复制配对链接', '點擊複製配對連結', 'Click to copy pairing link'),
                onClick: () => void handleCopy('uri', pairingUri, tr('已复制配对链接', '已複製配對連結', 'Pairing link copied')),
                style: {
                  padding: 10,
                  borderRadius: 12,
                  border: '1px solid var(--border)',
                  background: '#ffffff',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flex: 'none'
                }
              },
                h('svg', {
                  xmlns: 'http://www.w3.org/2000/svg',
                  viewBox: `0 0 ${qrData.viewBoxSize} ${qrData.viewBoxSize}`,
                  width: 196,
                  height: 196,
                  shapeRendering: 'crispEdges',
                  role: 'img',
                  'aria-label': tr('手机配对二维码', '手機配對 QR 碼', 'Mobile pairing QR code'),
                  'data-testid': 'agy-mobile-link-qr-svg',
                  'data-qr-version': String(qrData.version),
                  'data-qr-size': String(qrData.size),
                  style: { display: 'block', width: 196, height: 196 }
                },
                  h('rect', { width: qrData.viewBoxSize, height: qrData.viewBoxSize, fill: '#ffffff' }),
                  h('path', { d: qrData.pathD, fill: '#000000' })
                )
              )
            : h('div', {
                className: 'pt-acct-warn-box',
                'data-testid': 'agy-mobile-link-qr-error',
                style: { fontSize: 12 }
              }, tr('二维码生成异常，请点击下方「复制链接」手动粘贴配对。', 'QR 碼產生異常，請點擊下方「複製連結」手動貼上配對。', 'Could not render QR code. Use "Copy link" below instead.'));

          return h('div', {
            className: 'pt-card',
            'data-testid': 'agy-mobile-link-qr-card',
            style: { padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12 }
          },
            h('div', { style: { display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' } },
              qrBox,
              h('div', { style: { flex: '1 1 200px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 } },
                h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4 } },
                  h('strong', { style: { fontSize: 13.5 } }, tr('使用 BaoCode 手机端扫码配对', '使用 BaoCode 手機端掃碼配對', 'Scan with BaoCode mobile app')),
                  h('div', { className: 'pt-muted', style: { fontSize: 12, lineHeight: 1.5 } }, tr(
                    '打开 BaoCode 手机端 → 设置 → 配对新电脑，扫描左侧二维码，或点击「复制链接」粘贴配对。',
                    '打開 BaoCode 手機端 → 設定 → 配對新電腦，掃描左側 QR 碼，或點擊「複製連結」貼上配對。',
                    'Open BaoCode mobile app -> Settings -> Pair new computer, scan the QR code, or paste the copied link.'
                  ))
                ),
                expiryText && h('div', {
                  className: 'pt-muted tabular-nums',
                  'data-testid': 'agy-mobile-link-qr-expiry',
                  style: { fontSize: 12 }
                }, expiryText),
                h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
                  renderBtn(
                    copiedKey === 'uri' ? tr('已复制链接', '已複製連結', 'Link copied') : tr('复制链接', '複製連結', 'Copy link'),
                    () => void handleCopy('uri', pairingUri, tr('已复制配对链接', '已複製配對連結', 'Pairing link copied')),
                    { testId: 'agy-mobile-link-copy-uri', primary: true }
                  ),
                  renderBtn(
                    tr('换一个', '換一個', 'Refresh'),
                    () => void handleBeginPairing(true),
                    { testId: 'agy-mobile-link-refresh-qr', disabled: Boolean(busyAction) }
                  ),
                  renderBtn(
                    tr('取消', '取消', 'Cancel'),
                    () => void runRpcAction('endPairing', 'mobileLink.endPairing', {}, tr('已取消配对', '已取消配對', 'Pairing cancelled')),
                    { testId: 'agy-mobile-link-cancel-qr', disabled: Boolean(busyAction) }
                  )
                )
              )
            )
          );
        }

        if (pairingPending && (statusCode === 'installing' || statusCode === 'starting' || statusCode === 'connecting')) {
          return h('div', {
            className: 'pt-card',
            'data-testid': 'agy-mobile-link-pair-pending',
            style: { padding: '12px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }
          },
            h('div', { style: { minWidth: 0, flex: '1 1 200px', display: 'flex', flexDirection: 'column', gap: 3 } },
              h('strong', { style: { fontSize: 13 } }, tr('正在准备配对二维码…', '正在準備配對 QR 碼…', 'Preparing pairing QR code…')),
              h('span', { className: 'pt-muted', style: { fontSize: 12, lineHeight: 1.45 } }, statusCode === 'installing'
                ? tr('P2P 网络组件下载并启动完成后，此处将自动显示配对二维码。', 'P2P 網路元件下載並啟動完成後，此處將自動顯示配對 QR 碼。', 'The QR code will appear here automatically once the P2P runtime finishes downloading and starts.')
                : tr('网络服务启动就绪后，此处将自动显示配对二维码。', '網路服務啟動就緒後，此處將自動顯示配對 QR 碼。', 'The QR code will appear here automatically once the link service is ready.'))
            ),
            renderBtn(
              tr('取消', '取消', 'Cancel'),
              () => void runRpcAction('endPairing', 'mobileLink.endPairing', {}, tr('已取消配对', '已取消配對', 'Pairing cancelled')),
              { testId: 'agy-mobile-link-cancel-qr', disabled: Boolean(busyAction) }
            )
          );
        }

        // Idle pairing state
        return h('div', {
          className: 'pt-card',
          'data-testid': 'agy-mobile-link-pair-idle',
          style: { padding: '12px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }
        },
          h('div', { style: { minWidth: 0, flex: '1 1 200px', display: 'flex', flexDirection: 'column', gap: 3 } },
            h('strong', { style: { fontSize: 13 } }, tr('配对新手机', '配對新手機', 'Pair a phone')),
            h('span', { className: 'pt-muted', style: { fontSize: 12, lineHeight: 1.45 } }, enabled
              ? tr('生成一次性配对二维码或配对链接，有效期 10 分钟。', '產生一次性配對 QR 碼或配對連結，有效期限 10 分鐘。', 'Generate a one-time pairing QR code or link, valid for 10 minutes.')
              : tr('点击「显示二维码」将自动开启手机连接并生成一次性配对码。', '點擊「顯示 QR 碼」將自動開啟手機連線並產生一次性配對碼。', 'Clicking "Show QR code" enables Mobile Link and generates a one-time pairing code.'))
          ),
          renderBtn(
            busyAction === 'beginPairing' ? tr('生成中…', '產生中…', 'Generating…') : tr('显示二维码', '顯示 QR 碼', 'Show QR code'),
            () => void handleBeginPairing(false),
            { testId: 'agy-mobile-link-show-qr', disabled: Boolean(busyAction), primary: true }
          )
        );
      };

      // 4. Collapsible Network & Relay Config
      const saveCustomRelays = nextList => {
        return runRpcAction(
          'saveRelays',
          'mobileLink.setConfig',
          { mobileLinkRelayMode: 'custom', mobileLinkRelays: nextList },
          tr('已更新中继列表', '已更新中繼清單', 'Updated relay list')
        );
      };

      const handleAddRelay = () => {
        const parsed = normalizeRelayUrl(relayInput);
        if (!parsed.ok) {
          const msg = parsed.error === 'path'
            ? tr('中继地址不能包含路径（如 /v1），请只填写域名或 IP[:端口]', '中繼位址不能包含路徑（如 /v1），請只填寫網域或 IP[:連接埠]', 'Relay URL must not include a path (e.g. /v1); use host[:port] only.')
            : parsed.error === 'params'
              ? tr('中继地址不能包含查询参数或锚点（? / #）', '中繼位址不能包含查詢參數或錨點（? / #）', 'Relay URL must not include query parameters or fragments.')
              : parsed.error === 'auth'
                ? tr('中继地址不支持内嵌用户名或密码', '中繼位址不支援內嵌使用者名稱或密碼', 'Relay URL must not include embedded credentials.')
                : parsed.error === 'protocol'
                  ? tr('中继地址仅支持 https:// 或 http:// 协议', '中繼位址僅支援 https:// 或 http:// 協定', 'Relay URL must use https:// or http://.')
                  : tr('请输入有效的中继地址（如 relay.example.com 或 https://relay.example.com）', '請輸入有效的中繼位址（如 relay.example.com 或 https://relay.example.com）', 'Please enter a valid relay URL (e.g. relay.example.com or https://relay.example.com).');
          showFeedback(msg, 'error');
          return;
        }
        if (relaysList.includes(parsed.url)) {
          showFeedback(tr('该中继地址已存在', '該中繼位址已存在', 'Relay URL already exists.'), 'muted');
          return;
        }
        const nextList = [...relaysList, parsed.url];
        setRelayInput('');
        void saveCustomRelays(nextList);
      };

      const handleMoveRelay = (index, delta) => {
        const target = index + delta;
        if (target < 0 || target >= relaysList.length) return;
        const nextList = [...relaysList];
        const tmp = nextList[index];
        nextList[index] = nextList[target];
        nextList[target] = tmp;
        void saveCustomRelays(nextList);
      };

      const handleRemoveRelay = index => {
        const nextList = relaysList.filter((_, i) => i !== index);
        void saveCustomRelays(nextList);
      };

      const handleSaveDirectSettings = () => {
        const parsedPort = Number(String(portDraft || '').trim());
        if (!Number.isInteger(parsedPort) || parsedPort < 1024 || parsedPort > 65535) {
          showFeedback(tr('UDP 端口需为 1024 到 65535 的整数', 'UDP 連接埠須為 1024 至 65535 的整數', 'UDP port must be an integer between 1024 and 65535.'), 'error');
          return;
        }
        const pubAddr = String(publicAddrDraft || '').trim();
        void runRpcAction(
          'saveDirect',
          'mobileLink.setConfig',
          { mobileLinkDirectPort: parsedPort, mobileLinkPublicAddress: pubAddr },
          tr('已保存直连网络配置', '已儲存直連網路設定', 'Saved direct network settings')
        );
      };

      const handleSaveDeviceName = () => {
        const cleaned = String(deviceNameDraft || '').trim();
        void runRpcAction(
          'saveDeviceName',
          'mobileLink.setConfig',
          { mobileLinkDeviceName: cleaned },
          tr('已更新本机显示名称', '已更新本機顯示名稱', 'Updated computer display name')
        );
      };

      const networkCard = h('div', {
        className: 'pt-card',
        'data-testid': 'agy-mobile-link-network-card',
        style: { overflow: 'hidden' }
      },
        h('button', {
          type: 'button',
          'aria-expanded': networkOpen ? 'true' : 'false',
          'data-testid': 'agy-mobile-link-network-toggle',
          onClick: () => setNetworkOpen(v => !v),
          style: {
            width: '100%',
            padding: '11px 14px',
            border: 0,
            background: 'transparent',
            color: 'var(--foreground)',
            font: 'inherit',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            cursor: 'pointer',
            textAlign: 'left'
          }
        },
          h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 } },
            h('span', { 'aria-hidden': true, style: { fontSize: 11, color: 'var(--muted-foreground)' } }, networkOpen ? '▾' : '▸'),
            tr('网络与中继设置', '網路與中繼設定', 'Network & Relay')
          ),
          h('span', {
            className: 'pt-muted tabular-nums',
            'data-testid': 'agy-mobile-link-network-summary',
            style: { fontSize: 11.5 }
          }, modeSummary)
        ),
        networkOpen && h('div', {
          'data-testid': 'agy-mobile-link-network-panel',
          style: {
            padding: '0 14px 14px',
            borderTop: '1px solid var(--border)',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            paddingTop: 12
          }
        },
          // Mode selector
          h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' } },
            h('div', { style: { display: 'flex', flexDirection: 'column', gap: 2 } },
              h('span', { style: { fontSize: 12.5, fontWeight: 500 } }, tr('连接模式', '連線模式', 'Connection mode')),
              h('span', { className: 'pt-muted', style: { fontSize: 11.5 } }, tr(
                '默认仅直连，零第三方中继依赖；跨外网无法打洞时可切至中继模式。',
                '預設僅直連，不依賴第三方中繼；跨外網無法打洞時可切換至中繼模式。',
                'Direct-only by default with no relay dependency; switch to relay when behind strict NAT.'
              ))
            ),
            Select
              ? h(Select, {
                  value: relayMode,
                  onChange: nextMode => {
                    void runRpcAction(
                      'setRelayMode',
                      'mobileLink.setConfig',
                      { mobileLinkRelayMode: nextMode },
                      tr('已切换连接模式', '已切換連線模式', 'Connection mode updated')
                    );
                  },
                  label: tr('连接模式', '連線模式', 'Connection mode'),
                  testId: 'agy-mobile-link-relay-mode',
                  items: [
                    ['direct', tr('仅直连（推荐）', '僅直連（推薦）', 'Direct only (Recommended)')],
                    ['auto', tr('自动中继（relay-hk1）', '自動中繼（relay-hk1）', 'Auto relay (relay-hk1)')],
                    ['custom', tr('自定义中继', '自訂中繼', 'Custom relays')]
                  ]
                })
              : h('select', {
                  value: relayMode,
                  'data-testid': 'agy-mobile-link-relay-mode',
                  'aria-label': tr('连接模式', '連線模式', 'Connection mode'),
                  onChange: ev => {
                    void runRpcAction(
                      'setRelayMode',
                      'mobileLink.setConfig',
                      { mobileLinkRelayMode: String(ev?.target?.value || 'direct') },
                      tr('已切换连接模式', '已切換連線模式', 'Connection mode updated')
                    );
                  }
                },
                  h('option', { value: 'direct' }, tr('仅直连（推荐）', '僅直連（推薦）', 'Direct only (Recommended)')),
                  h('option', { value: 'auto' }, tr('自动中继（relay-hk1）', '自動中繼（relay-hk1）', 'Auto relay (relay-hk1)')),
                  h('option', { value: 'custom' }, tr('自定义中继', '自訂中繼', 'Custom relays'))
                )
          ),

          // Mode-specific config: Direct only
          relayMode === 'direct' && h('div', {
            'data-testid': 'agy-mobile-link-direct-config',
            style: { display: 'flex', flexDirection: 'column', gap: 10, padding: '10px 12px', borderRadius: 10, background: 'color-mix(in srgb, var(--secondary) 42%, transparent)' }
          },
            h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' } },
              h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 } },
                h('span', { className: 'pt-muted' }, tr('固定 UDP 端口', '固定 UDP 連接埠', 'Fixed UDP port')),
                h('div', { style: { display: 'flex', alignItems: 'center', gap: 6 } },
                  h('input', {
                    type: 'number',
                    min: 1024,
                    max: 65535,
                    className: 'pt-acct-input',
                    'data-testid': 'agy-mobile-link-direct-port',
                    'aria-label': tr('固定 UDP 端口', '固定 UDP 連接埠', 'Fixed UDP port'),
                    value: portDraft,
                    placeholder: String(DEFAULT_DIRECT_PORT),
                    style: { width: 96, height: 32, padding: '0 10px', fontSize: 12.5 },
                    onChange: ev => setPortDraft(String(ev?.target?.value ?? ''))
                  }),
                  isNonDefaultDirectPort && renderBtn(
                    tr('恢复默认 47200', '恢復預設 47200', 'Use 47200'),
                    handleResetDirectPort,
                    { testId: 'agy-mobile-link-reset-port', disabled: Boolean(busyAction) }
                  )
                )
              ),
              h('label', { style: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, flex: '1 1 160px', minWidth: 0 } },
                h('span', { className: 'pt-muted' }, tr('公网地址 / DDNS（可选）', '公網位址 / DDNS（選填）', 'Public host / DDNS (optional)')),
                h('input', {
                  type: 'text',
                  className: 'pt-acct-input',
                  'data-testid': 'agy-mobile-link-public-addr',
                  'aria-label': tr('公网地址或 DDNS', '公網位址或 DDNS', 'Public address or DDNS'),
                  value: publicAddrDraft,
                  placeholder: tr('如 home.example.com:47200', '如 home.example.com:47200', 'e.g. home.example.com:47200'),
                  style: { height: 32, padding: '0 10px', fontSize: 12.5 },
                  onChange: ev => setPublicAddrDraft(String(ev?.target?.value ?? ''))
                })
              ),
              renderBtn(
                tr('应用', '套用', 'Apply'),
                handleSaveDirectSettings,
                { testId: 'agy-mobile-link-save-direct', disabled: Boolean(busyAction) }
              )
            ),
            // Detected addresses list
            (() => {
              const addrPillStyle = {
                fontSize: 11.5,
                padding: '2px 8px',
                borderRadius: 6,
                border: '1px solid var(--border)',
                background: 'var(--card)',
                fontFamily: 'var(--font-mono, ui-monospace, monospace)'
              };
              const renderAddrPill = (key, label) => h('span', { key, style: addrPillStyle }, label);
              const addrPills = [
                ...lanAddrs.map(addr => renderAddrPill(`lan:${addr}`, `${tr('局域网', '區網', 'LAN')} ${addr}`)),
                ...publicAddrs.map(addr => renderAddrPill(`pub:${addr}`, `${tr('公网', '公網', 'Public')} ${addr}`)),
                ...(lanAddrs.length === 0 && publicAddrs.length === 0
                  ? fallbackAddrs.map(addr => renderAddrPill(`addr:${addr}`, addr))
                  : [])
              ];
              return h('div', {
                'data-testid': 'agy-mobile-link-detected-addrs',
                style: { display: 'flex', flexDirection: 'column', gap: 5 }
              },
                h('span', { className: 'pt-muted', style: { fontSize: 11.5 } }, tr('当前检测到的直连地址', '目前偵測到的直連位址', 'Detected direct addresses')),
                addrPills.length > 0
                  ? h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 6 } }, ...addrPills)
                  : h('span', { className: 'pt-muted', style: { fontSize: 11.5 } }, tr(
                      '开启手机连接后将自动探测本机局域网与公网地址。',
                      '開啟手機連線後將自動偵測本機區域網路與公網位址。',
                      'Enable Mobile Link to detect local LAN and public addresses.'
                    ))
              );
            })()
          ),

          // Mode-specific config: Auto relay
          relayMode === 'auto' && h('div', {
            'data-testid': 'agy-mobile-link-auto-relay-info',
            style: { padding: '10px 12px', borderRadius: 10, background: 'color-mix(in srgb, var(--secondary) 42%, transparent)', fontSize: 12, display: 'flex', flexDirection: 'column', gap: 4 }
          },
            h('div', { style: { fontFamily: 'var(--font-mono, ui-monospace, monospace)', fontSize: 12 } }, activeRelays[0] || OFFICIAL_RELAY),
            h('span', { className: 'pt-muted', style: { fontSize: 11.5, lineHeight: 1.45 } }, tr(
              '优先尝试端到端 P2P 直连，穿透失败时经官方中继加密转发（中继无法解密任何会话内容）。',
              '優先嘗試端對端 P2P 直連，穿透失敗時經官方中繼加密轉發（中繼無法解密任何會話內容）。',
              'Prefers direct P2P hole-punching; falls back to end-to-end encrypted relay (relay cannot read traffic).'
            ))
          ),

          // Mode-specific config: Custom relays (add / delete / reorder)
          relayMode === 'custom' && h('div', {
            'data-testid': 'agy-mobile-link-custom-relays',
            style: { padding: '10px 12px', borderRadius: 10, background: 'color-mix(in srgb, var(--secondary) 42%, transparent)', display: 'flex', flexDirection: 'column', gap: 8 }
          },
            relaysList.length > 0
              ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
                  ...relaysList.map((url, idx) => h('div', {
                    key: `${idx}:${url}`,
                    'data-testid': `agy-mobile-link-relay-item-${idx}`,
                    style: {
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 6,
                      padding: '6px 8px',
                      borderRadius: 8,
                      border: '1px solid var(--border)',
                      background: 'var(--card)'
                    }
                  },
                    h('span', {
                      style: {
                        fontSize: 12,
                        fontFamily: 'var(--font-mono, ui-monospace, monospace)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        flex: 1,
                        minWidth: 0
                      },
                      title: url
                    }, url),
                    h('div', { style: { display: 'inline-flex', alignItems: 'center', gap: 4, flex: 'none' } },
                      renderBtn('↑', () => handleMoveRelay(idx, -1), {
                        testId: `agy-mobile-link-relay-up-${idx}`,
                        disabled: idx === 0 || Boolean(busyAction)
                      }),
                      renderBtn('↓', () => handleMoveRelay(idx, 1), {
                        testId: `agy-mobile-link-relay-down-${idx}`,
                        disabled: idx === relaysList.length - 1 || Boolean(busyAction)
                      }),
                      renderBtn(tr('删除', '刪除', 'Delete'), () => handleRemoveRelay(idx), {
                        testId: `agy-mobile-link-relay-del-${idx}`,
                        disabled: Boolean(busyAction),
                        danger: true
                      })
                    )
                  ))
                )
              : h('span', { className: 'pt-muted', style: { fontSize: 12 } }, tr(
                  '暂无自定义中继，请在下方添加域名或 https:// 中继地址。',
                  '暫無自訂中繼，請在下方新增網域或 https:// 中繼位址。',
                  'No custom relays configured yet. Add a host or https:// relay URL below.'
                )),
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
              h('input', {
                type: 'text',
                className: 'pt-acct-input',
                'data-testid': 'agy-mobile-link-relay-input',
                'aria-label': tr('自定义中继地址', '自訂中繼位址', 'Custom relay URL'),
                value: relayInput,
                placeholder: 'relay.example.com / https://relay.example.com',
                style: { flex: 1, minWidth: 0, height: 32, padding: '0 10px', fontSize: 12.5 },
                onChange: ev => setRelayInput(String(ev?.target?.value ?? '')),
                onKeyDown: ev => {
                  if (ev?.key === 'Enter') {
                    ev.preventDefault?.();
                    handleAddRelay();
                  }
                }
              }),
              renderBtn(
                tr('添加', '新增', 'Add'),
                handleAddRelay,
                { testId: 'agy-mobile-link-relay-add', disabled: Boolean(busyAction), primary: true }
              )
            )
          ),

          // Optional computer display name
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, paddingTop: 4, borderTop: '1px dashed var(--border)' } },
            h('span', { className: 'pt-muted', style: { fontSize: 12, whiteSpace: 'nowrap' } }, tr('本机名称', '本機名稱', 'Device name')),
            h('input', {
              type: 'text',
              className: 'pt-acct-input',
              'data-testid': 'agy-mobile-link-device-name',
              'aria-label': tr('本机名称', '本機名稱', 'Device name'),
              value: deviceNameDraft,
              placeholder: linkState?.deviceName || tr('留空则使用系统主机名', '留空則使用系統主機名', 'Leave empty for OS hostname'),
              style: { flex: 1, minWidth: 0, height: 30, padding: '0 10px', fontSize: 12 },
              onChange: ev => setDeviceNameDraft(String(ev?.target?.value ?? ''))
            }),
            renderBtn(
              tr('保存', '儲存', 'Save'),
              handleSaveDeviceName,
              { testId: 'agy-mobile-link-save-name', disabled: Boolean(busyAction) }
            )
          )
        )
      );

      // 5. Paired Phones List + Local Public Key Fingerprint
      const pathLabelOf = phone => {
        if (!phone?.online) return formatLastSeen(phone?.lastSeen, tr, lang);
        const pathText = phone.path === 'lan'
          ? tr('局域网直连', '區域網路直連', 'LAN Direct')
          : phone.path === 'direct'
            ? tr('直连', '直連', 'Direct')
            : phone.path === 'relay'
              ? tr('经中继', '經中繼', 'Via Relay')
              : tr('在线', '在線', 'Online');
        const rtt = Number(phone.rttMs);
        return Number.isFinite(rtt) && rtt >= 0 ? `${pathText} (${Math.round(rtt)} ms)` : pathText;
      };

      const phonesCard = h('div', {
        className: 'pt-card',
        'data-testid': 'agy-mobile-link-phones-card',
        style: { padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10 }
      },
        h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
          h('strong', { style: { fontSize: 13 } }, tr('已配对手机', '已配對手機', 'Paired phones')),
          h('span', { className: 'pt-muted tabular-nums', style: { fontSize: 12 } }, String(phones.length))
        ),
        phones.length === 0
          ? h('div', {
              className: 'pt-muted',
              'data-testid': 'agy-mobile-link-phones-empty',
              style: { fontSize: 12, padding: '6px 0' }
            }, tr('尚未配对任何手机。', '尚未配對任何手機。', 'No phones paired yet.'))
          : h('div', {
              'data-testid': 'agy-mobile-link-phones-list',
              style: { display: 'flex', flexDirection: 'column', gap: 8 }
            },
              ...phones.map(phone => h('div', {
                key: phone.id,
                'data-testid': `agy-mobile-link-phone-${phone.id}`,
                style: {
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '8px 10px',
                  borderRadius: 9,
                  border: '1px solid var(--border)',
                  background: 'color-mix(in srgb, var(--secondary) 32%, transparent)'
                }
              },
                h('div', { style: { display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, flex: 1 } },
                  h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flexWrap: 'wrap' } },
                    h('span', {
                      'aria-hidden': true,
                      style: {
                        width: 7,
                        height: 7,
                        borderRadius: '50%',
                        flex: 'none',
                        background: phone.online
                          ? (phone.away ? '#f59e0b' : '#10b981')
                          : '#94a3b8'
                      }
                    }),
                    h('span', {
                      style: { fontSize: 13, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
                    }, phone.name || phone.id.slice(0, 12)),
                    phone.system && h('span', {
                      className: 'pt-muted',
                      style: { fontSize: 11, whiteSpace: 'nowrap' }
                    }, phone.system),
                    phone.online && h('span', {
                      'data-testid': `agy-mobile-link-phone-presence-${phone.id}`,
                      'data-presence': phone.away ? 'away' : 'online',
                      style: {
                        fontSize: 10.5,
                        lineHeight: '16px',
                        padding: '0 6px',
                        borderRadius: 9999,
                        fontWeight: 500,
                        whiteSpace: 'nowrap',
                        background: phone.away
                          ? 'color-mix(in srgb, var(--warning, #f59e0b) 16%, transparent)'
                          : 'color-mix(in srgb, var(--success, #10b981) 16%, transparent)',
                        color: phone.away
                          ? 'var(--warning, #d97706)'
                          : 'var(--pt-success-text, #10b981)'
                      }
                    }, phone.away
                      ? tr('后台中', '背景中', 'Background')
                      : tr('在线', '線上', 'Online')),
                    Boolean(phone.pushEnabled) && h('span', {
                      'data-testid': `agy-mobile-link-phone-push-${phone.id}`,
                      style: {
                        fontSize: 10.5,
                        lineHeight: '16px',
                        padding: '0 6px',
                        borderRadius: 9999,
                        fontWeight: 500,
                        whiteSpace: 'nowrap',
                        background: 'color-mix(in srgb, var(--primary) 12%, transparent)',
                        color: 'var(--primary)'
                      }
                    }, tr('已开启推送', '已開啟推播', 'Push on'))
                  ),
                  h('span', {
                    className: 'pt-muted tabular-nums',
                    'data-testid': `agy-mobile-link-phone-status-${phone.id}`,
                    style: { fontSize: 11.5, paddingLeft: 13 }
                  }, pathLabelOf(phone))
                ),
                renderBtn(
                  tr('移除', '移除', 'Remove'),
                  () => void runRpcAction(
                    `unpair:${phone.id}`,
                    'mobileLink.unpairPhone',
                    { id: phone.id },
                    tr('已移除该手机', '已移除該手機', 'Phone removed')
                  ),
                  { testId: `agy-mobile-link-unpair-${phone.id}`, disabled: Boolean(busyAction), danger: true }
                )
              ))
            )
      );

      // 6. Local Public Key Fingerprint Footer
      const fingerprintBox = h('div', {
        className: 'pt-card',
        'data-testid': 'agy-mobile-link-fingerprint-box',
        style: { padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }
      },
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, flex: 1 } },
          h('span', { className: 'pt-muted', style: { fontSize: 11.5 } }, tr('本机公钥指纹', '本機公鑰指紋', 'Local public key fingerprint')),
          h('code', {
            'data-testid': 'agy-mobile-link-fingerprint-value',
            style: {
              fontFamily: 'var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)',
              fontSize: 12,
              wordBreak: 'break-all',
              userSelect: 'all'
            }
          }, fingerprint || '-')
        ),
        renderBtn(
          copiedKey === 'fp' ? tr('已复制', '已複製', 'Copied') : tr('复制', '複製', 'Copy'),
          () => void handleCopy('fp', fingerprint, tr('已复制本机公钥指纹', '已複製本機公鑰指紋', 'Public key fingerprint copied')),
          { testId: 'agy-mobile-link-copy-fp', disabled: !fingerprint }
        )
      );

      const body = h(
        'div',
        { className: 'pt-stack', 'data-testid': 'agy-mobile-link-settings', style: { gap: 12 } },
        sshNotice,
        statusCard,
        coreSwitches,
        renderPairingSection(),
        networkCard,
        phonesCard,
        fingerprintBox
      );

      if (api.standalone) return body;
      const title = tr('手机连接', '手機連線', 'Mobile Link');
      return typeof settingsSection === 'function' ? settingsSection(title, body) : body;
    }

    // Stable React component wrapper so hooks isolate cleanly across tab switches
    function MobileLinkSettingsComponent(props) {
      return renderPanelContent(props.api);
    }

    function renderSettingsSection(api) {
      if (disposed || !api || !api.h) return null;
      if (typeof api.R?.useState === 'function' && typeof api.R?.useEffect === 'function') {
        return api.h(MobileLinkSettingsComponent, { api });
      }
      return renderPanelContent(api);
    }

    function renderTabPanel(api) {
      return renderSettingsSection(api ? { ...api, standalone: true } : api);
    }

    function syncOptions() {
      if (disposed) return;
    }

    function dispose() {
      disposed = true;
      for (const cleanup of [...activeCleanups]) {
        try { cleanup(); } catch {}
      }
      activeCleanups.clear();
      cachedState = null;
    }

    return {
      renderTabPanel,
      renderSettingsSection,
      syncOptions,
      dispose,
      fetchState,
      normalizeRelayUrl,
      encodeQrMatrix,
      buildQrSvgPath,
      renderQrSvgString
    };
  }

  createMobileLink.normalizeRelayUrl = normalizeRelayUrl;
  createMobileLink.encodeQrMatrix = encodeQrMatrix;
  createMobileLink.buildQrSvgPath = buildQrSvgPath;
  createMobileLink.renderQrSvgString = renderQrSvgString;
  globalThis.__agyCreateMobileLink = createMobileLink;
})();
