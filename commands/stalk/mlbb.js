/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

import net from "node:net";
import zlib from "node:zlib";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

// ESM shims untuk variabel khas CommonJS
const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const RANK_GROUPS = [
  { name: "Warrior", start: 1, end: 10, divisions: 3 },
  { name: "Elite", start: 11, end: 25, divisions: 3 },
  { name: "Master", start: 26, end: 45, divisions: 4 },
  { name: "Grandmaster", start: 46, end: 75, divisions: 5 },
  { name: "Epic", start: 76, end: 105, divisions: 5 },
  { name: "Legend", start: 106, end: 135, divisions: 5 },
  { name: "Mythic", start: 136, end: 160, divisions: 0 },
  { name: "Mythical Honor", start: 161, end: 185, divisions: 0 },
  { name: "Mythical Glory", start: 186, end: 235, divisions: 0 },
  { name: "Glorious Mythic", start: 236, end: 9999, divisions: 0 },
];

const DIVISIONS = {
  3: ["III", "II", "I"],
  4: ["IV", "III", "II", "I"],
  5: ["V", "IV", "III", "II", "I"],
};

const rankOf = (value) => {
  const level = Number(value);
  if (!Number.isFinite(level) || level <= 0) return null;
  const group = RANK_GROUPS.find(
    (item) => level >= item.start && level <= item.end,
  );
  if (!group)
    return { level, name: "Unranked", division: null, fullName: "Unranked" };
  if (!group.divisions)
    return { level, name: group.name, division: null, fullName: group.name };
  const span = (group.end - group.start + 1) / group.divisions;
  const index = Math.min(
    group.divisions - 1,
    Math.floor((level - group.start) / span),
  );
  const division = DIVISIONS[group.divisions][index];
  return {
    level,
    name: group.name,
    division,
    fullName: `${group.name} ${division}`,
  };
};

const mythicRankOfStars = (value) => {
  const stars = Number(value);
  if (!Number.isFinite(stars) || stars <= 0) return null;
  let name = "Mythic";
  if (stars >= 100) name = "Mythical Immortal";
  else if (stars >= 50) name = "Mythical Glory";
  else if (stars >= 25) name = "Mythical Honor";
  return { stars, name, fullName: `${name} ★${stars}` };
};

const COLLECTION_TIERS = [
  ["Amateur Collector", "Kolektor Amatir", 1, 5, 5],
  ["Junior Collector", "Kolektor Junior", 6, 10, 5],
  ["Senior Collector", "Kolektor Senior", 11, 15, 5],
  ["Expert Collector", "Kolektor Ahli", 16, 20, 5],
  ["Renowned Collector", "Kolektor Ternama", 21, 25, 5],
  ["Exalted Collector", "Kolektor Terhormat", 26, 30, 5],
  ["Mega Collector", "Kolektor Juragan", 31, 35, 5],
  ["World Collector", "Kolektor Sultan", 36, 40, 5],
  ["Galaxy Collector", "Kolektor Jagat", 41, 9999, 0],
].map(([name, nameId, start, end, divisions]) => ({
  name,
  nameId,
  start,
  end,
  divisions,
}));

const collectionTierOf = (value) => {
  const level = Number(value);
  if (!Number.isFinite(level) || level < 0) return null;
  const group =
    level > 0 &&
    COLLECTION_TIERS.find((item) => level >= item.start && level <= item.end);
  if (!group) {
    return {
      level,
      name: "Novice Collector",
      nameId: "Kolektor Pemula",
      division: null,
      fullName: "Novice Collector",
      fullNameId: "Kolektor Pemula",
    };
  }
  const division = group.divisions
    ? DIVISIONS[group.divisions][
        Math.min(group.divisions - 1, level - group.start)
      ]
    : null;
  const suffix = division ? ` ${division}` : "";
  return {
    level,
    name: group.name,
    nameId: group.nameId,
    division,
    fullName: `${group.name}${suffix}`,
    fullNameId: `${group.nameId}${suffix}`,
  };
};

class MlbbError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "MlbbError";
    this.code = details.code;
    this.status = details.status;
    this.url = details.url;
    this.body = details.body;
  }
}

const asNumber = (value, label) => {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number <= 0) {
    throw new MlbbError(`${label} must be a positive integer`);
  }
  return number;
};

const parseTarget = (value, zoneId) => {
  if (value && typeof value === "object") {
    return {
      roleId: asNumber(value.roleId, "roleId"),
      zoneId: asNumber(value.zoneId, "zoneId"),
    };
  }
  if (zoneId !== undefined && zoneId !== null && typeof zoneId !== "object") {
    return {
      roleId: asNumber(value, "roleId"),
      zoneId: asNumber(zoneId, "zoneId"),
    };
  }
  const text = String(value ?? "").trim();
  const match = text.match(
    /^(\d{3,})\s*(?:[\(\[]\s*(\d{2,})\s*[\)\]]|[,/|:\-\s]\s*(\d{2,}))$/,
  );
  if (!match) {
    throw new MlbbError(
      'pass roleId and zoneId, or a string like "12345678 (1234)"',
    );
  }
  return {
    roleId: asNumber(match[1], "roleId"),
    zoneId: asNumber(match[2] ?? match[3], "zoneId"),
  };
};

const GAME_PROTOCOL_AVAILABLE = true;
const GAME_AUTH_HOST = "login.ml.youngjoygame.com";
const GAME_AUTH_PORT = 30021;
const GAME_OP_AUTH = 0x70000101;
const GAME_OP_AUTH_SC = 0x70000201;
const GAME_OP_UPGRADE = 0x70000501;
const GAME_OP_UPGRADE_SC = 0x70000601;
const GAME_OP_CONNECT = 0x7000914e;
const GAME_OP_CONNECT_SC = 0x7000924e;
const GAME_OP_ROLE = 0x7000f54e;
const GAME_OP_ROLE_SC = 0x7000f64e;
const GAME_OP_PROFILE = 0x70009f4f;
const GAME_OP_PROFILE_SC = 0x7000a04f;
const GAME_OP_STATS = 0x7000d694;
const GAME_OP_STATS_SC = 0x7000d794;
const GAME_OP_HISTORY = 0x7000d895;
const GAME_OP_HISTORY_SC = 0x7000d995;

const GAME_TEMPLATES = {
  loginInner:
    "cAABAQFFrwhwQFhhbmRfY2Q5ZTQ1OWVhNzA4YTk0OGQ1YzJmNWE2Y2E4ODM4Y2ZhODM0NTZhZWI3ZTg5OTIyMTQ2ZDU1YWQtZTVkMi00MDYyLTgwZmYtOTAwMTEwZmI0YzQ1QXtncHNfYWRpZD0xNDZkNTVhZC1lNWQyLTQwNjItODBmZi05MDAxMTBmYjRjNDUmYW5kcm9pZF9pZD1hODM0NTZhZWI3ZTg5OTIyJmRldmljZV91bmlxdWVfaWQ9Y2Q5ZTQ1OWVhNzA4YTk0OGQ1YzJmNWE2Y2E4ODM4Y2ZCDTIuMi4xNi4xMjMyLjFDB2FuZF91c2FEAmVuBQJJAlVTTREyMDE5LTIuMDEuMDA1Ni4wOE6IAWdwc19hZGlkPTE0NmQ1NWFkLWU1ZDItNDA2Mi04MGZmLTkwMDExMGZiNGM0NSZhbmRyb2lkX2lkPWE4MzQ1NmFlYjdlODk5MjImaWRmYT0maWRmdj0mb3NfdmVyc2lvbj0xMyZkZXZpY2VfbmFtZT0yMTA4MTExMVJHJmlzc2ltdWxhdG9yPTBvDwFABGlkZmFAJDE0NmQ1NWFkLWU1ZDItNDA2Mi04MGZmLTkwMDExMGZiNGM0NX8QEAFBPWJ1aWxkX2JyYW5kPVJlZG1pJmJ1aWxkX2RldmljZT1tZXJsaW54JmxvZ2luc3ZpcD0mY291bnRyaWVzPTSAfxNAB2FuZHJvaWRDJDE0NmQ1NWFkLWU1ZDItNDA2Mi04MGZmLTkwMDExMGZiNGM0NUQQYTgzNDU2YWViN2U4OTkyMkUkNjA1N2QxMmYtNTM4NC0xMmEyLTNmN2YtMWU1ZmQzMTA2YWQ1RiA3OTdjNTIzM2I5MTg4NTUwNmE4M2YwMzUwM2Y4YTE5OYBPFFhhbmRfY2Q5ZTQ1OWVhNzA4YTk0OGQ1YzJmNWE2Y2E4ODM4Y2ZhODM0NTZhZWI3ZTg5OTIyMTQ2ZDU1YWQtZTVkMi00MDYyLTgwZmYtOTAwMTEwZmI0YzQ1TxUgY2Q5ZTQ1OWVhNzA4YTk0OGQ1YzJmNWE2Y2E4ODM4Y2ZPFgxhb3NwX21lcmxpbnhPFwJlbg8YZQ8ZAU8afGNIQUJBVU1CTUVRQk1JQkJKUWkyVlVvNzVMMHY4bllFYnJTeTJudWhET0RvZ0RmcG9YZ2xRRG5xNGVMUUFmZ3d4UVJDS0dJMlkyUTBZbU5sT0daaU5UTm1ZV1psT0RjMU1HUmtORGRsWTJNNE9ESmlNbUV4Wm1NeE56ZUFPGyA3Yjc2ODllOWIzZDhmMDM5ZTUwMzQ1YjZkMGVhN2NiYQ8ctgEPHQVPJCQyZWE5YWVmMi0zZGRlLTRlNWMtYTY5MS0wOTM3ZDVhY2RmY2JPJQMxODIPJlpPKiBlZTliZjhhNDE2YWYzMjJhMTJkZDlmZjllNTAzNjc0NQ8sAoCA",
  checkUpgrade:
    "cADRoq6eAUFES1o5eU5mbCtlazZkNC9FemdtdExldU11eVNyUHJ0OW5XeSt5K1kwRkQzKzNrQis4VnVmUGwrbTlrcE9HSkYxN0FnPT1CDTIuMi4xNi4xMjMyLjEFgkhGB2FuZF91c2FKDjE1OC4xNDAuMTcwLjgxC9Oo/N8FDAFNAlVTDw9ZDxECTxICSURfExRAKTQ0X3Jlc291cmNlbWFuYWdlP3siZ3JvdXBfdGFnIjoiY29udHJvbCJ9QCk0MjJfY3BsdXNkb3dubG9hZD97Imdyb3VwX3RhZyI6ImNvbnRyb2wifUAhNzBfcHJvZF9tbGJicmVjX29ic2VydmVfMjAyNjAzMjU/QC03MF9wcm9kX21sYmJyZWNfYnV5X2ZpbHRlcl9zdHJhdGVneV8yMDI2MDMyNj9AMTcwX3Byb2RfbWxiYnJlY19taW5pYnV5X2ZpbHRlcl9zdHJhdGVneV8yMDI2MDMyNj9AFDYwX1NlYXNvbkhlcm9Qb29sXzI/QBNkaXNwYXRjaGVyXzg4Ml9vbGQ/QB44OF9lbnRlcl9iYXR0bGVfY29yeV8yP2NvbnRyb2xAGjg4Ml9haV9yZWNvbW1hbmRhdGlvbl9wcm8/QBc4OF9lbnRlcl9iYXR0bGVfY29yeV80P0ANMTZfbW9sYV9vbGQxP0AcMTZfcHNzX3ZlcnNpb24xX2hvdXlhbmd5YW5nP0ArMTZfYWlfcmVjb21tYW5kYXRpb25fb25seW0yX29sZHBsYXllcj90ZXN0MUASMTZfU2Vhc29uSGVyb1Bvb2w/QBwxNl9Mb3dSZXNPcmRlcl9uZXcwOTI4P3Rlc3QyQAwxNl9yZWRkb3RzMT9AFTE2X2VudGVyX2JhdHRsZV9jb3J5P0AVMTZfTG9naW5UaW1lT3B0aW1pemU/QBcxNl9Mb3dSZXNPcmRlcl9uZXcxMDIwP0AXMTZfTG93UmVzT3JkZXJfbmV3MTExMj9PFCBkZGUzN2ViNzQxNzg0YmEyYmVmYjY5NGY4YjE2NDhkNw8VtgEPFloPFwIPGAGAgA==",
  netConnect:
    "cADRoq6eAUFEQi80MnVFakcrMUI0YnFFRjhiQnovRzVKNnNTODE0YzNpR2wwSHdFRWxpTWZaOUc1Mno5ZGhqUTdLT0NUR3ZpaEFnPT0CgkhEDTIuMi4xNi4xMjM1LjEGAkcOMTU4LjE0MC4xNzAuODFICTIxMTgxMjMyMkkCSURKEGUwNzQ3NDZkN2E4MjU0NTVLDTIuMi4yMy4xMjM1LjFNB2FuZF91c2FOF1hpYW9taSAyMTA4MTExMVJHLUFSTTY0Tw9YYW5kX2NkOWU0NTllYTcwOGE5NDhkNWMyZjVhNmNhODgzOGNmYTgzNDU2YWViN2U4OTkyMjE0NmQ1NWFkLWU1ZDItNDA2Mi04MGZmLTkwMDExMGZiNGM0NU8RDTIuMi4xNi4xMjMyLjFPEgBPExBhODM0NTZhZWI3ZTg5OTIyfxRAB2FuZHJvaWRBAEIAQyQxNDZkNTVhZC1lNWQyLTQwNjItODBmZi05MDAxMTBmYjRjNDVEEGE4MzQ1NmFlYjdlODk5MjJFJDYwNTdkMTJmLTUzODQtMTJhMi0zZjdmLTFlNWZkMzEwNmFkNUYgNzk3YzUyMzNiOTE4ODU1MDZhODNmMDM1MDNmOGExOTlHAEgAgA8XtwFPGABPGSQyZWE5YWVmMi0zZGRlLTRlNWMtYTY5MS0wOTM3ZDVhY2RmY2JPGgMxODOAgA==",
  roleInit:
    "cABlQQdhbmRfdXNhAgJDF1hpYW9taSAyMTA4MTExMVJHLUFSTTY0RAJlbgWAiXoGnR1HAklESFhhbmRfY2Q5ZTQ1OWVhNzA4YTk0OGQ1YzJmNWE2Y2E4ODM4Y2ZhODM0NTZhZWI3ZTg5OTIyMTQ2ZDU1YWQtZTVkMi00MDYyLTgwZmYtOTAwMTEwZmI0YzQ1SQgxODcyLDg2NEoQYTgzNDU2YWViN2U4OTkyMksATABNJDE0NmQ1NWFkLWU1ZDItNDA2Mi04MGZmLTkwMDExMGZiNGM0NU8PIEFuZHJvaWQgT1MgMTM7VFEzQS4yNTAxMDYuMDAzLlMzTxARMjAxOS0yLjAxLjAwNTYuMDhPERRQVC4gRWthIE1hcyBSZXB1Ymxpa08SAE8TAA8UBA8VAg8WAU8XAE8YBDIwMTl/GUARWGlhb21pIDIxMDgxMTExUkdBEkhhcmR3YXJlCTogTVQ2NzY5WkIITWFsaS1HNTIDnR0EAYBPGlpwNWFRWTdGYzY2VngzNmxEZTlJaG1HTmxsMDdKcmpRWSszRzc0d3lwYkQvQmYzN2RiN2J5ZkR4TGI2Rzl4SW80M0VCeHliRjVRK051Z1pjbUx4SzVkcWJpNTdPGw0yLjIuMTYuMTIzNS4xTxwNMi4yLjIzLjEyMzUuMU8dEGE4MzQ1NmFlYjdlODk5MjJPHiBjZDllNDU5ZWE3MDhhOTQ4ZDVjMmY1YTZjYTg4MzhjZk8fIDc5N2M1MjMzYjkxODg1NTA2YTgzZjAzNTAzZjhhMTk5DyABfyFAB2FuZHJvaWRBAEIAQyQxNDZkNTVhZC1lNWQyLTQwNjItODBmZi05MDAxMTBmYjRjNDVEEGE4MzQ1NmFlYjdlODk5MjJFJDYwNTdkMTJmLTUzODQtMTJhMi0zZjdmLTFlNWZkMzEwNmFkNUYgNzk3YzUyMzNiOTE4ODU1MDZhODNmMDM1MDNmOGExOTlHAEgAgE8iEmNvbS5tb2JpbGUubGVnZW5kc38kgA8lAU8mIDEyNWZjMDZiOGU1YmJhZDE2YzA3ZWQ0NzAzMTczNDVkDyfKstDXBg8otwFPKgBPKyQyZWE5YWVmMi0zZGRlLTRlNWMtYTY5MS0wOTM3ZDVhY2RmY2JPLAMxODNfMQJAE1N5c3RlbV9TdXJwcmlzZUNhcmRAGFN5c3RlbV9NYWluSW50ZXJmYWNlMjAyNA8yAg8z0QVPNCBhYTZhN2UwNzA5MmM3Y2VjMmUwOTcxMjljMjQwNTliY082AA86Ak87AE88AE8+AA8/AYCA",
  battleData: "cADRoq6eAQGCSEwAgIA=",
  history: "cACCSAHRoq6eAYCA",
};

const SDP_INT = 0;
const SDP_NEG = 1;
const SDP_FLOAT = 2;
const SDP_DOUBLE = 3;
const SDP_STRING = 4;
const SDP_LIST = 5;
const SDP_MAP = 6;
const SDP_STRUCT = 7;
const SDP_END = 8;

const readVar = (buffer, position) => {
  let value = 0n;
  let shift = 0n;
  let index = position;
  for (;;) {
    if (index >= buffer.length) throw new MlbbError("truncated varint");
    const byte = buffer[index++];
    value |= BigInt(byte & 0x7f) << shift;
    if (!(byte & 0x80)) break;
    shift += 7n;
    if (shift > 70n) throw new MlbbError("varint too long");
  }
  return { value, next: index };
};

const writeVar = (value) => {
  let rest = BigInt(value);
  const bytes = [];
  do {
    let byte = Number(rest & 0x7fn);
    rest >>= 7n;
    if (rest !== 0n) byte |= 0x80;
    bytes.push(byte);
  } while (rest !== 0n);
  return Buffer.from(bytes);
};

const readSdpHead = (buffer, position) => {
  const byte = buffer[position++];
  const type = byte >> 4;
  let tag = byte & 0x0f;
  if (tag === 15) {
    const extended = readVar(buffer, position);
    tag = Number(extended.value);
    position = extended.next;
  }
  return { type, tag, next: position };
};

const decodeSdpNode = (buffer, position) => {
  const head = readSdpHead(buffer, position);
  const index = head.next;
  if (head.type === SDP_INT) {
    const value = readVar(buffer, index);
    return [{ tag: head.tag, type: SDP_INT, v: value.value }, value.next];
  }
  if (head.type === SDP_NEG) {
    const value = readVar(buffer, index);
    return [{ tag: head.tag, type: SDP_NEG, v: -value.value }, value.next];
  }
  if (head.type === SDP_FLOAT) {
    return [
      { tag: head.tag, type: SDP_FLOAT, v: buffer.readFloatLE(index) },
      index + 4,
    ];
  }
  if (head.type === SDP_DOUBLE) {
    return [
      { tag: head.tag, type: SDP_DOUBLE, v: buffer.readDoubleLE(index) },
      index + 8,
    ];
  }
  if (head.type === SDP_STRING) {
    const length = readVar(buffer, index);
    const size = Number(length.value);
    return [
      {
        tag: head.tag,
        type: SDP_STRING,
        raw: Buffer.from(buffer.subarray(length.next, length.next + size)),
      },
      length.next + size,
    ];
  }
  if (head.type === SDP_LIST) {
    const count = readVar(buffer, index);
    const items = [];
    let cursor = count.next;
    for (let i = 0n; i < count.value; i += 1n) {
      const [node, next] = decodeSdpNode(buffer, cursor);
      items.push(node);
      cursor = next;
    }
    return [{ tag: head.tag, type: SDP_LIST, items }, cursor];
  }
  if (head.type === SDP_MAP) {
    const count = readVar(buffer, index);
    const entries = [];
    let cursor = count.next;
    for (let i = 0n; i < count.value; i += 1n) {
      const [key, keyNext] = decodeSdpNode(buffer, cursor);
      const [value, valueNext] = decodeSdpNode(buffer, keyNext);
      entries.push([key, value]);
      cursor = valueNext;
    }
    return [{ tag: head.tag, type: SDP_MAP, entries }, cursor];
  }
  if (head.type === SDP_STRUCT) {
    const fields = [];
    let cursor = index;
    for (;;) {
      if (cursor >= buffer.length) throw new MlbbError("unclosed struct");
      if (buffer[cursor] >> 4 === SDP_END) {
        const closing = readSdpHead(buffer, cursor);
        cursor = closing.next;
        break;
      }
      const [node, next] = decodeSdpNode(buffer, cursor);
      fields.push(node);
      cursor = next;
    }
    return [{ tag: head.tag, type: SDP_STRUCT, fields }, cursor];
  }
  if (head.type === SDP_END) return [{ tag: head.tag, type: SDP_END }, index];
  throw new MlbbError(`unknown SDP type ${head.type}`);
};

const decodeSdp = (buffer) => {
  const nodes = [];
  let cursor = 0;
  while (cursor < buffer.length) {
    const [node, next] = decodeSdpNode(buffer, cursor);
    nodes.push(node);
    cursor = next;
  }
  return nodes;
};

const writeSdpHead = (tag, type) => {
  if (tag < 15) return Buffer.from([(type << 4) | tag]);
  return Buffer.concat([Buffer.from([(type << 4) | 15]), writeVar(tag)]);
};

const encodeSdpNode = (node) => {
  const head = writeSdpHead(node.tag, node.type);
  if (node.type === SDP_INT || node.type === SDP_NEG) {
    return Buffer.concat([
      head,
      writeVar(node.type === SDP_NEG ? -node.v : node.v),
    ]);
  }
  if (node.type === SDP_FLOAT) {
    const body = Buffer.alloc(4);
    body.writeFloatLE(node.v);
    return Buffer.concat([head, body]);
  }
  if (node.type === SDP_DOUBLE) {
    const body = Buffer.alloc(8);
    body.writeDoubleLE(node.v);
    return Buffer.concat([head, body]);
  }
  if (node.type === SDP_STRING) {
    return Buffer.concat([head, writeVar(node.raw.length), node.raw]);
  }
  if (node.type === SDP_LIST) {
    return Buffer.concat([
      head,
      writeVar(node.items.length),
      ...node.items.map(encodeSdpNode),
    ]);
  }
  if (node.type === SDP_MAP) {
    const pairs = node.entries.flatMap(([key, value]) => [
      encodeSdpNode(key),
      encodeSdpNode(value),
    ]);
    return Buffer.concat([head, writeVar(node.entries.length), ...pairs]);
  }
  if (node.type === SDP_STRUCT) {
    return Buffer.concat([
      head,
      ...node.fields.map(encodeSdpNode),
      writeSdpHead(0, SDP_END),
    ]);
  }
  if (node.type === SDP_END) return head;
  throw new MlbbError(`unknown SDP type ${node.type}`);
};

const encodeSdp = (nodes) => Buffer.concat(nodes.map(encodeSdpNode));

const sdpTag = (nodes, tag) =>
  Array.isArray(nodes) ? nodes.find((node) => node.tag === tag) || null : null;

const sdpInt = (nodes, tag, fallback = 0) => {
  const field = sdpTag(nodes, tag);
  if (!field || (field.type !== SDP_INT && field.type !== SDP_NEG))
    return fallback;
  return Number(field.v);
};

const sdpBig = (nodes, tag, fallback = "0") => {
  const field = sdpTag(nodes, tag);
  if (!field || (field.type !== SDP_INT && field.type !== SDP_NEG))
    return fallback;
  return String(field.v);
};

const sdpText = (nodes, tag) => {
  const field = sdpTag(nodes, tag);
  if (!field || field.type !== SDP_STRING) return null;
  return field.raw.toString("utf8");
};

const setSdp = (nodes, tag, value) => {
  const field = sdpTag(nodes, tag);
  if (!field) throw new MlbbError(`template field ${tag} is missing`);
  if (typeof value === "string") {
    field.type = SDP_STRING;
    field.raw = Buffer.from(value, "utf8");
    delete field.v;
  } else {
    const big = BigInt(value);
    field.type = big < 0n ? SDP_NEG : SDP_INT;
    field.v = big < 0n ? -big : big;
    delete field.raw;
  }
  delete field.items;
  delete field.entries;
  delete field.fields;
  return nodes;
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const authWrap = (inner) => {
  const payload = zlib.zstdCompressSync(inner);
  const head = Buffer.alloc(4);
  head.writeUInt16BE(0x1000, 0);
  head.writeUInt16BE(payload.length + 4, 2);
  return Buffer.concat([head, payload]);
};

const innerFrame = (opcode, seq, body) => {
  const head = Buffer.alloc(6);
  head.writeUInt32BE(opcode >>> 0, 0);
  head[4] = seq & 0xff;
  head[5] = 0x45;
  return Buffer.concat([head, writeVar(body.length - 1), body]);
};

const parseInner = (raw) => {
  const opcode = raw.readUInt32BE(0);
  for (let index = 4; index < Math.min(raw.length - 1, 24); index += 1) {
    if (raw[index] !== 0x45 && raw[index] !== 0x46) continue;
    const declared = readVar(raw, index + 1);
    const end = declared.next + Number(declared.value) + 1;
    if (end <= raw.length)
      return { opcode, body: raw.subarray(declared.next, end), consumed: end };
  }
  throw new MlbbError("cannot parse game auth frame");
};

const readZoneFrame = (buffer) => {
  if (buffer.length < 9) return null;
  const length = buffer.readUInt32BE(0);
  if (length < 9 || length > buffer.length) return null;
  const opcode = buffer.readUInt32BE(4);
  let position = 8;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      position = readVar(buffer, position).next;
    } catch {
      return null;
    }
    if (
      position < length &&
      (buffer[position] === 0x45 || buffer[position] === 0x46)
    ) {
      const declared = readVar(buffer, position + 1);
      if (declared.next + Number(declared.value) + 1 === length) {
        return { length, opcode, body: buffer.subarray(declared.next, length) };
      }
    }
  }
  return { length, opcode, body: buffer.subarray(9, length) };
};

const pushInnerFrames = (raw, push) => {
  let rest = raw;
  while (rest.length >= 7) {
    let frame = null;
    try {
      frame = parseInner(rest);
    } catch {
      frame = null;
    }
    if (!frame) {
      const zf = readZoneFrame(rest);
      if (!zf) {
        if (process.env.MLBB_DEBUG)
          console.error("raw-frame len", rest.length, rest.toString("hex"));
        return;
      }
      push({ opcode: zf.opcode, body: zf.body });
      rest = rest.subarray(zf.length);
      continue;
    }
    push({ opcode: frame.opcode, body: frame.body });
    rest = rest.subarray(frame.consumed);
  }
};

const zoneFrame = (opcode, seq, msgId, body, flag = 0) => {
  const head = Buffer.from([seq & 0xff]);
  const middle = flag
    ? Buffer.concat([Buffer.from([flag & 0xff]), writeVar(msgId)])
    : writeVar(msgId);
  const payload = Buffer.concat([
    head,
    middle,
    Buffer.from([0x45]),
    writeVar(body.length - 1),
    body,
  ]);
  const outer = Buffer.alloc(8);
  outer.writeUInt32BE(payload.length + 8, 0);
  outer.writeUInt32BE(opcode >>> 0, 4);
  return Buffer.concat([outer, payload]);
};

class SocketLink {
  constructor(host, port, timeout, label = "game") {
    this.host = host;
    this.port = port;
    this.timeout = timeout;
    this.label = label;
    this.buffer = Buffer.alloc(0);
    this.frames = [];
    this.waiters = [];
  }

  open() {
    return new Promise((resolve, reject) => {
      let settled = false;
      this.socket = net.connect({ host: this.host, port: this.port });
      this.socket.setNoDelay(true);
      const connectTimer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.socket.destroy();
          reject(
            new MlbbError(`${this.label} server connection timeout`, {
              status: 408,
              code: "ETIMEDOUT",
            }),
          );
        }
      }, this.timeout);
      this.socket.once("connect", () => {
        clearTimeout(connectTimer);
        settled = true;
        resolve();
      });
      this.socket.on("error", (err) => {
        clearTimeout(connectTimer);
        if (!settled) {
          settled = true;
          reject(err);
          return;
        }
        while (this.waiters.length) {
          this.waiters.shift().reject(
            new MlbbError(`${this.label} connection error: ${err.message}`, {
              code: err.code,
            }),
          );
        }
      });
      this.socket.on("data", (chunk) => this.receive(chunk));
      this.socket.on("close", () => {
        clearTimeout(connectTimer);
        while (this.waiters.length) {
          this.waiters
            .shift()
            .reject(new MlbbError(`${this.label} connection closed`));
        }
      });
    });
  }

  receive(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    for (;;) {
      if (this.buffer.length >= 4 && this.buffer.readUInt16BE(0) === 0x1000) {
        const total = this.buffer.readUInt16BE(2);
        if (total < 4 || this.buffer.length < total) return;
        const raw = zlib.zstdDecompressSync(this.buffer.subarray(4, total));
        this.buffer = this.buffer.subarray(total);
        pushInnerFrames(raw, (frame) => this.push(frame));
        continue;
      }
      const frame = readZoneFrame(this.buffer);
      if (!frame) return;
      this.buffer = this.buffer.subarray(frame.length);
      this.push(frame);
    }
  }

  push(frame) {
    const waiter = this.waiters.shift();
    if (waiter) waiter.resolve(frame);
    else this.frames.push(frame);
  }

  read(timeout = this.timeout) {
    if (this.frames.length) return Promise.resolve(this.frames.shift());
    return new Promise((resolve, reject) => {
      const entry = {
        resolve: (frame) => {
          clearTimeout(timer);
          resolve(frame);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      };
      const timer = setTimeout(() => {
        const index = this.waiters.indexOf(entry);
        if (index >= 0) this.waiters.splice(index, 1);
        reject(
          new MlbbError(`${this.label} server did not respond`, {
            status: 408,
          }),
        );
      }, timeout);
      this.waiters.push(entry);
    });
  }

  async expect(opcode, timeout = this.timeout) {
    const deadline = Date.now() + timeout;
    for (;;) {
      const left = deadline - Date.now();
      if (left <= 0) {
        throw new MlbbError(
          `${this.label} server did not answer opcode 0x${opcode.toString(16)}`,
          { status: 408 },
        );
      }
      const frame = await this.read(left);
      if (frame.opcode === opcode) return frame;
    }
  }

  writeRaw(buffer) {
    this.socket.write(buffer);
  }

  close() {
    if (this.socket) this.socket.destroy();
  }
}

const parseServerAddress = (value) => {
  const text = String(value || "").trim();
  const parts = text.split(":");
  const port = Number(parts[1]);
  return {
    host: parts[0] || text,
    port: Number.isSafeInteger(port) && port > 0 ? port : 30103,
  };
};

const fieldsOf = (node) =>
  (node && node.type === SDP_STRUCT && node.fields) || [];

const sdpPlain = (node) => {
  if (!node) return null;
  if (node.type === SDP_INT || node.type === SDP_NEG) return String(node.v);
  if (node.type === SDP_FLOAT || node.type === SDP_DOUBLE)
    return Number(node.v);
  if (node.type === SDP_STRING) return node.raw.toString("utf8");
  if (node.type === SDP_LIST) return (node.items || []).map(sdpPlain);
  if (node.type === SDP_MAP)
    return (node.entries || []).map(([key, value]) => [
      sdpPlain(key),
      sdpPlain(value),
    ]);
  if (node.type === SDP_STRUCT) {
    const out = {};
    for (const field of node.fields || []) out[field.tag] = sdpPlain(field);
    return out;
  }
  return null;
};

const sdpTagMap = (nodes) => {
  const out = {};
  for (const node of nodes || []) out[node.tag] = sdpPlain(node);
  return out;
};

const sdpTextList = (node) =>
  ((node && node.items) || []).map((item) =>
    item.type === SDP_STRING
      ? item.raw.toString("utf8")
      : String(sdpPlain(item)),
  );

const isoFromSeconds = (seconds) => {
  const value = Number(seconds);
  return Number.isFinite(value) && value > 0
    ? new Date(value * 1000).toISOString()
    : null;
};

const formatWibFromSeconds = (seconds) => {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return null;
  const d = new Date(value * 1000 + 7 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} WIB`;
};

const computeAccountAge = (startSeconds, nowMs = Date.now()) => {
  const value = Number(startSeconds);
  if (!Number.isFinite(value) || value <= 0) return null;
  const startMs = value * 1000;
  if (startMs > nowMs) return { years: 0, days: 0, text: "0 Hari" };

  const start = new Date(startMs);
  const now = new Date(nowMs);
  let years = now.getUTCFullYear() - start.getUTCFullYear();
  const anniversary = new Date(startMs);
  anniversary.setUTCFullYear(start.getUTCFullYear() + years);
  if (anniversary.getTime() > nowMs) {
    years -= 1;
    anniversary.setUTCFullYear(start.getUTCFullYear() + years);
  }
  const days = Math.max(
    0,
    Math.floor((nowMs - anniversary.getTime()) / 86400000),
  );
  const parts = [];
  if (years > 0) parts.push(`${years} Tahun`);
  if (days > 0 || parts.length === 0) parts.push(`${days} Hari`);
  return {
    years,
    days,
    text: parts.join(" "),
  };
};

const COLLECTION_QUALITY = {
  1: "common",
  2: "exceptional",
  3: "deluxe",
  4: "exquisite",
  5: "grand",
  6: "legend",
};

const decodeCollection = (node) => {
  if (!node || node.type !== SDP_STRUCT) return null;
  const fields = node.fields || [];
  const qualities = {};
  for (const [key, value] of (sdpTag(fields, 4) || {}).entries || []) {
    const name = COLLECTION_QUALITY[sdpInt([key], 0)];
    if (name) qualities[name] = sdpInt([value], 0);
  }
  const skinLevel = sdpInt(fields, 0);
  const skinPoints = sdpInt(fields, 1);
  const totalLevel = sdpInt(fields, 9) || skinLevel;
  const totalPoints = sdpInt(fields, 10) || skinPoints;
  let sacredStatues = 0;
  for (const [key, value] of (sdpTag(fields, 6) || {}).entries || []) {
    if (sdpInt([key], 0) === 0) {
      sacredStatues = sdpInt([value], 0);
      break;
    }
  }
  const featuredSkinIds = [];
  for (const [key, value] of (sdpTag(fields, 5) || {}).entries || []) {
    const slot = sdpInt([key], 0);
    const skinId = sdpInt(fieldsOf(value), 0);
    if (skinId > 0) featuredSkinIds.push({ slot, skinId });
  }
  featuredSkinIds.sort((a, b) => a.slot - b.slot);

  const showcaseSkinIds = [];
  for (const [key, value] of (sdpTag(fields, 13) || {}).entries || []) {
    const slot = sdpInt([key], 0);
    const vf = fieldsOf(value);
    const itemType = sdpInt(vf, 0);
    const skinId = sdpInt(vf, 1);
    if (itemType === 0 && skinId >= 1000) {
      showcaseSkinIds.push({ slot, skinId });
    }
  }
  showcaseSkinIds.sort((a, b) => a.slot - b.slot);

  return {
    level: totalLevel,
    points: totalPoints,
    tier: collectionTierOf(totalLevel),
    skinLevel,
    skinPoints,
    skinTier: collectionTierOf(skinLevel),
    qualities,
    sacredStatues,
    maxedQualities: sdpInt(fields, 8),
    featuredSkinIds,
    showcaseSkinIds,
  };
};

const LANE_STYLE_DEFS = {
  1: {
    id: 1,
    key: "exp",
    lane: "EXP Lane",
    title: "Titan",
    icon: "https://akmweb.youngjoygame.com/web/gms/image/6a246099f7eb83a8856306d8b4c84fc2.svg",
  },
  2: {
    id: 2,
    key: "mid",
    lane: "Mid Lane",
    title: "Archmage",
    icon: "https://akmweb.youngjoygame.com/web/gms/image/facab1eacb218d767b5acb80304bfafd.svg",
  },
  3: {
    id: 3,
    key: "roam",
    lane: "Roam",
    title: "Guardian",
    icon: "https://akmweb.youngjoygame.com/web/gms/image/a3dbb075b4d8186c29f02f7d47da236a.svg",
  },
  4: {
    id: 4,
    key: "jungle",
    lane: "Jungle",
    title: "Slayer",
    icon: "https://akmweb.youngjoygame.com/web/gms/image/de611167c7310681135f0b4198137bfa.svg",
  },
  5: {
    id: 5,
    key: "gold",
    lane: "Gold Lane",
    title: "Deadeye",
    icon: "https://akmweb.youngjoygame.com/web/gms/image/91f817c656908a83c2e24eecb3b70986.svg",
  },
  6: {
    id: 6,
    key: "flex",
    lane: "All Lanes",
    title: "Paragon",
    icon: null,
  },
};

const decodeLaneMastery = (node) => {
  if (!node || node.type !== SDP_STRUCT) return null;
  const listNode = sdpTag(node.fields || [], 0);
  const rawItems = (listNode && listNode.items) || [];
  if (rawItems.length === 0) return null;

  const styles = [];
  for (const item of rawItems) {
    const f = fieldsOf(item);
    const id = sdpInt(f, 0);
    const level = sdpInt(f, 1);
    const points = sdpInt(f, 4);
    const def = LANE_STYLE_DEFS[id];
    if (!def || level <= 0) continue;
    styles.push({
      id: def.id,
      key: def.key,
      lane: def.lane,
      title: def.title,
      level,
      points,
      fullName: `${def.title} Level ${level}`,
      icon: def.icon,
    });
  }

  if (styles.length === 0) return null;
  styles.sort(
    (a, b) => b.level - a.level || b.points - a.points || a.id - b.id,
  );

  return {
    primary: styles[0],
    styles,
    totalPoints: styles.reduce((sum, s) => sum + s.points, 0),
  };
};

const decodeSkinRecords = (node) =>
  ((node && node.items) || []).map((item) => {
    const fields = fieldsOf(item);
    const obtainedAt = sdpInt(fields, 4);
    const expireAt = sdpInt(fields, 1);
    return {
      skinId: sdpInt(fields, 0),
      obtainedAt: obtainedAt > 0 ? obtainedAt : null,
      obtainedAtIso: isoFromSeconds(obtainedAt),
      obtainedAtWib: formatWibFromSeconds(obtainedAt),
      isTrial: expireAt > 0,
      expiresAt: expireAt > 0 ? expireAt : null,
      expiresAtIso: isoFromSeconds(expireAt),
      expiresAtWib: formatWibFromSeconds(expireAt),
    };
  });

const decodeAccountAge = (fields, skinRecords) => {
  let pre2019SkinCount = 0;
  let firstSkinSec = null;
  let firstSkinId = null;
  for (const rec of skinRecords) {
    if (rec.obtainedAt && rec.obtainedAt >= 1451606400) {
      if (firstSkinSec === null || rec.obtainedAt < firstSkinSec) {
        firstSkinSec = rec.obtainedAt;
        firstSkinId = rec.skinId;
      }
    } else if (!rec.isTrial) {
      pre2019SkinCount += 1;
    }
  }

  let earliestMilestoneSec = null;
  for (const item of (sdpTag(fields, 150) || {}).items || []) {
    const ts = sdpInt(fieldsOf(item), 3);
    if (
      ts >= 1451606400 &&
      (earliestMilestoneSec === null || ts < earliestMilestoneSec)
    ) {
      earliestMilestoneSec = ts;
    }
  }

  const candidates = [firstSkinSec, earliestMilestoneSec].filter(
    (v) => v !== null,
  );
  const earliestSec = candidates.length > 0 ? Math.min(...candidates) : null;
  const isOgPre2019 = pre2019SkinCount > 0;
  const earliestIso = isoFromSeconds(earliestSec);
  const earliestWib = formatWibFromSeconds(earliestSec);
  const age = computeAccountAge(earliestSec);

  let estimateNote;
  if (isOgPre2019) {
    estimateNote = `Akun OG (pra-Maret 2019, memiliki ${pre2019SkinCount} skin sebelum pencatatan timestamp dimulai; tanggal buat asli lebih tua dari firstSeenAt)`;
  } else if (firstSkinSec) {
    estimateNote =
      "Estimasi berdasarkan timestamp perolehan skin pertama (mendekati tanggal pembuatan akun)";
  } else {
    estimateNote = "Tanggal pembuatan akun tidak tersedia di protokol Moonton";
  }

  return {
    firstSeenAt: earliestIso,
    createdAtGuess: earliestIso,
    registeredAt: earliestIso,
    registeredAtWib: earliestWib,
    accountAge: {
      years: age ? age.years : null,
      days: age ? age.days : null,
      text: age ? age.text : null,
      isOgPre2019,
      pre2019SkinCount,
      firstSkinId,
      firstSkinAt: isoFromSeconds(firstSkinSec),
      firstSkinAtWib: formatWibFromSeconds(firstSkinSec),
      earliestMilestoneAt: isoFromSeconds(earliestMilestoneSec),
      earliestRecordedAt: earliestIso,
      note: estimateNote,
    },
  };
};

const AVATAR_CDN_BASE = "https://akmpicture.youngjoygame.com";

const resolveAvatarUrl = (facePath) => {
  if (!facePath || typeof facePath !== "string") return null;
  const trimmed = facePath.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `${AVATAR_CDN_BASE}/${trimmed.replace(/^\/+/, "")}`;
};

const AFFINITY_RELATIONS = {
  1: { code: 1, key: "partner", label: "Partner", labelId: "Pasangan" },
  2: { code: 2, key: "bros", label: "Bros", labelId: "Saudara" },
  3: { code: 3, key: "bestie", label: "Bestie", labelId: "Sahabat" },
  4: { code: 4, key: "confidant", label: "Confidant", labelId: "Teman Dekat" },
};

const PVP_MODE_MAP = {
  1: { id: 1, key: "classic", name: "Classic", priority: 2 },
  2: { id: 2, key: "ranked", name: "Ranked", priority: 1 },
  4: { id: 4, key: "brawl", name: "Brawl", priority: 3 },
  9: { id: 9, key: "survival", name: "Arcade / Survival", priority: 6 },
  12: { id: 12, key: "custom", name: "Custom", priority: 8 },
  17: { id: 17, key: "mcl", name: "MCL / Tournament", priority: 5 },
  21: { id: 21, key: "vsAi", name: "VS AI", priority: 9 },
  39: { id: 39, key: "magicChess", name: "Magic Chess", priority: 4 },
  47: { id: 47, key: "creationCamp", name: "Creation Camp", priority: 10 },
  88: { id: 88, key: "arcadeSpecial", name: "Arcade", priority: 7 },
  89: { id: 89, key: "rising", name: "MLBB Rising Open", priority: 5 },
  2002: { id: 2002, key: "arcade1v1", name: "Arcade / 1v1", priority: 7 },
};

const pvpModeOf = (typeId) => {
  const id = Number(typeId);
  if (PVP_MODE_MAP[id]) {
    const { key, name } = PVP_MODE_MAP[id];
    return { id, key, name };
  }
  return { id, key: `mode_${id}`, name: `Mode #${id}` };
};

const formatDurationText = (seconds) => {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return mins > 0 ? `${mins}m ${String(secs).padStart(2, "0")}s` : `${secs}s`;
};

const decodeAffinity = (node) =>
  ((node && node.items) || []).map((item) => {
    const fields = fieldsOf(item);
    const relationCode = sdpInt(fields, 6);
    const rel = AFFINITY_RELATIONS[relationCode] || {
      code: relationCode,
      key: "other",
      label: `Relation #${relationCode}`,
      labelId: `Relasi #${relationCode}`,
    };
    const facePath = sdpText(fields, 4);
    const affinityLevel = sdpInt(fields, 3);
    const faceId = sdpInt(fields, 7);
    return {
      roleId: sdpBig(fields, 0),
      zoneId: sdpInt(fields, 1),
      name: sdpText(fields, 2),
      affinityLevel,
      level: affinityLevel,
      relationCode: rel.code,
      relation: rel.key,
      relationLabel: rel.label,
      relationLabelId: rel.labelId,
      faceId,
      facePath,
      avatarUrl: resolveAvatarUrl(facePath),
    };
  });

const decodeVisitors = (node) =>
  ((node && node.items) || []).map((item) => {
    const fields = fieldsOf(item);
    const facePath = sdpText(fields, 2);
    const faceId = sdpInt(fields, 3);
    const frameId = sdpInt(fields, 4);
    return {
      roleId: sdpBig(fields, 0),
      zoneId: sdpInt(fields, 1),
      facePath,
      avatarUrl: resolveAvatarUrl(facePath),
      faceId,
      frameId,
      isCustomAvatar: Boolean(facePath),
    };
  });

const decodePlayerBase = (fields) => {
  const rankLevel = sdpInt(fields, 6);
  const highestRankPoints = sdpInt(fields, 148);
  const squadName = sdpText(fields, 17);
  const squadTag = sdpText(fields, 18);
  const teamId = sdpBig(fields, 34);
  const skinRecords = decodeSkinRecords(sdpTag(fields, 92));
  const ageMeta = decodeAccountAge(fields, skinRecords);
  const lastLogin = sdpInt(fields, 21);
  const faceId = sdpInt(fields, 4);
  const facePath = sdpText(fields, 14);
  const avatarUrl = resolveAvatarUrl(facePath);

  return {
    roleId: sdpInt(fields, 0),
    zoneId: sdpInt(fields, 1),
    name: sdpText(fields, 2),
    level: sdpInt(fields, 3),
    faceId,
    facePath,
    avatarUrl,
    avatar: {
      url: avatarUrl,
      facePath,
      faceId: faceId || null,
      isCustom: Boolean(facePath),
    },
    nationality: sdpInt(fields, 5),
    rankLevel,
    rank: rankOf(rankLevel),
    rankPoints: rankLevel,
    highestRankPoints,
    highestMythicStars: highestRankPoints,
    highestRank: mythicRankOfStars(highestRankPoints),
    firstSeenAt: ageMeta.firstSeenAt,
    createdAtGuess: ageMeta.createdAtGuess,
    registeredAt: ageMeta.registeredAt,
    registeredAtWib: ageMeta.registeredAtWib,
    accountAge: ageMeta.accountAge,
    lastLogin,
    lastLoginAt: isoFromSeconds(lastLogin),
    lastLoginAtWib: formatWibFromSeconds(lastLogin),
    signature: sdpText(fields, 19),
    creditScore: sdpInt(fields, 20),
    gender: sdpInt(fields, 13),
    status: sdpInt(fields, 15),
    certified: sdpInt(fields, 16) === 1,
    squad:
      squadName || squadTag || (teamId && teamId !== "0")
        ? { id: teamId !== "0" ? teamId : null, name: squadName, tag: squadTag }
        : null,
    nameDisplay: { title: squadName, tag: squadTag },
    achievementScore: sdpInt(fields, 8),
    totalMatches: sdpInt(fields, 22),
    battleLikes: sdpInt(fields, 24),
    following: sdpInt(fields, 25),
    followers: sdpInt(fields, 149),
    likes: sdpInt(fields, 77),
    watcherNum: sdpInt(fields, 75),
    heroCount: sdpInt(fields, 9),
    skinCount: sdpInt(fields, 10),
    pvpRank: sdpInt(fields, 11),
    clientVersion: sdpText(fields, 12),
    teamId,
    title: sdpPlain(sdpTag(fields, 40)),
    mcl: {
      weekly: sdpPlain(sdpTag(fields, 28)),
      season: sdpPlain(sdpTag(fields, 29)),
    },
    location: sdpTextList(sdpTag(fields, 74)),
    countryCode: sdpText(fields, 136),
    skins: skinRecords.map((item) => item.skinId),
    skinRecords,
    collection: decodeCollection(sdpTag(fields, 118)),
    laneMastery: decodeLaneMastery(sdpTag(fields, 134)),
    emblem: sdpPlain(sdpTag(fields, 134)),
    visitors: decodeVisitors(sdpTag(fields, 27)),
    affinity: decodeAffinity(sdpTag(fields, 82)),
    tags: sdpTagMap(fields),
  };
};

const decodeHeroDatas = (nodes) =>
  (nodes || []).map((item) => {
    const fields = fieldsOf(item);
    const matches = sdpInt(fields, 1);
    const wins = sdpInt(fields, 2);
    return {
      heroId: sdpInt(fields, 0),
      matches,
      wins,
      losses: Math.max(0, matches - wins),
      winRate: matches > 0 ? Number(((wins / matches) * 100).toFixed(2)) : 0,
      skinId: sdpInt(fields, 3),
      skinSource: sdpInt(fields, 4),
    };
  });

const decodeRecordDetail = (fields) => {
  const equipment = ((sdpTag(fields, 4) || {}).items || [])
    .map((item) => {
      if (item && (item.type === SDP_INT || item.type === SDP_NEG))
        return Number(item.v);
      return sdpInt(fieldsOf(item), 0);
    })
    .filter((id) => Number.isFinite(id) && id > 0);

  const rankBeforeLevel = sdpInt(fields, 60);
  const rankAfterLevel = sdpInt(fields, 61);

  return {
    camp: sdpInt(fields, 1),
    position: sdpInt(fields, 2),
    heroId: sdpInt(fields, 3),
    equipment,
    kills: sdpInt(fields, 5),
    deaths: sdpInt(fields, 6),
    assists: sdpInt(fields, 7),
    money: sdpInt(fields, 8),
    maxKillNoDeath: sdpInt(fields, 9),
    monsters: sdpInt(fields, 11),
    heroDamage: sdpInt(fields, 12),
    towerDamage: sdpInt(fields, 13),
    takenDamage: sdpInt(fields, 31),
    heroLevel: sdpInt(fields, 25),
    rankBefore: rankBeforeLevel > 0 ? rankOf(rankBeforeLevel) : null,
    rankAfter: rankAfterLevel > 0 ? rankOf(rankAfterLevel) : null,
  };
};

const decodeBattleRecord = (nodes) =>
  (nodes || [])
    .map((item) => {
      const fields = fieldsOf(item);
      const duration = sdpInt(fields, 1);
      const time = sdpInt(fields, 2);
      const winCamp = sdpInt(fields, 3);
      const pvpType = sdpInt(fields, 4);
      const detail = decodeRecordDetail(fieldsOf(sdpTag(fields, 7)));
      const won =
        winCamp > 0 && detail.camp > 0 ? detail.camp === winCamp : null;
      const kdaRatio = Number(
        ((detail.kills + detail.assists) / Math.max(1, detail.deaths)).toFixed(
          2,
        ),
      );
      return {
        battleId: sdpBig(fields, 0),
        won,
        result: won === true ? "WIN" : won === false ? "LOSE" : "UNKNOWN",
        mode: pvpModeOf(pvpType),
        duration,
        durationText: formatDurationText(duration),
        time,
        timeIso: isoFromSeconds(time),
        timeWib: formatWibFromSeconds(time),
        winCamp,
        pvpType,
        valid: sdpInt(fields, 6) === 1,
        kda: {
          kills: detail.kills,
          deaths: detail.deaths,
          assists: detail.assists,
          text: `${detail.kills}/${detail.deaths}/${detail.assists}`,
          ratio: kdaRatio,
        },
        detail,
      };
    })
    .sort((a, b) => (b.time || 0) - (a.time || 0));

const decodeStatsByType = (field) => {
  const out = {};
  for (const [key, value] of field.entries || []) {
    const typeId = sdpInt([key], 0);
    const type = String(typeId);
    const matches = sdpInt(value.fields || [], 0);
    const wins = sdpInt(value.fields || [], 1);
    const mode = pvpModeOf(typeId);
    out[type] = {
      id: typeId,
      mode: mode.name,
      modeKey: mode.key,
      matches,
      wins,
      losses: Math.max(0, matches - wins),
      winRate: matches > 0 ? Number(((wins / matches) * 100).toFixed(2)) : 0,
      mvp: sdpInt(value.fields || [], 2),
      avg: {
        kda: sdpInt(value.fields || [], 8) / 100,
        join: sdpInt(value.fields || [], 9) / 100,
        money: sdpInt(value.fields || [], 10),
        damage: sdpInt(value.fields || [], 11),
        taken: sdpInt(value.fields || [], 12),
        tower: sdpInt(value.fields || [], 13),
      },
      heroes: decodeHeroDatas((sdpTag(value.fields || [], 66) || {}).items),
    };
  }
  return out;
};

const summarizeModes = (byType) => {
  const modes = {};
  const modeList = [];
  for (const entry of Object.values(byType || {})) {
    if (!entry || entry.matches <= 0) continue;
    const summary = {
      id: entry.id,
      key: entry.modeKey,
      name: entry.mode,
      matches: entry.matches,
      wins: entry.wins,
      losses: entry.losses,
      winRate: entry.winRate,
      mvp: entry.mvp,
      avg: entry.avg,
    };
    modes[entry.modeKey] = summary;
    modeList.push(summary);
  }
  modeList.sort((a, b) => {
    const pa = PVP_MODE_MAP[a.id]?.priority ?? 99;
    const pb = PVP_MODE_MAP[b.id]?.priority ?? 99;
    if (pa !== pb) return pa - pb;
    return b.matches - a.matches;
  });
  return { modes, modeList };
};

const decodeGameStats = (body, roleId, zoneId) => {
  const nodes = decodeSdp(body);
  const root = sdpTag(nodes, 0) || { fields: [] };
  const fields = root.fields || [];
  const base = sdpTag(fields, 19);
  const baseFields = base && base.fields ? base.fields : [];
  const total = sdpInt(fields, 0);
  const wins = sdpInt(fields, 1);
  const byType = decodeStatsByType(sdpTag(fields, 32) || { entries: [] });
  const { modes, modeList } = summarizeModes(byType);
  return {
    roleId: sdpInt(fields, 17) || roleId,
    zoneId: sdpInt(fields, 18) || zoneId,
    name: sdpText(baseFields, 2),
    totalMatches: total,
    wins,
    losses: Math.max(0, total - wins),
    winRate: total > 0 ? Number(((wins / total) * 100).toFixed(2)) : 0,
    weekMatches: sdpInt(fields, 2),
    weekScore: sdpInt(fields, 3),
    reputation: sdpInt(fields, 4),
    mvp: sdpInt(fields, 5),
    loseMvp: sdpInt(fields, 23),
    kills: {
      double: sdpInt(fields, 6),
      triple: sdpInt(fields, 7),
      quadra: sdpInt(fields, 8),
      penta: sdpInt(fields, 9),
      overFive: sdpInt(fields, 10),
    },
    avg: {
      kda: sdpInt(fields, 11) / 100,
      join: sdpInt(fields, 12) / 100,
      money: sdpInt(fields, 13),
      damage: sdpInt(fields, 14),
      taken: sdpInt(fields, 15),
      tower: sdpInt(fields, 16),
    },
    seasonMaxRankId: sdpInt(fields, 24),
    displayAchieveId: sdpInt(fields, 20),
    beSupport: sdpInt(fields, 25),
    profile: decodePlayerBase(baseFields),
    heroes: decodeHeroDatas((sdpTag(fields, 30) || {}).items),
    matches: decodeBattleRecord((sdpTag(fields, 31) || {}).items),
    byType,
    modes,
    modeList,
    raw: nodes,
  };
};

class GameSession {
  constructor(link, auth, options = {}) {
    this.link = link;
    this.auth = auth;
    this.timeout = options.timeout || 12000;
    this.queryTimeout = options.queryTimeout || Math.min(this.timeout, 4000);
    this.msgId = 0;
    this.seq = 0;
  }

  async request(
    opcode,
    expect,
    body,
    flag = 0,
    retries = 1,
    timeoutOverride = null,
  ) {
    const reqTimeout = timeoutOverride || this.timeout;
    let error = null;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        this.msgId += 1;
        this.seq = (this.seq % 250) + 1;
        const frame = zoneFrame(
          opcode,
          flag ? 1 : this.seq,
          this.msgId,
          body,
          flag,
        );
        if (process.env.MLBB_DEBUG) {
          console.error(
            "send",
            opcode.toString(16),
            "msg",
            this.msgId,
            "len",
            body.length,
            frame.toString("hex").slice(0, 70),
          );
        }
        this.link.writeRaw(frame);
        const reply = await this.link.expect(expect, reqTimeout);
        if (process.env.MLBB_DEBUG) {
          console.error(
            "recv",
            expect.toString(16),
            reply.body.length,
            reply.body.toString("hex").slice(0, 40),
          );
        }
        return reply;
      } catch (cause) {
        error = cause;
        if (attempt < retries) await sleep(500);
      }
    }
    throw error;
  }

  async profile(roleId, zoneId, opts = {}) {
    const nodes = decodeSdp(Buffer.from(GAME_TEMPLATES.battleData, "base64"));
    setSdp(nodes[0].fields, 0, roleId);
    setSdp(nodes[0].fields, 1, zoneId);
    const retries = opts.retries !== undefined ? opts.retries : 0;
    const timeout = opts.timeout || this.queryTimeout;
    const frame = await this.request(
      GAME_OP_PROFILE,
      GAME_OP_PROFILE_SC,
      encodeSdp(nodes),
      0,
      retries,
      timeout,
    );
    const fields = decodeSdp(frame.body);
    const base = sdpTag(fields, 0) || { fields: [] };
    return {
      roleId,
      zoneId,
      ...decodePlayerBase(base.fields || []),
      raw: fields,
    };
  }

  async stats(roleId, zoneId, opts = {}) {
    const nodes = decodeSdp(Buffer.from(GAME_TEMPLATES.battleData, "base64"));
    setSdp(nodes[0].fields, 0, roleId);
    setSdp(nodes[0].fields, 1, zoneId);
    const retries = opts.retries !== undefined ? opts.retries : 1;
    const timeout = opts.timeout || this.queryTimeout;
    const frame = await this.request(
      GAME_OP_STATS,
      GAME_OP_STATS_SC,
      encodeSdp(nodes),
      1,
      retries,
      timeout,
    );
    return decodeGameStats(frame.body, roleId, zoneId);
  }

  async history(roleId, zoneId, opts = {}) {
    const nodes = decodeSdp(Buffer.from(GAME_TEMPLATES.history, "base64"));
    setSdp(nodes[0].fields, 0, zoneId);
    setSdp(nodes[0].fields, 1, roleId);
    const retries = opts.retries !== undefined ? opts.retries : 0;
    const timeout = opts.timeout || this.queryTimeout;
    const frame = await this.request(
      GAME_OP_HISTORY,
      GAME_OP_HISTORY_SC,
      encodeSdp(nodes),
      1,
      retries,
      timeout,
    );
    const fields = decodeSdp(frame.body);
    const root = sdpTag(fields, 0) || { fields: [] };
    const list = sdpTag(root.fields || [], 2);
    if (!list || list.type !== SDP_LIST) return [];
    return (list.items || []).map((item) => sdpBig(fieldsOf(item), 0));
  }

  close() {
    this.link.close();
  }
}

const gameAuth = async (options = {}) => {
  const timeout = options.timeout || 12000;
  const link = new SocketLink(
    options.authHost || GAME_AUTH_HOST,
    options.authPort || GAME_AUTH_PORT,
    timeout,
    "auth",
  );
  await link.open();
  try {
    link.writeRaw(authWrap(Buffer.from(GAME_TEMPLATES.loginInner, "base64")));
    const authFrame = await link.expect(GAME_OP_AUTH_SC, timeout);
    const authRoot = sdpTag(decodeSdp(authFrame.body), 0) || { fields: [] };
    const authNodes = authRoot.fields || [];
    const account = sdpInt(authNodes, 0);
    const sessionKey = sdpText(authNodes, 1);
    const ip = sdpText(authNodes, 7);
    const zoneField = sdpTag(authNodes, 2);
    const zoneId =
      zoneField && zoneField.fields
        ? sdpInt(zoneField.fields, 0)
        : options.zoneId;
    if (!account || !sessionKey)
      throw new MlbbError("game auth did not return an account");
    const upgrade = decodeSdp(
      Buffer.from(GAME_TEMPLATES.checkUpgrade, "base64"),
    );
    setSdp(upgrade[0].fields, 1, sessionKey);
    setSdp(upgrade[0].fields, 10, ip);
    link.writeRaw(authWrap(innerFrame(GAME_OP_UPGRADE, 1, encodeSdp(upgrade))));
    const upgradeFrame = await link.expect(GAME_OP_UPGRADE_SC, timeout);
    const upgradeNodes =
      (sdpTag(decodeSdp(upgradeFrame.body), 0) || { fields: [] }).fields || [];
    const server = sdpText(upgradeNodes, 1);
    if (!server) throw new MlbbError("game auth did not return a zone address");
    const address = parseServerAddress(server);
    return {
      account,
      sessionKey,
      ip,
      zoneId,
      host: address.host,
      port: address.port,
    };
  } finally {
    link.close();
  }
};

const guestLogin = async (options = {}) => {
  if (typeof zlib.zstdCompressSync !== "function") {
    throw new MlbbError("Node 22+ is required for the game protocol");
  }
  const auth = await gameAuth(options);
  const link = new SocketLink(
    auth.host,
    auth.port,
    options.timeout || 12000,
    "game",
  );
  await link.open();
  const session = new GameSession(link, auth, options);
  try {
    const connect = decodeSdp(Buffer.from(GAME_TEMPLATES.netConnect, "base64"));
    setSdp(connect[0].fields, 0, auth.account);
    setSdp(connect[0].fields, 1, auth.sessionKey);
    setSdp(connect[0].fields, 2, auth.zoneId);
    setSdp(connect[0].fields, 7, auth.ip);
    await session.request(
      GAME_OP_CONNECT,
      GAME_OP_CONNECT_SC,
      encodeSdp(connect),
    );
    await sleep(options.roleDelay ?? 350);
    await session.request(
      GAME_OP_ROLE,
      GAME_OP_ROLE_SC,
      Buffer.from(GAME_TEMPLATES.roleInit, "base64"),
      0,
      2,
    );
    return session;
  } catch (error) {
    link.close();
    throw error;
  }
};

const closeSession = (session) => {
  if (session && typeof session.close === "function") session.close();
};

const gameProfile = async (session, roleId, zoneId) => {
  if (!(session instanceof GameSession))
    throw new MlbbError("pass a session from guestLogin()");
  const ids = parseTarget(roleId, zoneId);
  return session.profile(ids.roleId, ids.zoneId);
};

const gameStats = async (session, roleId, zoneId) => {
  if (!(session instanceof GameSession))
    throw new MlbbError("pass a session from guestLogin()");
  const ids = parseTarget(roleId, zoneId);
  return session.stats(ids.roleId, ids.zoneId);
};

const gameHistory = async (session, roleId, zoneId) => {
  if (!(session instanceof GameSession))
    throw new MlbbError("pass a session from guestLogin()");
  const ids = parseTarget(roleId, zoneId);
  return session.history(ids.roleId, ids.zoneId);
};

const accountNotFoundError = (roleId, zoneId) =>
  new MlbbError(
    `Akun MLBB ${roleId} (${zoneId}) tidak ditemukan di server Moonton. Pastikan Role ID dan Zone ID (Server) benar.`,
    { status: 404, code: "ACCOUNT_NOT_FOUND" },
  );

const isTimeoutError = (err) =>
  Boolean(
    err &&
    (err.status === 408 ||
      err.code === "ETIMEDOUT" ||
      /did not (respond|answer)/i.test(err.message || "")),
  );

const normalizeTargetArgs = (first, second, third = {}) => {
  const isTwoArgId = typeof second === "number" || typeof second === "string";
  return {
    isTwoArgId,
    zoneArg: isTwoArgId ? second : undefined,
    options: isTwoArgId ? third || {} : second || {},
  };
};

const playerStats = async (roleId, zoneId, options = {}) => {
  const { isTwoArgId, zoneArg, options: opts } = normalizeTargetArgs(
    roleId,
    zoneId,
    options,
  );
  const ids = isTwoArgId ? parseTarget(roleId, zoneArg) : parseTarget(roleId);
  const session = await guestLogin(opts);
  try {
    let stats;
    try {
      stats = await session.stats(ids.roleId, ids.zoneId, { retries: 0 });
    } catch (err) {
      if (isTimeoutError(err))
        throw accountNotFoundError(ids.roleId, ids.zoneId);
      throw err;
    }
    if (
      !stats ||
      (!stats.name && stats.totalMatches === 0 && !stats.profile?.name)
    ) {
      throw accountNotFoundError(ids.roleId, ids.zoneId);
    }
    if (opts.enrich !== false) {
      await enrichGameStats(stats, opts).catch(() => {});
    }
    return stats;
  } finally {
    session.close();
  }
};

const fullStats = async (roleId, zoneId, options = {}) => {
  const { isTwoArgId, zoneArg, options: opts } = normalizeTargetArgs(
    roleId,
    zoneId,
    options,
  );
  const ids = isTwoArgId ? parseTarget(roleId, zoneArg) : parseTarget(roleId);
  const session = await guestLogin(opts);
  try {
    let profile;
    try {
      profile = await session.profile(ids.roleId, ids.zoneId, { retries: 0 });
    } catch (err) {
      if (isTimeoutError(err))
        throw accountNotFoundError(ids.roleId, ids.zoneId);
      throw err;
    }
    if (!profile || (!profile.name && !profile.level)) {
      throw accountNotFoundError(ids.roleId, ids.zoneId);
    }
    const stats = await session.stats(ids.roleId, ids.zoneId);
    const history = await session
      .history(ids.roleId, ids.zoneId)
      .catch(() => []);
    const out = { found: true, status: "ok", profile, stats, history };
    if (opts.enrich !== false) {
      await Promise.all([
        enrichGameStats(stats, opts).catch(() => {}),
        enrichProfileBadges(profile, opts).catch(() => {}),
      ]);
    }
    if (opts.withSkins) {
      out.skins = await resolvePlayerSkins(profile, opts);
    }
    return out;
  } finally {
    session.close();
  }
};

/**
 * Stalk profil, statistik karier, koleksi, dan riwayat pemain Mobile Legends: Bang Bang
 * Mendukung format: stalk('8961254 (2201)'), stalk(8961254, 2201), atau stalk({ roleId, zoneId })
 * @param {string|number|Object} target
 * @param {number|string|Object} [zoneIdOrOptions]
 * @param {Object} [maybeOptions]
 * @returns {Promise<Object>}
 */
const stalk = async (target, zoneIdOrOptions, maybeOptions = {}) => {
  const { isTwoArgId, zoneArg, options } = normalizeTargetArgs(
    target,
    zoneIdOrOptions,
    maybeOptions,
  );
  const ids = isTwoArgId ? parseTarget(target, zoneArg) : parseTarget(target);

  const result = {
    found: false,
    status: "error",
    message: null,
    roleId: ids.roleId,
    zoneId: ids.zoneId,
    profile: null,
    stats: null,
    history: null,
    errors: {},
  };

  const capture = async (key, task) => {
    try {
      result[key] = await task();
      return null;
    } catch (error) {
      result.errors[key] = error.message;
      return error;
    }
  };

  let game = null;
  let loggedIn = false;
  try {
    game = await guestLogin(options);
    loggedIn = true;

    const profileErr = await capture("profile", () =>
      game.profile(ids.roleId, ids.zoneId, { retries: 0 }),
    );

    if (profileErr && isTimeoutError(profileErr)) {
      // Short-circuit: coba 1 kali fallback ke stats tanpa retry panjang.
      // Server Moonton diam-diam membuang (silent drop) request untuk akun yang tidak ada.
      const fallbackTimeout = Math.min(game.queryTimeout, 2500);
      const statsErr = await capture("stats", () =>
        game.stats(ids.roleId, ids.zoneId, {
          retries: 0,
          timeout: fallbackTimeout,
        }),
      );

      if (statsErr && isTimeoutError(statsErr)) {
        result.found = false;
        result.status = "not_found";
        result.message = `Akun MLBB ${ids.roleId} (${ids.zoneId}) tidak ditemukan di server Moonton. Pastikan Role ID dan Zone ID (Server) benar.`;
        result.errors.profile =
          "Akun tidak ditemukan (tidak ada respons dari server Moonton)";
        result.errors.stats =
          "Akun tidak ditemukan (tidak ada respons dari server Moonton)";
        return result;
      }

      if (result.stats && result.stats.profile && result.stats.profile.name) {
        result.profile = result.stats.profile;
        delete result.errors.profile;
      }
      await capture("history", () =>
        game.history(ids.roleId, ids.zoneId, { retries: 0 }),
      );
    } else {
      await capture("stats", () =>
        game.stats(ids.roleId, ids.zoneId, { retries: 1 }),
      );
      await capture("history", () =>
        game.history(ids.roleId, ids.zoneId, { retries: 0 }),
      );
    }
  } catch (error) {
    result.status = "error";
    result.message = error.message;
    for (const key of ["profile", "stats", "history"]) {
      if (!result.errors[key]) result.errors[key] = error.message;
    }
  } finally {
    if (game) game.close();
  }

  const hasValidProfile = Boolean(
    result.profile && (result.profile.name || result.profile.level > 0),
  );
  const hasValidStats = Boolean(
    result.stats && (result.stats.name || result.stats.totalMatches > 0),
  );

  if (hasValidProfile || hasValidStats) {
    result.found = true;
    result.status = "ok";
    result.message = null;
  } else if (loggedIn) {
    result.found = false;
    result.status = "not_found";
    result.message = `Akun MLBB ${ids.roleId} (${ids.zoneId}) tidak ditemukan di server Moonton. Pastikan Role ID dan Zone ID (Server) benar.`;
  }

  if (result.found && options.enrich !== false) {
    await Promise.all([
      result.stats
        ? enrichGameStats(result.stats, options).catch(() => {})
        : null,
      result.profile
        ? enrichProfileBadges(result.profile, options).catch(() => {})
        : null,
    ]);
  }

  const wantCard = Boolean(options.withCard || options.withPoster);

  if (result.found && (options.withSkins || wantCard) && result.profile) {
    const skinOpts = wantCard ? { ...options, limit: undefined } : options;
    await capture("skins", () => resolvePlayerSkins(result.profile, skinOpts));
  }

  if (result.found && wantCard && result.profile && result.skins) {
    const cardOpts = {
      ...options,
      ...(options.cardLimit !== undefined ? { limit: options.cardLimit } : {}),
    };
    await capture("poster", () => renderMlbbPoster(result, cardOpts));
  }

  return result;
};

// =========================================================================
// SKIN METADATA & IMAGE RESOLVER (Moonton GMS + MLBBDex Official Artwork)
// =========================================================================

const GMS_HERO_LIST_URL =
  "https://api.gms.moontontech.com/api/gms/source/2669606/2756564";
const MLBBDEX_BASE = "https://mlbbdex.com";
const PROJECT_ROOT = process.cwd();
const SKIN_CATALOG_CACHE_FILE = path.join(
  PROJECT_ROOT,
  ".cache",
  "mlbb-skin-catalog.json",
);
const SKIN_CATALOG_TTL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_SKIN_DOWNLOAD_DIR = path.join(PROJECT_ROOT, "downloads", "mlbb");
const SKIN_HTTP_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36",
  Accept: "application/json, text/plain, */*",
};

const RARITY_WEIGHT = {
  legend: 6,
  supreme: 6,
  grand: 5,
  exquisite: 4,
  prime: 4,
  deluxe: 3,
  fine: 3,
  exceptional: 2,
  uncommon: 2,
  painted: 1.5,
  common: 1,
};

const RARITY_ALIASES = {
  legend: ["legend", "supreme"],
  supreme: ["supreme", "legend"],
  collector: ["collector", "exquisite"],
  exquisite: ["exquisite", "collector", "luckybox"],
  epic: ["epic", "deluxe"],
  deluxe: ["deluxe", "epic"],
  special: ["special", "exceptional"],
  exceptional: ["exceptional", "special"],
  elite: ["elite", "common"],
};

const SERIES_RULES = [
  ["KOF", [/^kof$/i], "Grand", true],
  ["Naruto", [/^naruto/i], "Grand", true],
  ["Attack on Titan", [/attack on titan/i, /^aot$/i], "Grand", true],
  ["Transformers", [/transformers/i], "Grand", true],
  ["Sanrio", [/sanrio/i, /hello kitty/i], "Grand", true],
  ["Jujutsu Kaisen", [/jujutsu kaisen/i, /^jjk$/i], "Grand", true],
  ["Hunter x Hunter", [/hunter\s*[x×]\s*hunter/i, /^hxh$/i], "Grand", true],
  ["Saint Seiya", [/saint seiya/i], "Grand", true],
  ["Star Wars", [/star wars/i], "Grand", true],
  ["Ducati", [/ducati/i], "Grand", true],
  ["Kung Fu Panda", [/kung fu panda/i], "Grand", true],
  ["SpongeBob", [/spongebob/i], "Deluxe", true],
  ["Neymar", [/neymar/i], "Grand", true],
  ["Pacquiao", [/pacquiao/i], "Deluxe", true],
  ["Legend", [/^legend$/i, /legend\s+nexus/i], "Supreme"],
  ["Nexus Sea", [/nexus sea/i], "Grand"],
  ["The Aspirants", [/aspirants/i], "Grand"],
  ["M-Series", [/^prime$/i, /^fmvp$/i], "Grand"],
  ["M-Series", [/^m[1-9]$/i, /^champion$/i, /^m-world$/i], "Deluxe"],
  ["The Exorcists", [/exorcist/i], "Grand"],
  ["Double 11", [/double\s*11/i, /^11\.11$/i], "Grand"],
  ["ABYSS", [/^abyss$/i], "Grand"],
  ["Dawning Stars", [/dawning stars/i], "Grand"],
  ["Neobeast", [/neobeast/i], "Grand"],
  ["Kishin Densetsu", [/kishin/i], "Grand"],
  ["Metro Zero", [/metro zero/i], "Grand"],
  ["Mistbenders", [/mistbenders/i], "Grand"],
  ["Zenith", [/zenith/i], "Grand"],
  ["Soul Vessels", [/soul vessels/i], "Grand"],
  ["SEASONS", [/^seasons$/i], "Grand"],
  ["Collector Titans", [/collector titans/i], "Exquisite"],
  ["Collector", [/^collector(\s+\d+\w*)?$/i], "Exquisite"],
  ["Luckybox", [/luckybox/i], "Exquisite"],
  ["Annual StarLight", [/annual starlight/i], "Exquisite"],
  ["Clouds", [/^clouds$/i], "Exquisite"],
  ["Zodiac", [/^zodiac$/i], "Deluxe"],
  ["Lightborn", [/lightborn/i], "Deluxe"],
  ["S.A.B.E.R.", [/s\.?a\.?b\.?e\.?r\.?/i], "Deluxe"],
  ["V.E.N.O.M.", [/v\.?e\.?n\.?o\.?m\.?/i], "Deluxe"],
  ["Dragon Tamer", [/dragon tamer/i], "Deluxe"],
  ["Blazing Bounties", [/blazing bounties/i], "Deluxe"],
  ["S.T.U.N.", [/s\.?t\.?u\.?n\.?/i], "Deluxe"],
  ["ALLSTAR", [/allstar/i, /^atomic$/i, /^sparkle$/i], "Deluxe"],
  ["StarLight", [/^starlight$/i], "Exceptional"],
  ["MPL", [/^mpl$/i], "Exceptional"],
  ["Epic", [/^epic$/i], "Deluxe", false, false],
  ["Special", [/^special$/i], "Exceptional", false, false],
  ["Elite", [/^elite$/i], "Common", false, false],
].map(([name, match, inferredRarity, isCollab = false, isRare = true]) => ({
  name,
  match,
  isCollab,
  isRare,
  inferredRarity,
}));

const SERIES_ALIASES = {
  aot: ["attack on titan"],
  jjk: ["jujutsu kaisen"],
  hxh: ["hunter x hunter", "hunter×hunter"],
  mseries: [
    "m-series",
    "prime",
    "champion",
    "m-world",
    "m1",
    "m2",
    "m3",
    "m4",
    "m5",
    "m6",
  ],
  "m-series": [
    "m-series",
    "prime",
    "champion",
    "m-world",
    "m1",
    "m2",
    "m3",
    "m4",
    "m5",
    "m6",
  ],
  aspirants: ["the aspirants"],
  exorcist: ["the exorcists"],
  exorcists: ["the exorcists"],
  11.11: ["double 11"],
  1111: ["double 11"],
  naruto: ["naruto", "naruto shippuden"],
  starlight: ["starlight", "annual starlight"],
  neobeast: ["neobeast", "neobeast 2"],
  saber: ["s.a.b.e.r."],
  venom: ["v.e.n.o.m."],
  stun: ["s.t.u.n."],
};

const classifySkinSeries = (label) => {
  if (!label || typeof label !== "string") {
    return { name: null, isCollab: false, isRare: false, inferredRarity: null };
  }
  const clean = label.trim();
  for (const rule of SERIES_RULES) {
    if (rule.match.some((re) => re.test(clean))) {
      return {
        name: rule.name,
        isCollab: rule.isCollab,
        isRare: rule.isRare,
        inferredRarity: rule.inferredRarity,
      };
    }
  }
  return { name: clean, isCollab: false, isRare: false, inferredRarity: null };
};

const formatIdr = (amount) =>
  `Rp ${Math.round(amount).toLocaleString("id-ID")}`;

const estimateSkinDiamonds = (skin) => {
  if (!skin || skin.isTrial)
    return { diamonds: 0, magicCore: 0, source: "trial" };

  const rarityLower = String(skin.rarity || "").toLowerCase();
  const labelLower = String(skin.label || "").toLowerCase();
  const isClassicDefault =
    !skin.isPainted &&
    !rarityLower &&
    !labelLower &&
    skin.catalogId &&
    /^[0-9]+1$/.test(String(skin.catalogId)) &&
    String(skin.catalogId).length <= 4;
  if (isClassicDefault) return { diamonds: 0, magicCore: 0, source: "default" };

  if (skin.price && typeof skin.price === "object") {
    const mc = Number(skin.price.mc);
    if (Number.isFinite(mc) && mc > 0) {
      return { diamonds: mc * 50, magicCore: mc, source: "catalog_mc" };
    }
    const dm = Number(skin.price.dm);
    if (Number.isFinite(dm) && dm > 0 && !skin.price.bp) {
      return { diamonds: dm, magicCore: 0, source: "catalog_dm" };
    }
  }

  if (
    rarityLower === "supreme" ||
    rarityLower === "legend" ||
    labelLower === "legend"
  ) {
    return { diamonds: 10000, magicCore: 200, source: "tier_legend" };
  }
  if (rarityLower === "grand") {
    if (labelLower === "prime")
      return { diamonds: 4000, magicCore: 0, source: "tier_grand_prime" };
    return { diamonds: 4500, magicCore: 0, source: "tier_grand" };
  }
  if (rarityLower === "exquisite") {
    if (labelLower === "annual starlight")
      return { diamonds: 3000, magicCore: 0, source: "tier_exquisite_asl" };
    return { diamonds: 3500, magicCore: 0, source: "tier_exquisite" };
  }
  if (rarityLower === "deluxe") {
    if (labelLower === "zodiac")
      return { diamonds: 1500, magicCore: 0, source: "tier_deluxe_zodiac" };
    if (labelLower === "lightborn")
      return { diamonds: 1089, magicCore: 0, source: "tier_deluxe_lightborn" };
    return { diamonds: 899, magicCore: 0, source: "tier_deluxe" };
  }
  if (rarityLower === "exceptional") {
    if (labelLower === "starlight")
      return { diamonds: 300, magicCore: 0, source: "tier_starlight" };
    return { diamonds: 749, magicCore: 0, source: "tier_exceptional" };
  }
  if (rarityLower === "painted" || skin.isPainted) {
    return { diamonds: 188, magicCore: 0, source: "tier_painted" };
  }
  if (rarityLower === "common") {
    if (/^s\d{1,2}$/i.test(labelLower))
      return { diamonds: 0, magicCore: 0, source: "season_free" };
    if (labelLower === "elite")
      return { diamonds: 599, magicCore: 0, source: "tier_elite" };
    return { diamonds: 269, magicCore: 0, source: "tier_common" };
  }

  return { diamonds: 350, magicCore: 0, source: "tier_fallback" };
};

const analyzeSkinCollection = (allSkins, profile = null) => {
  const permanent = allSkins.filter((s) => !s.isTrial);
  const trials = allSkins.filter((s) => s.isTrial);
  const painted = permanent.filter((s) => s.isPainted);
  const resolved = permanent.filter((s) => s.name);

  const byRarity = {};
  const tierTotals = {};
  const collabMap = new Map();
  const rareMap = new Map();
  const seriesMap = new Map();

  let totalDiamonds = 0;
  let totalMagicCore = 0;

  for (const s of permanent) {
    const tierKey = s.isPainted
      ? "Painted"
      : s.rarity || (s.name ? "Common" : "Unresolved");
    byRarity[tierKey] = (byRarity[tierKey] || 0) + 1;

    const dm = s.estimatedDiamonds || 0;
    const mc = s.estimatedMagicCore || 0;
    totalDiamonds += dm;
    totalMagicCore += mc;

    if (!tierTotals[tierKey]) {
      tierTotals[tierKey] = { tier: tierKey, count: 0, totalDiamonds: 0 };
    }
    tierTotals[tierKey].count += 1;
    tierTotals[tierKey].totalDiamonds += dm;

    const seriesName = s.series || s.label;
    if (seriesName && !s.isPainted) {
      seriesMap.set(seriesName, (seriesMap.get(seriesName) || 0) + 1);
      if (s.isCollab) {
        if (!collabMap.has(seriesName)) collabMap.set(seriesName, []);
        collabMap.get(seriesName).push({
          skinId: s.skinId,
          heroName: s.heroName,
          name: s.name,
          rarity: s.rarity,
          image: s.image,
        });
      }
      if (s.isRareSeries) {
        if (!rareMap.has(seriesName))
          rareMap.set(seriesName, {
            name: seriesName,
            count: 0,
            isCollab: s.isCollab,
          });
        rareMap.get(seriesName).count += 1;
      }
    }
  }

  const collabSeries = Array.from(collabMap.entries())
    .map(([name, list]) => ({ name, count: list.length, skins: list }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const rareSeries = Array.from(rareMap.values()).sort((a, b) => {
    if (a.name === "Legend") return -1;
    if (b.name === "Legend") return 1;
    if (a.isCollab !== b.isCollab) return a.isCollab ? -1 : 1;
    return b.count - a.count || a.name.localeCompare(b.name);
  });

  const bySeries = Array.from(seriesMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const tierOrder = [
    "Supreme",
    "Grand",
    "Exquisite",
    "Deluxe",
    "Exceptional",
    "Painted",
    "Common",
    "Unresolved",
  ];
  const breakdownByTier = Object.values(tierTotals).sort(
    (a, b) =>
      (tierOrder.indexOf(a.tier) === -1 ? 99 : tierOrder.indexOf(a.tier)) -
      (tierOrder.indexOf(b.tier) === -1 ? 99 : tierOrder.indexOf(b.tier)),
  );

  const topupMin = totalDiamonds * 250;
  const topupMax = totalDiamonds * 300;

  return {
    counts: {
      totalRecords: allSkins.length,
      permanent: permanent.length,
      trial: trials.length,
      painted: painted.length,
      resolved: resolved.length,
      unresolved: permanent.length - resolved.length,
    },
    byRarity,
    collab: {
      total: collabSeries.reduce((acc, s) => acc + s.count, 0),
      seriesCount: collabSeries.length,
      series: collabSeries,
    },
    rareSeries: {
      total: rareSeries.reduce((acc, s) => acc + s.count, 0),
      series: rareSeries,
    },
    bySeries,
    valuation: {
      estimatedDiamonds: totalDiamonds,
      magicCoreCount: totalMagicCore,
      collectorPoints: profile?.collection?.points || null,
      collectorTier: profile?.collection?.tier?.fullNameId || null,
      topupValueIdr: {
        min: topupMin,
        max: topupMax,
        formatted: `${formatIdr(topupMin)} - ${formatIdr(topupMax)}`,
      },
      breakdownByTier,
      note: "Estimasi otomatis dari tier & harga katalog skin permanen (trial skin & skin default/gratis tidak dihitung)",
    },
  };
};

const normalizeHeroKey = (name) =>
  String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const decodeSkinId = (skinId) => {
  const id = Number(skinId);
  if (!Number.isSafeInteger(id) || id <= 0) return null;

  if (id >= 60000000 && id < 70000000) {
    const baseSkinId = Math.floor((id - 60000000) / 10);
    const variant = (id - 60000000) % 10;
    const base = decodeSkinId(baseSkinId);
    if (base) {
      return { ...base, skinId: id, baseSkinId, isPainted: true, variant };
    }
  }

  if (id >= 600000 && id < 700000) {
    const baseSkinId = Math.floor((id - 600000) / 10);
    const variant = (id - 600000) % 10;
    const base = decodeSkinId(baseSkinId);
    if (base) {
      return { ...base, skinId: id, baseSkinId, isPainted: true, variant };
    }
  }

  if (id >= 100000 && id < 600000) {
    const rem = id - 100000;
    return {
      skinId: id,
      heroId: Math.floor(rem / 100),
      skinIndex: rem % 100,
      catalogId: String(id),
      isPainted: false,
      variant: null,
    };
  }

  if (id >= 1000 && id < 10000) {
    const rem = id - 1000;
    return {
      skinId: id,
      heroId: Math.floor(rem / 10),
      skinIndex: rem % 10,
      catalogId: String(rem).padStart(3, "0"),
      isPainted: false,
      variant: null,
    };
  }

  return {
    skinId: id,
    heroId: null,
    skinIndex: null,
    catalogId: String(id),
    isPainted: false,
    variant: null,
  };
};

const EQUIPMENT_CATALOG_URL =
  "https://arena.rone.dev/api/academy/equipment?size=500";
const WIKI_API_URL = "https://mobile-legends.fandom.com/api.php";

const COLLECTOR_EMBLEM_FILES = {
  amateurcollector: "File:Amateur Collector.png",
  juniorcollector: "File:Junior Collector.png",
  seniorcollector: "File:Seasoned Collector.png",
  seasonedcollector: "File:Seasoned Collector.png",
  expertcollector: "File:Expert Collector.png",
  renownedcollector: "File:Renowned Collector.png",
  exaltedcollector: "File:Exalted Collector.png",
  megacollector: "File:Mega Collector.png",
  worldcollector: "File:World Collector.png",
};

const RANK_EMBLEM_FILES = {
  warrior: "File:Warrior.png",
  elite: "File:Elite.png",
  master: "File:Master.png",
  grandmaster: "File:Grandmaster.png",
  epic: "File:Epic.png",
  legend: "File:Legend.png",
  mythic: "File:Mythic.png",
  mythicalhonor: "File:Mythical Honor.png",
  mythicalglory: "File:Mythical Glory.png",
  mythicalimmortal: "File:Mythical Immortal.png",
  gloriousmythic: "File:Mythical Immortal.png",
};

const AVATAR_BORDER_FILES = {
  celestial: "File:Celestial Level Avatar Border.png",
  legend: "File:Legend Avatar Border.png",
};

const ROLE_EMBLEM_DEFS = [
  ["tank", "Tank", "Tank"],
  ["fighter", "Fighter", "Fighter"],
  ["assassin", "Assassin", "Assassin"],
  ["mage", "Mage", "Mage"],
  ["marksman", "Marksman", "MM"],
  ["support", "Support", "Support"],
].map(([key, name, shortName]) => ({
  key,
  name,
  shortName,
  icon: `${MLBBDEX_BASE}/visuels/emblemes/${key}-emblem.webp`,
}));

const SPARKIES_TAGS_TREE_URL =
  "https://api.github.com/repos/Sparkies01/Tags/git/trees/main?recursive=1";
const SPARKIES_TAGS_RAW_BASE =
  "https://raw.githubusercontent.com/Sparkies01/Tags/main/images/";

// Direct raw CDN fallback for newest 2025/2026 in-game tags not yet uploaded to Fandom Wiki
const DIRECT_INGAME_TAG_FALLBACKS = [
  "M7.png",
  "SpongeBob SquarePants.png",
  "Collector 10th.png",
  "Valentine Gold.png",
  "Legend Nexus Sea.png",
  "ALLSTAR 2026.png",
  "Special 10th.png",
  "Epic 10th.png",
];

const BADGE_KEY_ALIASES = {
  nexussea: ["1111nexusseanew", "nexussea"],
  legendnexussea: ["legendnexussea", "1111nexusseanew", "nexussea", "legend"],
  double11: ["double11", "1111", "1111nexusseanew"],
  naruto: ["narutoshippuden", "narutoshippuden2"],
  narutoshippuden: ["narutoshippuden", "narutoshippuden2"],
  spongebob: ["spongebobsquarepants", "spongebob"],
  spongebobsquarepants: ["spongebobsquarepants", "spongebob"],
  m7: ["m7"],
  collector10th: ["collector10th", "10thanniversarycollector", "collector"],
  special10th: ["special10th", "10thanniversaryspecial", "special"],
  epic10th: ["epic10th", "epic"],
  valentine2026: ["valentinegold", "valentine"],
  lunarfestival: ["chinesenewyear", "lunarfest"],
  seasons: ["eternalseasons", "seasons"],
  neobeast: ["neobeasts", "neobeast2"],
  neobeast2: ["neobeast2", "neobeasts"],
  hunterxhunter: ["hunterxhunter"],
  pacquiao: ["pacquiaolicensed", "mannypacquiao"],
  neymar: ["neymarjr"],
  fmvp: ["finalsmvp", "fmvp"],
  pace: ["paceunfinished"],
  as: ["allstar", "as"],
  annualstarlight: ["annualstarlight", "starlightgold"],
  starlight: ["starlight"],
  aspirants: ["theaspirants", "aspirantspurple", "aspirantsblack"],
  exorcist: ["theexorcists", "exorcists"],
  exorcists: ["theexorcists", "exorcists"],
  collectortitans: ["collectortitans", "collector"],
  goldenmonth: ["goldenmonthblue", "goldenmonthgreen"],
};

const normalizeBadgeKey = (text) =>
  String(text || "")
    .toLowerCase()
    .replace(/×/g, "x")
    .replace(/^file:/i, "")
    .replace(/\s*skin\s*tag/gi, "")
    .replace(/\.(png|webp|jpe?g)$/i, "")
    .replace(/[^a-z0-9]/g, "");

let _skinCatalogCache = null;

const loadSkinCatalogCache = () => {
  if (_skinCatalogCache) return _skinCatalogCache;
  try {
    if (fs.existsSync(SKIN_CATALOG_CACHE_FILE)) {
      const parsed = JSON.parse(
        fs.readFileSync(SKIN_CATALOG_CACHE_FILE, "utf8"),
      );
      if (parsed && typeof parsed === "object") {
        _skinCatalogCache = {
          heroMapUpdatedAt: parsed.heroMapUpdatedAt || 0,
          heroMap: parsed.heroMap || {},
          equipmentMapUpdatedAt: parsed.equipmentMapUpdatedAt || 0,
          equipmentMap: parsed.equipmentMap || {},
          badgeMapUpdatedAt: parsed.badgeMapUpdatedAt || 0,
          badgeMap: parsed.badgeMap || {},
          collectorEmblems: parsed.collectorEmblems || {},
          rankEmblems: parsed.rankEmblems || {},
          avatarBorders: parsed.avatarBorders || {},
          heroes: parsed.heroes || {},
        };
        return _skinCatalogCache;
      }
    }
  } catch (_) {}
  _skinCatalogCache = {
    heroMapUpdatedAt: 0,
    heroMap: {},
    equipmentMapUpdatedAt: 0,
    equipmentMap: {},
    badgeMapUpdatedAt: 0,
    badgeMap: {},
    collectorEmblems: {},
    rankEmblems: {},
    avatarBorders: {},
    heroes: {},
  };
  return _skinCatalogCache;
};

const getSkinBadgeMap = async (options = {}) => {
  const cache = loadSkinCatalogCache();
  const now = Date.now();
  const forceRefresh = Boolean(options.forceRefresh);

  if (
    !forceRefresh &&
    Object.keys(cache.badgeMap).length >= 50 &&
    Boolean(cache.badgeMap?.m7) &&
    Boolean(cache.badgeMap?.spongebobsquarepants) &&
    Object.keys(cache.collectorEmblems).length >= 6 &&
    Object.keys(cache.rankEmblems || {}).length >= 8 &&
    Object.keys(cache.avatarBorders || {}).length >= 2 &&
    now - cache.badgeMapUpdatedAt < SKIN_CATALOG_TTL_MS
  ) {
    return {
      badges: cache.badgeMap,
      collectorEmblems: cache.collectorEmblems,
      rankEmblems: cache.rankEmblems || {},
      avatarBorders: cache.avatarBorders || {},
    };
  }

  const timeoutMs = options.httpTimeout || 12000;
  try {
    const titles = new Set([
      ...Object.values(COLLECTOR_EMBLEM_FILES),
      ...Object.values(RANK_EMBLEM_FILES),
      ...Object.values(AVATAR_BORDER_FILES),
      "File:S18 Skin Tag.png",
      "File:11.11 Nexus Sea Skin Tag (New).png",
      "File:Nexus Sea Skin Tag.png",
      "File:Collector Titans Skin Tag.png",
      "File:10th Anniversary Collector Skin Tag.png",
      "File:10th Anniversary Special Skin Tag.png",
      "File:M7 Skin Tag.png",
      "File:SpongeBob Skin Tag.png",
    ]);

    const sparkiesPromise = fetchJsonWithTimeout(
      SPARKIES_TAGS_TREE_URL,
      { headers: { "User-Agent": "OmnifyLabs/1.0" } },
      timeoutMs,
    ).catch(() => null);

    for (let offset = 0; offset < 250; offset += 50) {
      const searchUrl = `${WIKI_API_URL}?action=query&list=search&srsearch=${encodeURIComponent('"Skin Tag"')}&srnamespace=6&srlimit=50&sroffset=${offset}&format=json`;
      const j = await fetchJsonWithTimeout(
        searchUrl,
        { headers: SKIN_HTTP_HEADERS },
        timeoutMs,
      );
      const hits = j?.query?.search || [];
      for (const h of hits) {
        if (/skin tag/i.test(h.title) && !/\(mcgg\)/i.test(h.title)) {
          titles.add(h.title);
        }
      }
      if (hits.length < 50) break;
    }

    const titleList = Array.from(titles);
    const badgeMap = {};
    const collectorEmblems = {};
    const rankEmblems = {};
    const avatarBorders = {};
    const mapTitleKeys = (obj) => {
      const m = new Map();
      for (const [k, t] of Object.entries(obj)) {
        if (!m.has(t)) m.set(t, []);
        m.get(t).push(k);
      }
      return m;
    };
    const emblemTitleToKeys = mapTitleKeys(COLLECTOR_EMBLEM_FILES);
    const rankTitleToKeys = mapTitleKeys(RANK_EMBLEM_FILES);
    const borderTitleToKeys = mapTitleKeys(AVATAR_BORDER_FILES);

    for (let i = 0; i < titleList.length; i += 50) {
      const batch = titleList.slice(i, i + 50).join("|");
      const infoUrl = `${WIKI_API_URL}?action=query&titles=${encodeURIComponent(batch)}&prop=imageinfo&iiprop=url|size&format=json`;
      const j = await fetchJsonWithTimeout(
        infoUrl,
        { headers: SKIN_HTTP_HEADERS },
        timeoutMs,
      );
      for (const page of Object.values(j?.query?.pages || {})) {
        const info = page?.imageinfo?.[0];
        if (!info || !info.url) continue;
        const cleanUrl = info.url.split("/revision/")[0];
        const title = page.title;
        const assetMeta = {
          file: title,
          url: cleanUrl,
          width: info.width || null,
          height: info.height || null,
        };
        if (emblemTitleToKeys.has(title)) {
          for (const k of emblemTitleToKeys.get(title)) {
            collectorEmblems[k] = assetMeta;
          }
          continue;
        }
        if (rankTitleToKeys.has(title)) {
          for (const k of rankTitleToKeys.get(title)) {
            rankEmblems[k] = assetMeta;
          }
          continue;
        }
        if (borderTitleToKeys.has(title)) {
          for (const k of borderTitleToKeys.get(title)) {
            avatarBorders[k] = assetMeta;
          }
          continue;
        }
        const key = normalizeBadgeKey(title);
        if (!key) continue;
        const displayLabel = title
          .replace(/^File:/i, "")
          .replace(/\s*Skin Tag/i, "")
          .replace(/\.(png|webp|jpe?g)$/i, "")
          .trim();
        if (
          !badgeMap[key] ||
          (!/\(1\)|unfinished/i.test(title) &&
            /\(1\)|unfinished/i.test(badgeMap[key].file))
        ) {
          badgeMap[key] = {
            name: displayLabel,
            ...assetMeta,
          };
        }
      }
    }

    // Merge official extracted in-game skin tags from Sparkies01/Tags (covers M7, SpongeBob, Valentine Gold, Collector 10th, etc.)
    const sparkiesTree = await sparkiesPromise;
    const sparkiesFiles = Array.isArray(sparkiesTree?.tree)
      ? sparkiesTree.tree
          .map((item) => item?.path || "")
          .filter((p) => p.startsWith("images/") && /\.png$/i.test(p))
          .map((p) => p.slice("images/".length))
      : DIRECT_INGAME_TAG_FALLBACKS;

    for (const fileName of sparkiesFiles) {
      const key = normalizeBadgeKey(fileName);
      if (!key) continue;
      if (!badgeMap[key] || /unfinished/i.test(badgeMap[key].file || "")) {
        badgeMap[key] = {
          name: fileName.replace(/\.png$/i, "").trim(),
          file: `Sparkies01/Tags:${fileName}`,
          url: `${SPARKIES_TAGS_RAW_BASE}${encodeURIComponent(fileName)}`,
          width: null,
          height: null,
        };
      }
    }

    if (Object.keys(badgeMap).length > 0) {
      cache.badgeMap = badgeMap;
      cache.collectorEmblems = collectorEmblems;
      cache.rankEmblems = rankEmblems;
      cache.avatarBorders = avatarBorders;
      cache.badgeMapUpdatedAt = now;
      saveSkinCatalogCache(cache);
      return {
        badges: badgeMap,
        collectorEmblems,
        rankEmblems,
        avatarBorders,
      };
    }
  } catch (_) {}

  return {
    badges: cache.badgeMap || {},
    collectorEmblems: cache.collectorEmblems || {},
    rankEmblems: cache.rankEmblems || {},
    avatarBorders: cache.avatarBorders || {},
  };
};

const resolveSkinBadge = (label, rarity, badgeData) => {
  const badges = badgeData?.badges || badgeData || {};
  if (!badges || Object.keys(badges).length === 0) return null;

  const tryKeys = [];
  const rarityLower = String(rarity || "").toLowerCase();
  if (label && typeof label === "string") {
    const norm = normalizeBadgeKey(label);
    if (norm) {
      if (norm.startsWith("valentine") && rarityLower === "exquisite") {
        tryKeys.push("valentinegold");
      }
      if (BADGE_KEY_ALIASES[norm]) tryKeys.push(...BADGE_KEY_ALIASES[norm]);
      tryKeys.push(norm);
    }
  }
  if (!label && rarityLower === "supreme") {
    tryKeys.push("legend");
  }

  for (const key of tryKeys) {
    if (badges[key]) return badges[key];
  }

  // Fallback partial match on label (e.g. "10th Anniversary Collector")
  if (label && typeof label === "string") {
    const norm = normalizeBadgeKey(label);
    if (norm.length >= 4) {
      for (const [k, v] of Object.entries(badges)) {
        if (k.includes(norm) || norm.includes(k)) return v;
      }
    }
  }
  return null;
};

const attachProfileVisualBadges = (profile, badgeData = {}) => {
  if (!profile) return profile;
  const {
    collectorEmblems = {},
    rankEmblems = {},
    avatarBorders = {},
  } = badgeData;

  if (profile.collection) {
    const attachEmblem = (tier) => {
      if (!tier || !tier.name) return;
      const key = normalizeHeroKey(tier.name);
      const emb = collectorEmblems[key] || null;
      if (emb) tier.badgeUrl = emb.url;
    };
    attachEmblem(profile.collection.tier);
    attachEmblem(profile.collection.skinTier);
  }

  const attachRankEmblem = (rankObj) => {
    if (!rankObj || !rankObj.name) return;
    const key = normalizeHeroKey(rankObj.name);
    const emb = rankEmblems[key] || null;
    if (emb) rankObj.badgeUrl = emb.url;
  };
  attachRankEmblem(profile.rank);
  attachRankEmblem(profile.highestRank);

  const isCelestialTier =
    Number(profile.level || 0) >= 100 ||
    Number(profile.highestMythicStars || 0) >= 25 ||
    Number(profile.collection?.level || 0) >= 26;
  const chosenBorder = isCelestialTier
    ? avatarBorders.celestial || avatarBorders.legend || null
    : avatarBorders.legend || avatarBorders.celestial || null;
  if (chosenBorder?.url) {
    profile.avatarBorderUrl = chosenBorder.url;
    if (profile.avatar && typeof profile.avatar === "object") {
      profile.avatar.borderUrl = chosenBorder.url;
      profile.avatar.borderStyle = isCelestialTier ? "celestial" : "legend";
    }
  }
  return profile;
};

const enrichProfileBadges = async (profile, options = {}) => {
  if (!profile) return profile;
  const badgeData = await getSkinBadgeMap(options).catch(() => ({
    collectorEmblems: {},
    rankEmblems: {},
    avatarBorders: {},
  }));
  return attachProfileVisualBadges(profile, badgeData);
};

const unwrapWsrvUrl = (url) => {
  if (!url || typeof url !== "string") return null;
  try {
    if (url.includes("wsrv.nl/?")) {
      const u = new URL(url);
      const inner = u.searchParams.get("url");
      if (inner) return inner;
    }
  } catch (_) {}
  return url;
};

const getEquipmentMap = async (options = {}) => {
  const cache = loadSkinCatalogCache();
  const now = Date.now();
  const forceRefresh = Boolean(options.forceRefresh);

  if (
    !forceRefresh &&
    Object.keys(cache.equipmentMap).length >= 80 &&
    now - cache.equipmentMapUpdatedAt < SKIN_CATALOG_TTL_MS
  ) {
    return cache.equipmentMap;
  }

  try {
    const json = await fetchJsonWithTimeout(
      EQUIPMENT_CATALOG_URL,
      { headers: SKIN_HTTP_HEADERS },
      options.httpTimeout || 12000,
    );
    const equipmentMap = {};
    for (const rec of json?.data?.records || []) {
      const d = rec?.data || {};
      const id = Number(d.equipid);
      if (!id || !d.equipname) continue;
      equipmentMap[String(id)] = {
        id,
        name: String(d.equipname).trim(),
        icon: unwrapWsrvUrl(d.equipicon),
      };
    }
    if (Object.keys(equipmentMap).length > 0) {
      cache.equipmentMap = equipmentMap;
      cache.equipmentMapUpdatedAt = now;
      saveSkinCatalogCache(cache);
      return equipmentMap;
    }
  } catch (_) {}

  return cache.equipmentMap || {};
};

const enrichGameStats = async (stats, options = {}) => {
  if (!stats || typeof stats !== "object") return stats;
  const [heroMap, equipmentMap] = await Promise.all([
    getHeroMap(options).catch(() => ({})),
    getEquipmentMap(options).catch(() => ({})),
  ]);
  const cache = loadSkinCatalogCache();

  const lookupSkinInfo = (heroSlug, skinId) => {
    if (!heroSlug || !skinId) return { name: null, image: null, rarity: null };
    const decoded = decodeSkinId(skinId);
    const entry = cache.heroes?.[heroSlug];
    if (!decoded || !entry || !decoded.catalogId) {
      return { name: null, image: null, rarity: null };
    }
    const sk = entry.skins?.[decoded.catalogId] || null;
    const base = sk?.name || null;
    return {
      name: base ? (decoded.isPainted ? `${base} (Painted)` : base) : null,
      image: sk?.image || null,
      rarity: sk?.rarity || null,
    };
  };

  if (Array.isArray(stats.heroes)) {
    stats.heroes = stats.heroes.map((h) => {
      const info = heroMap[String(h.heroId)] || null;
      const skInfo = lookupSkinInfo(info?.slug, h.skinId);
      return {
        ...h,
        heroName: info?.name || null,
        heroSlug: info?.slug || null,
        heroIcon: info?.head || null,
        roles: Array.isArray(info?.roles) ? info.roles : [],
        skinName: skInfo.name,
        skinImage: skInfo.image,
      };
    });
    const topLimit = Math.max(1, Number(options.topHeroesLimit) || 10);
    stats.topHeroes = [...stats.heroes]
      .filter((h) => h.matches > 0)
      .sort((a, b) => b.matches - a.matches || b.winRate - a.winRate)
      .slice(0, topLimit);

    // Compute real per-role mastery across the 6 official MLBB Role Emblems using hero primary roles
    const roleBuckets = new Map(
      ROLE_EMBLEM_DEFS.map((def) => [
        def.key,
        {
          key: def.key,
          name: def.name,
          shortName: def.shortName,
          icon: def.icon,
          matches: 0,
          wins: 0,
          losses: 0,
          heroCount: 0,
          winRate: 0,
          sharePct: 0,
        },
      ]),
    );
    let totalHeroMatches = 0;
    for (const h of stats.heroes) {
      if (!h || h.matches <= 0) continue;
      const primaryRole = String(h.roles?.[0] || "")
        .toLowerCase()
        .replace(/[^a-z]/g, "");
      const bucket = roleBuckets.get(primaryRole);
      if (!bucket) continue;
      bucket.matches += h.matches;
      bucket.wins += h.wins || 0;
      bucket.losses += h.losses || Math.max(0, h.matches - (h.wins || 0));
      bucket.heroCount += 1;
      totalHeroMatches += h.matches;
    }
    const roleList = Array.from(roleBuckets.values())
      .map((r) => ({
        ...r,
        winRate:
          r.matches > 0 ? Number(((r.wins / r.matches) * 100).toFixed(1)) : 0,
        sharePct:
          totalHeroMatches > 0
            ? Number(((r.matches / totalHeroMatches) * 100).toFixed(1))
            : 0,
      }))
      .sort((a, b) => b.matches - a.matches || b.winRate - a.winRate);
    if (roleList[0] && roleList[0].matches > 0) {
      roleList[0].isPrimary = true;
    }
    stats.roleEmblems = roleList;
  }

  if (Array.isArray(stats.matches)) {
    stats.matches = stats.matches.map((m) => {
      const heroId = m.detail?.heroId;
      const info = heroId ? heroMap[String(heroId)] || null : null;
      const items = (m.detail?.equipment || []).map((eqId) => {
        const eq = equipmentMap[String(eqId)];
        return eq
          ? { id: eq.id, name: eq.name, icon: eq.icon }
          : { id: eqId, name: `Item#${eqId}`, icon: null };
      });
      return {
        ...m,
        heroId: heroId || null,
        heroName: info?.name || null,
        heroSlug: info?.slug || null,
        heroIcon: info?.head || null,
        items,
      };
    });

    stats.recentMatches = stats.matches.map((m) => ({
      battleId: m.battleId,
      result: m.result,
      won: m.won,
      mode: m.mode?.name || null,
      pvpType: m.pvpType,
      heroId: m.heroId,
      heroName: m.heroName,
      heroIcon: m.heroIcon,
      kda: m.kda?.text || null,
      kdaRatio: m.kda?.ratio ?? null,
      kills: m.detail?.kills ?? 0,
      deaths: m.detail?.deaths ?? 0,
      assists: m.detail?.assists ?? 0,
      gold: m.detail?.money ?? 0,
      heroDamage: m.detail?.heroDamage ?? 0,
      towerDamage: m.detail?.towerDamage ?? 0,
      takenDamage: m.detail?.takenDamage ?? 0,
      heroLevel: m.detail?.heroLevel ?? 0,
      duration: m.duration,
      durationText: m.durationText,
      time: m.time,
      timeIso: m.timeIso,
      timeWib: m.timeWib,
      items: m.items,
    }));
  }

  return stats;
};

const saveSkinCatalogCache = (cache) => {
  try {
    fs.mkdirSync(path.dirname(SKIN_CATALOG_CACHE_FILE), { recursive: true });
    fs.writeFileSync(SKIN_CATALOG_CACHE_FILE, JSON.stringify(cache), "utf8");
  } catch (_) {}
};

const fetchJsonWithTimeout = async (url, init = {}, timeoutMs = 12000) => {
  const res = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} on ${url}`);
  return res.json();
};

const toAbsoluteDexUrl = (relOrAbs) => {
  if (!relOrAbs || typeof relOrAbs !== "string") return null;
  if (/^https?:\/\//i.test(relOrAbs)) return relOrAbs;
  return `${MLBBDEX_BASE}${relOrAbs.startsWith("/") ? "" : "/"}${relOrAbs}`;
};

const getHeroMap = async (options = {}) => {
  const cache = loadSkinCatalogCache();
  const now = Date.now();
  const forceRefresh = Boolean(options.forceRefresh);

  const cachedHeroes = Object.values(cache.heroMap || {});
  const hasRolesMeta =
    cachedHeroes.length >= 100 &&
    cachedHeroes.some((h) => Array.isArray(h?.roles) && h.roles.length > 0);
  if (
    !forceRefresh &&
    hasRolesMeta &&
    now - cache.heroMapUpdatedAt < SKIN_CATALOG_TTL_MS
  ) {
    return cache.heroMap;
  }

  const timeoutMs = options.httpTimeout || 15000;
  const [gmsJson, dexJson] = await Promise.all([
    fetchJsonWithTimeout(
      GMS_HERO_LIST_URL,
      {
        method: "POST",
        headers: {
          ...SKIN_HTTP_HEADERS,
          "Content-Type": "application/json",
          "x-appid": "2669606",
          "x-lang": "en",
        },
        body: JSON.stringify({
          pageSize: 250,
          pageIndex: 1,
          sorts: [
            { data: { field: "hero_id", order: "asc" }, type: "sequence" },
          ],
          fields: [
            "hero_id",
            "hero.data.name",
            "hero.data.head",
            "hero.data.painting",
          ],
        }),
      },
      timeoutMs,
    ),
    fetchJsonWithTimeout(
      `${MLBBDEX_BASE}/api/v1/heroes`,
      { headers: SKIN_HTTP_HEADERS },
      timeoutMs,
    ),
  ]);

  const dexByNorm = new Map();
  for (const h of dexJson?.data || []) {
    dexByNorm.set(normalizeHeroKey(h.name), h);
    dexByNorm.set(normalizeHeroKey(h.slug), h);
  }

  const heroMap = {};
  for (const rec of gmsJson?.data?.records || []) {
    const heroId = Number(rec?.data?.hero_id);
    const name = rec?.data?.hero?.data?.name;
    if (!heroId || !name) continue;
    const match = dexByNorm.get(normalizeHeroKey(name));
    heroMap[String(heroId)] = {
      heroId,
      name,
      slug:
        match?.slug ||
        name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, ""),
      roles: Array.isArray(match?.roles) ? match.roles : [],
      head: rec?.data?.hero?.data?.head || null,
      painting: rec?.data?.hero?.data?.painting || null,
    };
  }

  cache.heroMap = heroMap;
  cache.heroMapUpdatedAt = now;
  saveSkinCatalogCache(cache);
  return heroMap;
};

const fetchHeroSkinsEntry = async (
  slug,
  timeoutMs = 12000,
  maxAttempts = 3,
) => {
  let json = null;
  let lastError = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      json = await fetchJsonWithTimeout(
        `${MLBBDEX_BASE}/api/v1/heroes/${encodeURIComponent(slug)}`,
        { headers: SKIN_HTTP_HEADERS },
        timeoutMs,
      );
      break;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        await sleep(350 * attempt);
      }
    }
  }
  if (!json) throw lastError || new Error(`Failed to fetch hero ${slug}`);
  const data = json?.data || {};
  const skinImages = data?.images?.skins || {};
  const illustrations = data?.illustrations || {};
  const illusByLower = new Map();
  for (const [k, v] of Object.entries(illustrations)) {
    illusByLower.set(k.toLowerCase().trim(), v);
  }

  const skinsById = {};
  for (const s of data?.skins || []) {
    const idKey = String(s.id);
    const imgRel = skinImages[idKey] || null;
    const illusRel =
      illustrations[s.name] ||
      illusByLower.get(
        String(s.name || "")
          .toLowerCase()
          .trim(),
      ) ||
      null;
    skinsById[idKey] = {
      id: idKey,
      name: s.name || null,
      rarity: s.rarity || null,
      label: s.label || null,
      release: s.release || null,
      availability: s.availability || null,
      price: s.price || null,
      image: toAbsoluteDexUrl(imgRel),
      illustration: toAbsoluteDexUrl(illusRel),
    };
  }

  return {
    fetchedAt: Date.now(),
    slug,
    name: data.name || slug,
    portrait: toAbsoluteDexUrl(data?.images?.portrait),
    icon: toAbsoluteDexUrl(data?.images?.icon),
    skins: skinsById,
  };
};

const runWithConcurrency = async (items, limit, worker) => {
  const results = new Array(items.length);
  let cursor = 0;
  const runners = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (cursor < items.length) {
        const idx = cursor++;
        results[idx] = await worker(items[idx], idx);
      }
    },
  );
  await Promise.all(runners);
  return results;
};

const expandAliasSet = (rawInput, aliasMap) => {
  const allowed = new Set();
  const list = Array.isArray(rawInput) ? rawInput : String(rawInput).split(",");
  for (const raw of list) {
    const key = String(raw || "").trim().toLowerCase();
    if (!key) continue;
    allowed.add(key);
    for (const alias of aliasMap[key] || []) allowed.add(alias);
  }
  return allowed;
};

/**
 * Resolusi daftar skin yang dimiliki pemain menjadi metadata lengkap + URL gambar skin & splash art
 * @param {Object|string|number} profileOrTarget - Objek profile dari stalk()/gameProfile() atau target "roleId (zoneId)"
 * @param {Object} [options] - { sort: 'rarity'|'obtained'|'hero', rarity: string|string[], limit: number, concurrency: number, forceRefresh: boolean }
 */
const resolvePlayerSkins = async (
  profileOrTarget,
  zoneIdOrOptions,
  maybeOptions = {},
) => {
  const { isTwoArgId, zoneArg, options } = normalizeTargetArgs(
    profileOrTarget,
    zoneIdOrOptions,
    maybeOptions,
  );
  let profile = null;
  if (
    profileOrTarget &&
    typeof profileOrTarget === "object" &&
    Array.isArray(profileOrTarget.skins)
  ) {
    profile = profileOrTarget;
  } else if (
    profileOrTarget &&
    typeof profileOrTarget === "object" &&
    profileOrTarget.profile &&
    Array.isArray(profileOrTarget.profile.skins)
  ) {
    profile = profileOrTarget.profile;
  } else {
    const ids = isTwoArgId
      ? parseTarget(profileOrTarget, zoneArg)
      : parseTarget(profileOrTarget, options.zoneId);
    const session = await guestLogin(options);
    try {
      try {
        profile = await session.profile(ids.roleId, ids.zoneId, { retries: 0 });
      } catch (err) {
        if (isTimeoutError(err))
          throw accountNotFoundError(ids.roleId, ids.zoneId);
        throw err;
      }
      if (!profile || (!profile.name && !profile.level)) {
        throw accountNotFoundError(ids.roleId, ids.zoneId);
      }
    } finally {
      session.close();
    }
  }

  const records =
    Array.isArray(profile.skinRecords) && profile.skinRecords.length > 0
      ? profile.skinRecords
      : (profile.skins || []).map((skinId) => ({
          skinId,
          obtainedAt: null,
          obtainedAtIso: null,
        }));

  const [heroMap, badgeData] = await Promise.all([
    getHeroMap(options),
    getSkinBadgeMap(options).catch(() => ({
      badges: {},
      collectorEmblems: {},
    })),
  ]);
  attachProfileVisualBadges(profile, badgeData);
  const cache = loadSkinCatalogCache();
  const now = Date.now();
  const forceRefresh = Boolean(options.forceRefresh);

  const decodedList = records.map((rec) => ({
    record: rec,
    decoded: decodeSkinId(rec.skinId),
  }));

  const neededSlugs = new Set();
  for (const { decoded } of decodedList) {
    if (!decoded || !decoded.heroId) continue;
    const h = heroMap[String(decoded.heroId)];
    if (!h || !h.slug) continue;
    const cached = cache.heroes[h.slug];
    if (
      forceRefresh ||
      !cached ||
      now - (cached.fetchedAt || 0) >= SKIN_CATALOG_TTL_MS
    ) {
      neededSlugs.add(h.slug);
    }
  }

  if (neededSlugs.size > 0) {
    const slugsArr = Array.from(neededSlugs);
    const concurrency = Math.max(
      1,
      Math.min(10, Number(options.concurrency) || 4),
    );
    let dirty = false;
    await runWithConcurrency(slugsArr, concurrency, async (slug) => {
      try {
        cache.heroes[slug] = await fetchHeroSkinsEntry(
          slug,
          options.httpTimeout || 12000,
        );
        dirty = true;
      } catch (_) {}
    });
    if (dirty) saveSkinCatalogCache(cache);
  }

  const allItems = decodedList.map(({ record, decoded }) => {
    const heroInfo = decoded?.heroId
      ? heroMap[String(decoded.heroId)] || null
      : null;
    const heroEntry = heroInfo?.slug
      ? cache.heroes[heroInfo.slug] || null
      : null;
    const catalogSkin =
      heroEntry && decoded?.catalogId
        ? heroEntry.skins?.[decoded.catalogId] || null
        : null;

    const baseName = catalogSkin?.name || null;
    const displayName = baseName
      ? decoded?.isPainted
        ? `${baseName} (Painted)`
        : baseName
      : null;

    const seriesMeta = classifySkinSeries(catalogSkin?.label);
    const effectiveRarity = decoded?.isPainted
      ? "Painted"
      : catalogSkin?.rarity || seriesMeta.inferredRarity || null;

    const image = catalogSkin?.image || null;
    const illustration = catalogSkin?.illustration || null;
    const badge = decoded?.isPainted
      ? null
      : resolveSkinBadge(catalogSkin?.label, effectiveRarity, badgeData);

    const item = {
      skinId: record.skinId,
      catalogId: decoded?.catalogId || null,
      heroId: decoded?.heroId || null,
      heroName: heroInfo?.name || null,
      heroSlug: heroInfo?.slug || null,
      name: displayName,
      rarity: effectiveRarity,
      label: catalogSkin?.label || null,
      series: seriesMeta.name,
      isCollab: !decoded?.isPainted && seriesMeta.isCollab,
      isRareSeries: !decoded?.isPainted && seriesMeta.isRare,
      release: catalogSkin?.release || null,
      price: catalogSkin?.price || null,
      isPainted: Boolean(decoded?.isPainted),
      isTrial: Boolean(record.isTrial),
      obtainedAt: record.obtainedAt || null,
      obtainedAtIso: record.obtainedAtIso || null,
      obtainedAtWib:
        record.obtainedAtWib || formatWibFromSeconds(record.obtainedAt),
      expiresAtIso: record.expiresAtIso || null,
      expiresAtWib: record.expiresAtWib || null,
      image,
      illustration,
      badgeUrl: badge?.url || null,
      badge: badge || null,
    };

    const est = estimateSkinDiamonds(item);
    item.estimatedDiamonds = est.diamonds;
    item.estimatedMagicCore = est.magicCore;
    return item;
  });

  const itemBySkinId = new Map(allItems.map((it) => [it.skinId, it]));
  const showcaseSkins = [];
  const seenShowcase = new Set();
  const pushShowcaseEntries = (list, source) => {
    for (const entry of list || []) {
      const sk = itemBySkinId.get(entry.skinId);
      if (sk && !seenShowcase.has(sk.skinId)) {
        seenShowcase.add(sk.skinId);
        showcaseSkins.push({ slot: entry.slot, showcaseSource: source, ...sk });
      }
    }
  };
  pushShowcaseEntries(profile.collection?.showcaseSkinIds, "wall");
  pushShowcaseEntries(profile.collection?.featuredSkinIds, "featured");

  const datedSkins = allItems.filter(
    (s) => !s.isTrial && s.obtainedAt && s.obtainedAt >= 1451606400,
  );
  let firstSkin = null;
  let latestSkin = null;
  for (const s of datedSkins) {
    if (!firstSkin || s.obtainedAt < firstSkin.obtainedAt) firstSkin = s;
    if (!latestSkin || s.obtainedAt > latestSkin.obtainedAt) latestSkin = s;
  }

  const analytics = analyzeSkinCollection(allItems, profile);
  let items = options.showcaseOnly ? [...showcaseSkins] : [...allItems];

  if (options.excludeTrial) {
    items = items.filter((item) => !item.isTrial);
  } else if (options.trialOnly) {
    items = items.filter((item) => item.isTrial);
  }

  if (options.hero) {
    const heroFilters = (
      Array.isArray(options.hero)
        ? options.hero
        : String(options.hero).split(",")
    )
      .map((h) => normalizeHeroKey(h))
      .filter(Boolean);
    if (heroFilters.length > 0) {
      items = items.filter((item) => {
        const hn = normalizeHeroKey(item.heroName);
        const hs = normalizeHeroKey(item.heroSlug);
        return heroFilters.some(
          (q) =>
            (hn && (hn === q || hn.includes(q))) ||
            (hs && (hs === q || hs.includes(q))),
        );
      });
    }
  }

  if (options.collabOnly) {
    items = items.filter((item) => item.isCollab);
  }

  if (options.rarity) {
    const allowed = expandAliasSet(options.rarity, RARITY_ALIASES);
    if (allowed.size > 0) {
      items = items.filter((item) =>
        [item.rarity, item.label, item.series].some(
          (v) => v && allowed.has(String(v).toLowerCase()),
        ),
      );
    }
  }

  if (options.series) {
    const allowed = expandAliasSet(options.series, SERIES_ALIASES);
    if (allowed.size > 0) {
      const queries = Array.from(allowed);
      items = items.filter((item) =>
        [item.label, item.series].some((v) => {
          const val = String(v || "").toLowerCase();
          return val && (allowed.has(val) || queries.some((q) => val.includes(q)));
        }),
      );
    }
  }

  const COLLAB_ORDER = [
    "naruto", "jujutsu kaisen", "hunter x hunter", "attack on titan", "kof",
    "saint seiya", "star wars", "transformers", "sanrio", "ducati",
    "kung fu panda", "neymar",
  ].reduce((m, name, i) => ((m[name] = `${String(i + 1).padStart(2, "0")}_${name}`), m), {});

  const getSkinHierarchyKey = (skin) => {
    const rarity = String(skin.rarity || "").toLowerCase();
    const label = String(skin.label || "").toLowerCase().trim();
    const series = String(skin.series || "").toLowerCase().trim();
    const tierWeight = RARITY_WEIGHT[rarity] || 0;
    const tag = series || label;
    const mk = (subRank, groupKey) => ({ tierWeight, subRank, groupKey });

    if (tierWeight >= 6) return mk(99, "00_legend");
    if (tierWeight >= 5) {
      if (/^prime$/i.test(label)) return mk(95, "01_prime");
      if (/nexus sea|double\s*11|^11\.11$/i.test(label) || /nexus sea|double 11/i.test(series))
        return mk(90, `02_${tag}`);
      if (skin.isCollab) return mk(80, COLLAB_ORDER[series] || `50_${tag}`);
      return mk(70, `60_${tag}`);
    }
    if (tierWeight >= 4) {
      if (/collector titans/i.test(label) || series === "collector titans") return mk(95, "01_collectortitans");
      if (/^collector/i.test(label) || series === "collector") return mk(90, "02_collector");
      if (/luckybox/i.test(label) || series === "luckybox") return mk(80, "03_luckybox");
      if (/annual starlight/i.test(label) || series === "annual starlight") return mk(70, "04_annualstarlight");
      if (/clouds/i.test(label) || series === "clouds") return mk(60, "05_clouds");
      return mk(50, `06_${tag}`);
    }
    if (tierWeight >= 3) {
      if (/^m[1-9]$|^champion$|^m-world$/i.test(label) || series === "m-series") {
        const mMatch = label.match(/^m(\d+)$/i);
        // Highest M-Series first: M7 -> M6 -> M5 -> M4 -> M3 -> M2 -> M1
        const gKey = mMatch
          ? `01_m${String(Math.max(0, 99 - Number(mMatch[1]))).padStart(2, "0")}`
          : /^champion$/i.test(label)
            ? "02_champion"
            : `03_${label || "mseries"}`;
        return mk(90, gKey);
      }
      if (skin.isCollab) return mk(85, `02_${tag}`);
      if (/^zodiac$/i.test(label) || series === "zodiac") return mk(80, "03_zodiac");
      if (/lightborn/i.test(label) || series === "lightborn") return mk(75, "04_lightborn");
      if (/s\.?t\.?u\.?n|allstar|dragon tamer|blazing|s\.?a\.?b\.?e\.?r|v\.?e\.?n\.?o\.?m/i.test(tag))
        return mk(68, `05_${tag}`);
      if (/^epic$/i.test(label)) return mk(55, "06_epic");
      return mk(45, `07_${tag}`);
    }
    if (tierWeight >= 2) {
      if (/^mpl$/i.test(label)) return mk(80, "01_mpl");
      if (/starlight/i.test(label)) return mk(70, "02_starlight");
      return mk(55, `03_${tag}`);
    }
    if (tierWeight >= 1.5) return mk(40, "01_painted");
    if (/^elite$/i.test(label)) return mk(70, "01_elite");
    if (/^s\d{1,2}$/i.test(label)) return mk(55, "02_season");
    return mk(40, `03_${tag}`);
  };

  const sortMode = String(options.sort || "rarity").toLowerCase();
  if (sortMode === "rarity") {
    items.sort((a, b) => {
      if (Boolean(a.isTrial) !== Boolean(b.isTrial)) {
        return a.isTrial ? 1 : -1;
      }
      const ka = getSkinHierarchyKey(a);
      const kb = getSkinHierarchyKey(b);
      if (kb.tierWeight !== ka.tierWeight) return kb.tierWeight - ka.tierWeight;
      if (kb.subRank !== ka.subRank) return kb.subRank - ka.subRank;
      if (ka.groupKey !== kb.groupKey)
        return ka.groupKey.localeCompare(kb.groupKey);
      if ((b.estimatedDiamonds || 0) !== (a.estimatedDiamonds || 0)) {
        return (b.estimatedDiamonds || 0) - (a.estimatedDiamonds || 0);
      }
      return (b.obtainedAt || 0) - (a.obtainedAt || 0);
    });
  } else if (
    sortMode === "value" ||
    sortMode === "diamond" ||
    sortMode === "price"
  ) {
    items.sort(
      (a, b) =>
        (b.estimatedDiamonds || 0) - (a.estimatedDiamonds || 0) ||
        (b.obtainedAt || 0) - (a.obtainedAt || 0),
    );
  } else if (sortMode === "obtained" || sortMode === "newest") {
    items.sort((a, b) => (b.obtainedAt || 0) - (a.obtainedAt || 0));
  } else if (sortMode === "oldest") {
    items.sort(
      (a, b) =>
        (a.obtainedAt || Number.MAX_SAFE_INTEGER) -
        (b.obtainedAt || Number.MAX_SAFE_INTEGER),
    );
  } else if (sortMode === "hero") {
    items.sort(
      (a, b) =>
        String(a.heroName || "").localeCompare(String(b.heroName || "")) ||
        a.skinId - b.skinId,
    );
  }

  const totalBeforeLimit = items.length;
  if (Number.isFinite(options.limit) && options.limit > 0) {
    items = items.slice(0, options.limit);
  }

  const resolvedCount = items.filter((s) => s.name).length;
  const withImages = items.filter((s) => s.image).length;
  const withIllustrations = items.filter((s) => s.illustration).length;
  const withBadges = items.filter((s) => s.badgeUrl).length;

  const appliedFilters = {
    ...(options.showcaseOnly ? { showcaseOnly: true } : {}),
    ...(options.hero ? { hero: options.hero } : {}),
    ...(options.rarity ? { rarity: options.rarity } : {}),
    ...(options.series ? { series: options.series } : {}),
    ...(options.collabOnly ? { collabOnly: true } : {}),
    ...(options.excludeTrial ? { excludeTrial: true } : {}),
    ...(options.trialOnly ? { trialOnly: true } : {}),
    sort: sortMode,
    ...(Number.isFinite(options.limit) && options.limit > 0
      ? { limit: options.limit }
      : {}),
  };

  return {
    roleId: profile.roleId,
    zoneId: profile.zoneId,
    playerName: profile.name || null,
    collectorTier: profile.collection?.tier || null,
    collectorEmblemUrl: profile.collection?.tier?.badgeUrl || null,
    firstSeenAt: profile.firstSeenAt || firstSkin?.obtainedAtIso || null,
    createdAtGuess: profile.createdAtGuess || firstSkin?.obtainedAtIso || null,
    registeredAt: profile.registeredAt || firstSkin?.obtainedAtIso || null,
    registeredAtWib:
      profile.registeredAtWib || firstSkin?.obtainedAtWib || null,
    accountAge: profile.accountAge || null,
    firstSkin,
    latestSkin,
    showcaseSkins,
    analytics,
    appliedFilters,
    totalOwned: records.length,
    totalMatched: totalBeforeLimit,
    count: items.length,
    resolved: resolvedCount,
    withImages,
    withIllustrations,
    withBadges,
    skins: items,
  };
};

const sanitizeSlugPart = (text, fallback = "unknown") =>
  String(text || fallback)
    .replace(/[\\/:*?"<>|]+/g, "")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 48) || fallback;

const fetchAssetBuffer = async (url, timeoutMs = 20000, headers) => {
  const res = await fetch(url, {
    ...(headers ? { headers } : {}),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return {
    buffer: Buffer.from(await res.arrayBuffer()),
    contentType: String(res.headers.get("content-type") || "").toLowerCase(),
  };
};

/**
 * Unduh gambar skin milik pemain ke penyimpanan lokal (downloads/mlbb/<roleId>_<zoneId>/)
 * @param {Object|string|number} targetOrResolved - Target pemain, profile, atau hasil resolvePlayerSkins()
 * @param {Object} [options] - { type: 'skin'|'illustration', outputDir: string, rarity: string|string[], limit: number, concurrency: number }
 */
const downloadPlayerSkins = async (
  targetOrResolved,
  zoneIdOrOptions,
  maybeOptions = {},
) => {
  const { isTwoArgId, zoneArg, options } = normalizeTargetArgs(
    targetOrResolved,
    zoneIdOrOptions,
    maybeOptions,
  );
  const resolved =
    targetOrResolved &&
    typeof targetOrResolved === "object" &&
    Array.isArray(targetOrResolved.skins) &&
    typeof targetOrResolved.withImages === "number"
      ? targetOrResolved
      : isTwoArgId
        ? await resolvePlayerSkins(targetOrResolved, zoneArg, options)
        : await resolvePlayerSkins(targetOrResolved, options);

  const imageType =
    String(options.type || "skin").toLowerCase() === "illustration"
      ? "illustration"
      : "skin";
  const folderName = `${resolved.roleId || "player"}_${resolved.zoneId || "0"}${imageType === "illustration" ? "_splash" : ""}`;
  const outDir =
    options.outputDir || path.join(DEFAULT_SKIN_DOWNLOAD_DIR, folderName);
  fs.mkdirSync(outDir, { recursive: true });

  const targets = resolved.skins.filter((s) =>
    imageType === "illustration"
      ? s.illustration || s.image
      : s.image || s.illustration,
  );
  const concurrency = Math.max(
    1,
    Math.min(10, Number(options.concurrency) || 5),
  );
  const hasFile = (p) => fs.existsSync(p) && fs.statSync(p).size > 0;

  let downloaded = 0;
  let skipped = 0;
  let failed = 0;
  const files = [];

  await runWithConcurrency(targets, concurrency, async (skin) => {
    const url =
      imageType === "illustration"
        ? skin.illustration || skin.image
        : skin.image || skin.illustration;
    if (!url) return;
    const ext = (url.match(/\.(webp|png|jpe?g)(?:\?|$)/i)?.[1] || "webp").toLowerCase();
    const filename = [
      sanitizeSlugPart(skin.rarity || "Skin", "Skin"),
      sanitizeSlugPart(skin.heroName || `Hero${skin.heroId || ""}`, "Hero"),
      sanitizeSlugPart(skin.name || String(skin.skinId), String(skin.skinId)),
      skin.skinId,
    ].join("_") + `.${ext}`;
    const targetPath = path.join(outDir, filename);
    const meta = {
      skinId: skin.skinId,
      heroName: skin.heroName,
      name: skin.name,
      rarity: skin.rarity,
      url,
    };

    if (!options.overwrite && hasFile(targetPath)) {
      skipped += 1;
      files.push({ ...meta, path: targetPath, status: "skipped" });
      return;
    }

    try {
      const { buffer } = await fetchAssetBuffer(
        url,
        options.downloadTimeout || 20000,
        SKIN_HTTP_HEADERS,
      );
      fs.writeFileSync(targetPath, buffer);
      downloaded += 1;
      files.push({ ...meta, path: targetPath, size: buffer.length, status: "downloaded" });
    } catch (err) {
      failed += 1;
      files.push({ ...meta, error: err.message, status: "failed" });
    }
  });

  let badgeDownloads = null;
  if (options.includeBadges) {
    const badgeDir = path.join(outDir, "badges");
    fs.mkdirSync(badgeDir, { recursive: true });
    const uniqueBadges = new Map();
    for (const skin of targets) {
      if (skin.badgeUrl && skin.badge?.name) {
        uniqueBadges.set(skin.badge.name, skin.badgeUrl);
      }
    }
    if (resolved.collectorEmblemUrl && resolved.collectorTier?.name) {
      uniqueBadges.set(
        `Collector_${resolved.collectorTier.name}`,
        resolved.collectorEmblemUrl,
      );
    }
    const badgeFiles = [];
    let bDown = 0;
    let bSkip = 0;
    let bFail = 0;
    await runWithConcurrency(
      Array.from(uniqueBadges.entries()),
      concurrency,
      async ([name, bUrl]) => {
        const baseSlug = sanitizeSlugPart(name, "badge");
        const existingPath = ["png", "webp"]
          .map((e) => path.join(badgeDir, `${baseSlug}.${e}`))
          .find(hasFile);
        if (!options.overwrite && existingPath) {
          bSkip += 1;
          badgeFiles.push({ name, url: bUrl, path: existingPath, status: "skipped" });
          return;
        }
        try {
          const { buffer, contentType } = await fetchAssetBuffer(
            bUrl,
            options.downloadTimeout || 15000,
          );
          const bExt = contentType.includes("webp")
            ? "webp"
            : contentType.includes("jpeg")
              ? "jpg"
              : "png";
          const bPath = path.join(badgeDir, `${baseSlug}.${bExt}`);
          fs.writeFileSync(bPath, buffer);
          bDown += 1;
          badgeFiles.push({ name, url: bUrl, path: bPath, size: buffer.length, status: "downloaded" });
        } catch (err) {
          bFail += 1;
          badgeFiles.push({ name, url: bUrl, error: err.message, status: "failed" });
        }
      },
    );
    badgeDownloads = {
      outputDir: badgeDir,
      total: uniqueBadges.size,
      downloaded: bDown,
      skipped: bSkip,
      failed: bFail,
      files: badgeFiles,
    };
  }

  return {
    roleId: resolved.roleId,
    zoneId: resolved.zoneId,
    playerName: resolved.playerName,
    type: imageType,
    outputDir: outDir,
    totalOwned: resolved.totalOwned,
    totalSelected: targets.length,
    downloaded,
    skipped,
    failed,
    files,
    ...(badgeDownloads ? { badges: badgeDownloads } : {}),
  };
};

// =========================================================================
//  EMBEDDED MLBB SHOWCASE POSTER CARD RENDERER (1-FILE STANDALONE)
// =========================================================================
const { renderMlbbPoster, composeBorderedAvatar } = (() => {
  let _canvasPkg = null;
  const getCanvasPkg = () => {
    if (_canvasPkg) return _canvasPkg;
    try {
      return (_canvasPkg = require("@napi-rs/canvas"));
    } catch (err) {
      throw new MlbbError(
        "Package '@napi-rs/canvas' belum terpasang untuk merender poster card. Jalankan: npm install @napi-rs/canvas",
        { code: "CANVAS_MISSING", cause: err },
      );
    }
  };
  const createCanvas = (...a) => getCanvasPkg().createCanvas(...a);
  const loadImage = (...a) => getCanvasPkg().loadImage(...a);

  const DEFAULT_POSTER_DIR = DEFAULT_SKIN_DOWNLOAD_DIR;
  const BRUSH_FONT_URL =
    "https://raw.githubusercontent.com/google/fonts/main/ofl/roadrage/RoadRage-Regular.ttf";
  const BRUSH_FONT_CANDIDATES = [
    path.resolve(
      __dirname,
      "..",
      "src",
      "scrapers",
      "stalk",
      "assets",
      "fonts",
      "RoadRage-Regular.ttf",
    ),
    path.join(__dirname, "assets", "fonts", "RoadRage-Regular.ttf"),
    path.join(PROJECT_ROOT, ".cache", "mlbb-RoadRage-Regular.ttf"),
  ];

  let _brushFontRegistered = false;
  const registerBrushFont = (fontPath) => {
    getCanvasPkg().GlobalFonts.registerFromPath(fontPath, "RoadRage");
    _brushFontRegistered = true;
    return true;
  };
  const ensureBrushFont = () => {
    if (_brushFontRegistered) return true;
    try {
      const found = BRUSH_FONT_CANDIDATES.find((p) => fs.existsSync(p));
      if (found) return registerBrushFont(found);
    } catch (_) {}
    return false;
  };
  const ensureBrushFontReady = async () => {
    if (ensureBrushFont()) return true;
    const cacheFont = BRUSH_FONT_CANDIDATES[BRUSH_FONT_CANDIDATES.length - 1];
    try {
      const res = await fetch(BRUSH_FONT_URL, {
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return false;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 50000) return false;
      fs.mkdirSync(path.dirname(cacheFont), { recursive: true });
      fs.writeFileSync(cacheFont, buf);
      return registerBrushFont(cacheFont);
    } catch (_) {
      return false;
    }
  };

  // Bright MLBB In-Game Royal Blue palette: vivid cobalt-azure surfaces + crisp rims + Warm Gold accent
  const PALETTE = {
    bgTop: "#1b469e",
    bgMid: "#2255bc",
    bgBot: "#153780",
    surface: "rgba(28, 70, 154, 0.82)",
    surfaceDeep: "rgba(19, 49, 116, 0.88)",
    recessed: "rgba(17, 45, 108, 0.62)",
    subTile: "rgba(34, 80, 170, 0.72)",
    hairline: "rgba(196, 228, 255, 0.38)",
    hairlineSoft: "rgba(196, 228, 255, 0.22)",
    gold: "#f4cd6b",
    goldLight: "#ffe594",
    goldHairline: "rgba(248, 212, 114, 0.64)",
    goldTint: "rgba(248, 212, 114, 0.16)",
    textPrimary: "#ffffff",
    textSecondary: "#dfeeff",
    textMuted: "#b4d2fa",
    wrHigh: "#68f7b0",
    wrMid: "#ffe082",
    wrLow: "#ff9696",
  };

  // Official MLBB Lane Mastery Style Crest palettes
  const LANE_STYLE_COLORS = Object.fromEntries(
    [
      ["exp", "#ff964f", "#d93a16", "#590d06", "#ffe0a8", "#d4511a", "#ff6e2e", "rgba(255, 118, 52, 0.48)"],
      ["mid", "#c785ff", "#7d2ae8", "#2c0a66", "#f0d9ff", "#8c3bf0", "#b46cff", "rgba(176, 98, 255, 0.48)"],
      ["roam", "#ff7066", "#c9182b", "#540612", "#ffd99e", "#d42230", "#ff493d", "rgba(255, 76, 68, 0.50)"],
      ["jungle", "#7af5ff", "#1298c9", "#063157", "#d4fcff", "#1aa6d4", "#38dcff", "rgba(56, 220, 255, 0.48)"],
      ["gold", "#fff08a", "#d98f16", "#5c3104", "#fff8c4", "#d48212", "#ffc942", "rgba(255, 206, 72, 0.50)"],
      ["flex", "#fff0b0", "#5579d6", "#1a2b6e", "#ffffff", "#c9a64c", "#f5d278", "rgba(245, 210, 120, 0.48)"],
    ].map(([k, coreLight, coreMid, coreDark, rimLight, rimDark, wing, glow]) => [
      k,
      { coreLight, coreMid, coreDark, rimLight, rimDark, wing, glow },
    ]),
  );

  // Refined metallic card frames (thinner strokes so artwork and official tag badges lead)
  const TIER_BORDERS = {
    supreme: { colors: ["#f8e29b", "#d9962b", "#f5d276"], width: 2.0 },
    legend: { colors: ["#f8e29b", "#d9962b", "#f5d276"], width: 2.0 },
    grand: { colors: ["#ccb2ff", "#7aa9f5", "#e8be66"], width: 1.7 },
    exquisite: { colors: ["#f2d68d", "#c78329", "#ebd082"], width: 1.5 },
    deluxe: { colors: ["#7ea8e0", "#4f7bb8", "#7ea8e0"], width: 1.15 },
    exceptional: { colors: ["rgba(155, 190, 236, 0.55)", "rgba(98, 138, 196, 0.45)"], width: 1.0 },
    painted: { colors: ["rgba(205, 162, 238, 0.55)", "rgba(128, 166, 232, 0.45)"], width: 1.0 },
    common: { colors: ["rgba(152, 180, 220, 0.36)", "rgba(104, 132, 174, 0.32)"], width: 1.0 },
  };

  const ROLE_SHORT_LABELS = {
    tank: "Tank",
    fighter: "Fighter",
    assassin: "Assn",
    mage: "Mage",
    marksman: "MM",
    support: "Supp",
  };
  const DEFAULT_ROLE_EMBLEMS = ROLE_EMBLEM_DEFS.map((r) => ({
    ...r,
    shortName: ROLE_SHORT_LABELS[r.key] || r.shortName,
    matches: 0,
    winRate: 0,
  }));

  const fetchImageSafe = async (url, timeoutMs = 12000) => {
    if (!url || typeof url !== "string") return null;
    try {
      // Plain fetch avoids Fandom Fastly WAF 403 while working cleanly on mlbbdex and Moonton CDNs
      const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      return buf.length ? await loadImage(buf) : null;
    } catch (_) {
      return null;
    }
  };

  const roundRectPath = (ctx, x, y, w, h, r) => {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, rad);
  };

  const drawImageCover = (ctx, img, x, y, w, h, alignX = 0.5, alignY = 0.5) => {
    if (!img || !img.width || !img.height) return;
    const imgRatio = img.width / img.height;
    const boxRatio = w / h;
    let sx = 0;
    let sy = 0;
    let sw = img.width;
    let sh = img.height;
    if (imgRatio > boxRatio) {
      sw = img.height * boxRatio;
      sx = (img.width - sw) * alignX;
    } else {
      sh = img.width / boxRatio;
      sy = (img.height - sh) * alignY;
    }
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  };

  const drawImageContain = (
    ctx,
    img,
    x,
    y,
    w,
    h,
    alignX = 0.5,
    alignY = 0.5,
  ) => {
    if (!img || !img.width || !img.height) return;
    const scale = Math.min(w / img.width, h / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    const dx = x + (w - dw) * alignX;
    const dy = y + (h - dh) * alignY;
    ctx.drawImage(img, dx, dy, dw, dh);
  };

  // Compose a true 1:1 square avatar inside any official MLBB Avatar Border PNG with zero inner gap or outer bleed
  const composeBorderedAvatar = (
    avatarImg,
    borderImg,
    fallbackInitials = "ML",
  ) => {
    if (!borderImg || !borderImg.width || !borderImg.height) return null;
    try {
      const bw = borderImg.width;
      const bh = borderImg.height;
      const tmp = createCanvas(bw, bh);
      const tctx = tmp.getContext("2d");
      tctx.drawImage(borderImg, 0, 0, bw, bh);
      const { data } = tctx.getImageData(0, 0, bw, bh);
      const total = bw * bh;
      const alphaAt = (px, py) => data[(py * bw + px) * 4 + 3];

      // 1. Flood-fill exterior transparent pixels starting from all 4 outer borders
      const exterior = new Uint8Array(total);
      const extStack = [];
      const pushExt = (px, py) => {
        const idx = py * bw + px;
        if (!exterior[idx] && data[idx * 4 + 3] <= 35) {
          exterior[idx] = 1;
          extStack.push(idx);
        }
      };
      for (let x = 0; x < bw; x += 1) {
        pushExt(x, 0);
        pushExt(x, bh - 1);
      }
      for (let y = 1; y < bh - 1; y += 1) {
        pushExt(0, y);
        pushExt(bw - 1, y);
      }
      while (extStack.length > 0) {
        const cur = extStack.pop();
        const x = cur % bw;
        const y = (cur - x) / bw;
        if (x > 0) pushExt(x - 1, y);
        if (x < bw - 1) pushExt(x + 1, y);
        if (y > 0) pushExt(x, y - 1);
        if (y < bh - 1) pushExt(x, y + 1);
      }

      const cx = Math.floor(bw / 2);
      const cy = Math.floor(bh / 2);
      const hasClosedFrame = exterior[cy * bw + cx] === 0;

      // 2. Flood-fill connected interior cutout from center so top/bottom ornaments (heart/diamond) do not shrink height
      let avX = bw * 0.14;
      let avY = bh * 0.14;
      let side = Math.min(bw, bh) * 0.72;

      if (hasClosedFrame && alphaAt(cx, cy) <= 80) {
        const visited = new Uint8Array(total);
        const inStack = [cy * bw + cx];
        visited[cy * bw + cx] = 1;
        let minX = cx;
        let maxX = cx;
        let minY = cy;
        let maxY = cy;

        while (inStack.length > 0) {
          const cur = inStack.pop();
          const x = cur % bw;
          const y = (cur - x) / bw;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;

          const neighbors = [
            x > 0 ? cur - 1 : -1,
            x < bw - 1 ? cur + 1 : -1,
            y > 0 ? cur - bw : -1,
            y < bh - 1 ? cur + bw : -1,
          ];
          for (let i = 0; i < 4; i += 1) {
            const nIdx = neighbors[i];
            if (
              nIdx >= 0 &&
              !visited[nIdx] &&
              !exterior[nIdx] &&
              data[nIdx * 4 + 3] <= 125
            ) {
              visited[nIdx] = 1;
              inStack.push(nIdx);
            }
          }
        }

        const boxW = maxX - minX + 1;
        const boxH = maxY - minY + 1;
        if (
          boxW >= bw * 0.35 &&
          boxH >= bh * 0.35 &&
          boxW <= bw * 0.96 &&
          boxH <= bh * 0.96
        ) {
          // True 1:1 square slightly oversized into the opaque frame rim so zero gap ever shows behind ornaments/corners
          const bleed = Math.max(3, Math.round(Math.min(bw, bh) * 0.025));
          side = Math.min(Math.min(bw, bh), Math.max(boxW, boxH) + bleed * 2);
          const icx = (minX + maxX + 1) / 2;
          const icy = (minY + maxY + 1) / 2;
          avX = icx - side / 2;
          avY = icy - side / 2;
        }
      }

      // 3. Paint full square avatar on offscreen canvas and clip away exterior pixels outside the border frame
      const out = createCanvas(bw, bh);
      const octx = out.getContext("2d");
      octx.save();
      roundRectPath(octx, avX, avY, side, side, hasClosedFrame ? 2 : 6);
      octx.fillStyle = "#0d1c3d";
      octx.fill();
      octx.clip();
      if (avatarImg) {
        drawImageCover(octx, avatarImg, avX, avY, side, side, 0.5, 0.5);
      } else {
        octx.fillStyle = "#182f60";
        octx.fillRect(avX, avY, side, side);
        octx.fillStyle = PALETTE.textPrimary;
        octx.font = `bold ${Math.round(side * 0.36)}px Bahnschrift, "Segoe UI", Arial`;
        octx.textAlign = "center";
        octx.textBaseline = "middle";
        octx.fillText(fallbackInitials, avX + side / 2, avY + side / 2);
      }
      octx.restore();

      if (hasClosedFrame) {
        const maskCanvas = createCanvas(bw, bh);
        const mctx = maskCanvas.getContext("2d");
        const maskImg = mctx.createImageData(bw, bh);
        const mdata = maskImg.data;
        for (let i = 0; i < total; i += 1) {
          if (!exterior[i]) {
            const p = i * 4;
            mdata[p] = 255;
            mdata[p + 1] = 255;
            mdata[p + 2] = 255;
            mdata[p + 3] = 255;
          }
        }
        mctx.putImageData(maskImg, 0, 0);
        octx.globalCompositeOperation = "destination-in";
        octx.drawImage(maskCanvas, 0, 0);
        octx.globalCompositeOperation = "source-over";
      }

      // 4. Overlay crisp official MLBB Avatar Border on top of the square avatar
      octx.drawImage(borderImg, 0, 0, bw, bh);
      return out;
    } catch (_) {
      return null;
    }
  };

  const ellipsize = (ctx, text, maxWidth) => {
    const str = String(text || "");
    if (!str) return "";
    if (ctx.measureText(str).width <= maxWidth) return str;
    let out = str;
    while (out.length > 1 && ctx.measureText(`${out}...`).width > maxWidth) {
      out = out.slice(0, -1);
    }
    return `${out}...`;
  };

  const wrapTwoLines = (ctx, text, maxWidth) => {
    const str = String(text || "").trim();
    if (!str) return [""];
    if (ctx.measureText(str).width <= maxWidth) return [str];
    const words = str.split(/\s+/);
    if (words.length === 1) return [ellipsize(ctx, str, maxWidth)];
    let line1 = "";
    let idx = 0;
    while (idx < words.length) {
      const test = line1 ? `${line1} ${words[idx]}` : words[idx];
      if (ctx.measureText(test).width <= maxWidth) {
        line1 = test;
        idx += 1;
      } else {
        break;
      }
    }
    if (!line1) {
      line1 = ellipsize(ctx, words[0], maxWidth);
      idx = 1;
    }
    const rest = words.slice(idx).join(" ");
    return rest ? [line1, ellipsize(ctx, rest, maxWidth)] : [line1];
  };

  const pickBannerSkin = (skinsList, topHeroes, bgHeroHint) => {
    const withIllus = (skinsList || []).filter(
      (s) => s && !s.isTrial && s.illustration,
    );
    if (withIllus.length === 0) return null;
    if (bgHeroHint) {
      const q = String(bgHeroHint)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
      const hit = withIllus.find(
        (s) =>
          String(s.heroName || "")
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "")
            .includes(q) ||
          String(s.name || "")
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "")
            .includes(q),
      );
      if (hit) return hit;
    }
    const supreme = withIllus.find(
      (s) => String(s.rarity || "").toLowerCase() === "supreme",
    );
    if (supreme) return supreme;
    const grand = withIllus.find(
      (s) => String(s.rarity || "").toLowerCase() === "grand",
    );
    if (grand) return grand;
    if (topHeroes && topHeroes[0]) {
      const fav = withIllus.find((s) => s.heroId === topHeroes[0].heroId);
      if (fav) return fav;
    }
    return withIllus[0];
  };

  const drawStar = (ctx, cx, cy, outerR, innerR, color) => {
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const angle = (Math.PI / 5) * i - Math.PI / 2;
      const px = cx + Math.cos(angle) * r;
      const py = cy + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  };

  const drawLaneStyleMedallion = (ctx, styleKey, iconImg, cx, cy, size) => {
    const p = LANE_STYLE_COLORS[styleKey] || LANE_STYLE_COLORS.roam;
    const r = size * 0.41;

    ctx.save();
    // 1. Vibrant radial aura
    const glow = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, size * 0.72);
    glow.addColorStop(0, p.glow);
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.72, 0, Math.PI * 2);
    ctx.fill();

    // 2. Symmetrical swept metallic flame wings (matching MLBB in-game Guardian/Archmage/Slayer crest silhouette)
    const drawSideWings = (dir) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(dir, 1);

      // Outer lower-sweeping flame wing
      ctx.beginPath();
      ctx.moveTo(r * 0.45, r * 0.92);
      ctx.quadraticCurveTo(r * 1.48, r * 0.55, r * 1.38, -r * 0.25);
      ctx.quadraticCurveTo(r * 1.15, r * 0.22, r * 0.92, r * 0.35);
      ctx.quadraticCurveTo(r * 1.12, -r * 0.05, r * 1.08, -r * 0.62);
      ctx.quadraticCurveTo(r * 0.78, -r * 0.15, r * 0.74, r * 0.12);
      ctx.quadraticCurveTo(r * 0.65, r * 0.72, r * 0.12, r * 1.06);
      ctx.closePath();
      const wGrad = ctx.createLinearGradient(0, -r, r * 1.4, r);
      wGrad.addColorStop(0, p.rimLight);
      wGrad.addColorStop(0.45, p.wing);
      wGrad.addColorStop(1, p.coreDark);
      ctx.fillStyle = wGrad;
      ctx.fill();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = p.rimLight;
      ctx.stroke();

      // Inner bright feather accent
      ctx.beginPath();
      ctx.moveTo(r * 0.28, r * 0.88);
      ctx.quadraticCurveTo(r * 1.05, r * 0.58, r * 0.98, -r * 0.06);
      ctx.quadraticCurveTo(r * 0.76, r * 0.44, r * 0.16, r * 0.74);
      ctx.closePath();
      ctx.fillStyle = "rgba(255, 255, 255, 0.32)";
      ctx.fill();
      ctx.restore();
    };
    drawSideWings(-1);
    drawSideWings(1);

    // 3. Top & bottom metallic crown points
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 1.24);
    ctx.lineTo(cx + r * 0.32, cy - r * 0.82);
    ctx.lineTo(cx - r * 0.32, cy - r * 0.82);
    ctx.closePath();
    ctx.fillStyle = p.rimLight;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx, cy + r * 1.22);
    ctx.lineTo(cx + r * 0.34, cy + r * 0.8);
    ctx.lineTo(cx - r * 0.34, cy + r * 0.8);
    ctx.closePath();
    ctx.fillStyle = p.wing;
    ctx.fill();

    // 4. Deep faceted gem core orb
    const orbGrad = ctx.createRadialGradient(
      cx - r * 0.25,
      cy - r * 0.3,
      r * 0.08,
      cx,
      cy,
      r,
    );
    orbGrad.addColorStop(0, p.coreLight);
    orbGrad.addColorStop(0.55, p.coreMid);
    orbGrad.addColorStop(1, p.coreDark);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = orbGrad;
    ctx.fill();

    // Beveled metallic rim
    const rimGrad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    rimGrad.addColorStop(0, "#ffffff");
    rimGrad.addColorStop(0.35, p.rimLight);
    rimGrad.addColorStop(0.75, p.rimDark);
    rimGrad.addColorStop(1, p.rimLight);
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = rimGrad;
    ctx.stroke();

    // Glossy specular crescent at upper-left
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
    ctx.clip();
    const spec = ctx.createLinearGradient(cx, cy - r, cx, cy);
    spec.addColorStop(0, "rgba(255, 255, 255, 0.34)");
    spec.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = spec;
    ctx.beginPath();
    ctx.ellipse(cx, cy - r * 0.45, r * 0.85, r * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 5. Crisp transparent official Moonton GMS Lane SVG symbol in pure glowing white (zero square box)
    if (iconImg && iconImg.width && iconImg.height) {
      const iconBox = Math.round(r * 1.38);
      const tmp = createCanvas(iconBox, iconBox);
      const tctx = tmp.getContext("2d");
      drawImageContain(tctx, iconImg, 0, 0, iconBox, iconBox, 0.5, 0.5);
      tctx.globalCompositeOperation = "source-atop";
      tctx.fillStyle = "#ffffff";
      tctx.fillRect(0, 0, iconBox, iconBox);

      ctx.shadowColor = "rgba(0, 0, 0, 0.72)";
      ctx.shadowBlur = 5;
      ctx.shadowOffsetY = 1.5;
      ctx.drawImage(tmp, cx - iconBox / 2, cy - iconBox / 2);
    } else {
      drawStar(ctx, cx, cy, r * 0.52, r * 0.24, "#ffffff");
    }
    ctx.restore();
  };

  const drawBrushWatermark = (ctx, text, centerX, centerY, maxWidth) => {
    const label = String(text || "")
      .trim()
      .toUpperCase();
    if (!label) return;
    const hasRoadRage = ensureBrushFont();
    const fontFamily = hasRoadRage
      ? "RoadRage, Impact, Bahnschrift, Arial"
      : 'Impact, "Segoe Print", Arial';

    // Auto-size extra-large and bold so it commands the upper-right sky cleanly
    let fontSize = 176;
    ctx.save();
    while (fontSize > 60) {
      ctx.font = `${fontSize}px ${fontFamily}`;
      if (ctx.measureText(label).width <= maxWidth) break;
      fontSize -= 4;
    }

    // Forward calligraphic slant (-0.16 horizontal shear) + slight upward tilt (-0.075)
    ctx.transform(1, -0.075, -0.16, 1, centerX, centerY);
    ctx.font = `${fontSize}px ${fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.miterLimit = 2;

    // Heavy cobalt 3D drop extrusion (matching rough street-brush look)
    ctx.save();
    ctx.shadowColor = "rgba(8, 26, 72, 0.88)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetX = 6;
    ctx.shadowOffsetY = 8;
    ctx.lineWidth = Math.max(11, Math.round(fontSize * 0.13));
    ctx.strokeStyle = "#0e3282";
    ctx.strokeText(label, 0, 0);
    ctx.restore();

    // Secondary crisp royal-blue rim stroke
    ctx.lineWidth = Math.max(6, Math.round(fontSize * 0.08));
    ctx.strokeStyle = "#1b55c7";
    ctx.strokeText(label, 0, 0);

    // Bright frosty white-to-ice-blue fill
    const fillGrad = ctx.createLinearGradient(
      0,
      -fontSize * 0.45,
      0,
      fontSize * 0.45,
    );
    fillGrad.addColorStop(0, "#ffffff");
    fillGrad.addColorStop(0.62, "#eef7ff");
    fillGrad.addColorStop(1, "#c2e3ff");
    ctx.fillStyle = fillGrad;
    ctx.fillText(label, 0, 0);
    ctx.restore();
  };

  const drawFacePortrait = (ctx, img, x, y, size, isTallSkin = false) => {
    if (!img || !img.width || !img.height) return;
    if (isTallSkin && img.height > img.width * 1.15) {
      // Tight upper-face crop for tall MLBB vertical skin portraits
      const sw = img.width * 0.84;
      const sh = sw;
      const sx = (img.width - sw) * 0.5;
      const sy = Math.max(0, Math.min(img.height - sh, img.height * 0.06));
      ctx.drawImage(img, sx, sy, sw, sh, x, y, size, size);
      return;
    }
    drawImageCover(ctx, img, x, y, size, size, 0.5, 0.25);
  };

  const drawMattePanel = (ctx, x, y, w, h, radius = 14, opts = {}) => {
    ctx.save();
    roundRectPath(ctx, x, y, w, h, radius);
    if (opts.gradient) {
      const g = ctx.createLinearGradient(x, y, x, y + h);
      g.addColorStop(0, opts.fillTop || PALETTE.surface);
      g.addColorStop(1, opts.fillBot || PALETTE.surfaceDeep);
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = opts.fill || PALETTE.surface;
    }
    ctx.fill();
    ctx.lineWidth = opts.lineWidth || 1;
    ctx.strokeStyle = opts.stroke || PALETTE.hairline;
    ctx.stroke();

    if (opts.topHighlight) {
      ctx.beginPath();
      ctx.moveTo(x + radius, y + 0.8);
      ctx.lineTo(x + w - radius, y + 0.8);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
  };

  const shortSeriesLabel = (name) => {
    const map = {
      "Attack on Titan": "AoT",
      Transformers: "Transf.",
      "Jujutsu Kaisen": "JJK",
      "Hunter x Hunter": "HxH",
      "The Aspirants": "Aspirants",
      "The Exorcists": "Exorcists",
      "Annual StarLight": "Annual SL",
      "Collector Titans": "Titans",
      "Blazing Bounties": "Blazing",
      "Dragon Tamer": "Dragon",
      "Dawning Stars": "Dawning",
      "Kishin Densetsu": "Kishin",
    };
    return map[name] || name;
  };

  const formatCompact = (n) => {
    const num = Number(n) || 0;
    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
    if (num >= 1000) return `${(num / 1000).toFixed(1)}k`;
    return num.toLocaleString("id-ID");
  };

  const wrColorOf = (wr) => {
    const n = Number(wr);
    if (!Number.isFinite(n)) return PALETTE.textPrimary;
    if (n >= 55) return PALETTE.wrHigh;
    if (n >= 50) return PALETTE.wrMid;
    return PALETTE.wrLow;
  };

  /**
   * Render poster showcase PNG akun MLBB dengan hierarki visual rapi,
   * player avatar border resmi, Collector + Rank Emblem resmi, 6 Role Emblem dari data match asli,
   * 8 Top Hero, strip badge seri langka, dan grid skin bertag resmi.
   *
   * @param {Object} stalkData - Hasil stalk(..., { withSkins: true })
   * @param {Object} [options] - { outputPath, cols, limit, watermark, bgHero, includePainted, includeTrial }
   * @returns {Promise<Object>}
   */
  const renderMlbbPoster = async (stalkData, options = {}) => {
    if (options.watermark) {
      await ensureBrushFontReady();
    }
    const profile = stalkData?.profile || {};
    const stats = stalkData?.stats || {};
    const skinPayload = stalkData?.skins || {};
    const allSkins = Array.isArray(skinPayload.skins) ? skinPayload.skins : [];

    const cols = Math.max(5, Math.min(12, Number(options.cols) || 10));
    const maxSkins =
      options.limit === 0
        ? Infinity
        : Number.isFinite(options.limit) && options.limit > 0
          ? options.limit
          : 50;

    let displaySkins = allSkins.filter(
      (s) => s && s.image && (options.includeTrial || !s.isTrial),
    );
    if (!options.includePainted) {
      displaySkins = displaySkins.filter((s) => !s.isPainted);
    }
    displaySkins = displaySkins.slice(0, maxSkins);

    // Index player's resolved skins by skinId so Top 8 Heroes show the exact skin currently equipped
    const skinById = new Map();
    for (const sk of allSkins) {
      if (sk && sk.skinId) skinById.set(Number(sk.skinId), sk);
    }

    // Always preserve up to 8 top heroes for poster right panel even if CLI --top=N trimmed stats.topHeroes
    let topHeroes = Array.isArray(stats.topHeroes)
      ? stats.topHeroes.slice(0, 8)
      : [];
    if (
      topHeroes.length < 8 &&
      Array.isArray(stats.heroes) &&
      stats.heroes.length > topHeroes.length
    ) {
      topHeroes = [...stats.heroes]
        .filter((h) => h && h.matches > 0)
        .sort((a, b) => b.matches - a.matches || b.winRate - a.winRate)
        .slice(0, 8);
    }
    topHeroes = topHeroes.map((h) => {
      const equipped = h.skinId ? skinById.get(Number(h.skinId)) : null;
      return {
        ...h,
        equippedSkinImage: equipped?.image || h.skinImage || null,
        equippedSkinName: equipped?.name || h.skinName || null,
      };
    });

    const roleEmblems =
      Array.isArray(stats.roleEmblems) && stats.roleEmblems.length === 6
        ? stats.roleEmblems
        : DEFAULT_ROLE_EMBLEMS;

    const bannerSkin = pickBannerSkin(allSkins, topHeroes, options.bgHero);

    // Collect up to 6 rare/collab series badges for the clean middle-bottom showcase module
    const badgeShowcase = [];
    const seenSeries = new Set();
    for (const sk of allSkins) {
      if (!sk || sk.isTrial || sk.isPainted || !sk.badgeUrl) continue;
      const key = sk.series || sk.label || sk.badge?.name;
      if (!key || seenSeries.has(key)) continue;
      if (
        sk.isCollab ||
        sk.isRareSeries ||
        String(sk.rarity || "").toLowerCase() === "supreme"
      ) {
        seenSeries.add(key);
        const count = allSkins.filter(
          (x) => !x.isTrial && !x.isPainted && (x.series || x.label) === key,
        ).length;
        badgeShowcase.push({
          name: key,
          count,
          url: sk.badgeUrl,
          isCollab: Boolean(sk.isCollab),
          isLegend:
            String(sk.rarity || "").toLowerCase() === "supreme" ||
            key.toLowerCase() === "legend",
        });
      }
      if (badgeShowcase.length >= 6) break;
    }

    const avatarBorderUrl =
      profile.avatar?.borderUrl || profile.avatarBorderUrl || null;
    const highestRankObj = profile.highestRank || null;
    const highestRankBadgeUrl =
      highestRankObj?.badgeUrl || profile.rank?.badgeUrl || null;
    const collectorBadgeUrl = profile.collection?.tier?.badgeUrl || null;
    const laneMastery = profile.laneMastery || null;
    const primaryStyle = laneMastery?.primary || null;

    // Deduplicate all image URLs to fetch in one concurrent pass
    const urlSet = new Set();
    if (bannerSkin?.illustration) urlSet.add(bannerSkin.illustration);
    if (profile.avatarUrl) urlSet.add(profile.avatarUrl);
    if (avatarBorderUrl) urlSet.add(avatarBorderUrl);
    if (collectorBadgeUrl) urlSet.add(collectorBadgeUrl);
    if (highestRankBadgeUrl) urlSet.add(highestRankBadgeUrl);
    if (primaryStyle?.icon) urlSet.add(primaryStyle.icon);
    for (const r of roleEmblems) {
      if (r.icon) urlSet.add(r.icon);
    }
    for (const h of topHeroes) {
      if (h.equippedSkinImage) urlSet.add(h.equippedSkinImage);
      if (h.heroIcon) urlSet.add(h.heroIcon);
    }
    for (const b of badgeShowcase) {
      if (b.url) urlSet.add(b.url);
    }
    for (const sk of displaySkins) {
      if (sk.image) urlSet.add(sk.image);
      if (sk.badgeUrl) urlSet.add(sk.badgeUrl);
    }

    const imgMap = new Map();
    const poolLimit = urlSet.size > 100 ? 16 : 12;
    await runWithConcurrency(Array.from(urlSet), poolLimit, async (u) => {
      const img = await fetchImageSafe(u, options.imageTimeout || 12000);
      if (img) imgMap.set(u, img);
    });

    // Canvas & grid geometry
    const W = 1600;
    const PAD_X = 28;
    const HEADER_H = 656;
    const SECTION_BAR_H = 62;
    const GAP_X = 10;
    const GAP_Y = 10;
    const innerW = W - PAD_X * 2;
    const cardW = Math.floor((innerW - GAP_X * (cols - 1)) / cols);
    const cardH = Math.round(cardW * 1.62);
    const rows =
      displaySkins.length > 0 ? Math.ceil(displaySkins.length / cols) : 0;
    const gridH = rows > 0 ? rows * cardH + (rows - 1) * GAP_Y : 0;
    const FOOTER_H = 52;
    const gridStartY = HEADER_H + SECTION_BAR_H;
    const H = gridStartY + (gridH > 0 ? gridH + 22 : 16) + FOOTER_H;

    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext("2d");

    // 1. Bright MLBB In-Game Royal Blue Ground with subtle luminous lift
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, PALETTE.bgTop);
    bgGrad.addColorStop(0.38, PALETTE.bgMid);
    bgGrad.addColorStop(1, PALETTE.bgBot);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    const gridAmbient = ctx.createRadialGradient(
      W * 0.5,
      HEADER_H + 140,
      80,
      W * 0.5,
      HEADER_H + 140,
      1020,
    );
    gridAmbient.addColorStop(0, "rgba(92, 162, 255, 0.24)");
    gridAmbient.addColorStop(1, "rgba(27, 70, 158, 0)");
    ctx.fillStyle = gridAmbient;
    ctx.fillRect(0, HEADER_H, W, H - HEADER_H);

    // 2. Hero Splash Art Banner framed in a right-biased showcase stage with light vivid royal-blue feathering
    const bannerImg = bannerSkin?.illustration
      ? imgMap.get(bannerSkin.illustration)
      : null;
    if (bannerImg) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, HEADER_H + 24);
      ctx.clip();

      const stageX = 430;
      const stageW = W - stageX;
      drawImageCover(
        ctx,
        bannerImg,
        stageX,
        0,
        stageW,
        HEADER_H + 24,
        0.5,
        0.18,
      );

      // Smooth royal-blue feather on left edge; completely clear hero window on the right
      const sideFade = ctx.createLinearGradient(0, 0, W, 0);
      sideFade.addColorStop(0, PALETTE.bgTop);
      sideFade.addColorStop(0.27, PALETTE.bgTop);
      sideFade.addColorStop(0.42, "rgba(27, 70, 158, 0.68)");
      sideFade.addColorStop(0.54, "rgba(27, 70, 158, 0.22)");
      sideFade.addColorStop(0.66, "rgba(27, 70, 158, 0)");
      sideFade.addColorStop(0.9, "rgba(27, 70, 158, 0.04)");
      sideFade.addColorStop(1, "rgba(22, 56, 132, 0.20)");
      ctx.fillStyle = sideFade;
      ctx.fillRect(0, 0, W, HEADER_H + 24);

      const topFade = ctx.createLinearGradient(0, 0, 0, 96);
      topFade.addColorStop(0, "rgba(22, 56, 130, 0.34)");
      topFade.addColorStop(1, "rgba(22, 56, 130, 0)");
      ctx.fillStyle = topFade;
      ctx.fillRect(0, 0, W, 96);

      const botFade = ctx.createLinearGradient(
        0,
        HEADER_H - 120,
        0,
        HEADER_H + 24,
      );
      botFade.addColorStop(0, "rgba(27, 70, 158, 0)");
      botFade.addColorStop(0.75, "rgba(27, 70, 158, 0.80)");
      botFade.addColorStop(1, PALETTE.bgTop);
      ctx.fillStyle = botFade;
      ctx.fillRect(0, HEADER_H - 120, W, 144);
      ctx.restore();
    }

    // 3. Top-Left Player Identity Header with Official MLBB Avatar Border PNG
    const frameX = 24;
    const frameY = 16;
    const frameSize = 108;
    const avatarImg =
      (profile.avatarUrl && imgMap.get(profile.avatarUrl)) ||
      (topHeroes[0]?.heroIcon && imgMap.get(topHeroes[0].heroIcon)) ||
      null;
    const borderImg = avatarBorderUrl ? imgMap.get(avatarBorderUrl) : null;
    const fallbackInitials = String(profile.name || "ML")
      .slice(0, 2)
      .toUpperCase();
    const composedAvatar = borderImg
      ? composeBorderedAvatar(avatarImg, borderImg, fallbackInitials)
      : null;

    if (composedAvatar) {
      drawImageContain(
        ctx,
        composedAvatar,
        frameX,
        frameY,
        frameSize,
        frameSize,
        0.5,
        0.5,
      );
    } else {
      const avRect = {
        x: frameX + 6,
        y: frameY + 6,
        w: frameSize - 12,
        h: frameSize - 12,
        r: 10,
      };
      ctx.save();
      roundRectPath(ctx, avRect.x, avRect.y, avRect.w, avRect.h, avRect.r);
      ctx.fillStyle = "#0d1c3d";
      ctx.fill();
      ctx.clip();
      if (avatarImg) {
        drawImageCover(
          ctx,
          avatarImg,
          avRect.x,
          avRect.y,
          avRect.w,
          avRect.h,
          0.5,
          0.5,
        );
      } else {
        ctx.fillStyle = "#182f60";
        ctx.fillRect(avRect.x, avRect.y, avRect.w, avRect.h);
        ctx.fillStyle = PALETTE.textPrimary;
        ctx.font = 'bold 30px Bahnschrift, "Segoe UI", Arial';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(
          fallbackInitials,
          avRect.x + avRect.w / 2,
          avRect.y + avRect.h / 2,
        );
      }
      ctx.restore();

      roundRectPath(ctx, avRect.x, avRect.y, avRect.w, avRect.h, avRect.r);
      ctx.lineWidth = 2;
      ctx.strokeStyle = PALETTE.gold;
      ctx.stroke();
    }

    // Player Name + Verified Pill + Sub-metadata (leaves clean room at x: 516..736 for Lane Style Plate when available)
    const nameX = frameX + frameSize + 14;
    const hasLanePlate = Boolean(primaryStyle);
    const nameMaxW = hasLanePlate ? (profile.certified ? 260 : 340) : 430;
    const metaMaxW = hasLanePlate ? 340 : 580;

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.save();
    ctx.shadowColor = "rgba(8, 22, 60, 0.72)";
    ctx.shadowBlur = 6;
    ctx.fillStyle = PALETTE.textPrimary;
    ctx.font = 'bold 31px Bahnschrift, "Segoe UI", Arial';
    const displayPlayerName = ellipsize(
      ctx,
      profile.name || `Player ${profile.roleId || ""}`,
      nameMaxW,
    );
    ctx.fillText(displayPlayerName, nameX, 54);
    const nameW = ctx.measureText(displayPlayerName).width;
    ctx.restore();

    if (profile.certified) {
      const vx = nameX + nameW + 10;
      const vy = 32;
      roundRectPath(ctx, vx, vy, 72, 22, 11);
      ctx.fillStyle = PALETTE.goldTint;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = PALETTE.goldHairline;
      ctx.stroke();
      ctx.fillStyle = PALETTE.goldLight;
      ctx.font = 'bold 11px Bahnschrift, "Segoe UI", Arial';
      ctx.fillText("VERIFIED", vx + 12, vy + 15);
    }

    const locText = profile.location?.length
      ? profile.location.join(", ")
      : (profile.countryCode || "").toUpperCase();
    const genderText =
      profile.gender === 1 ? "Male" : profile.gender === 2 ? "Female" : "";
    const metaParts = [
      `ID ${profile.roleId || "-"} (${profile.zoneId || "-"})`,
      profile.level ? `Lv.${profile.level}` : null,
      genderText || null,
      locText || null,
    ].filter(Boolean);
    ctx.fillStyle = PALETTE.textSecondary;
    ctx.font = '600 14px Bahnschrift, "Segoe UI", Arial';
    ctx.fillText(ellipsize(ctx, metaParts.join(" · "), metaMaxW), nameX, 80);

    const sqText =
      profile.squad && (profile.squad.name || profile.squad.tag)
        ? `[${profile.squad.tag || "SQ"}] ${profile.squad.name || ""}`.trim()
        : null;
    let sub2X = nameX;
    const sub2LimitX = nameX + metaMaxW;
    if (sqText) {
      ctx.fillStyle = PALETTE.goldLight;
      ctx.font = 'bold 13.5px Bahnschrift, "Segoe UI", Arial';
      const sqDraw = ellipsize(ctx, sqText, hasLanePlate ? 175 : 260);
      ctx.fillText(sqDraw, sub2X, 104);
      sub2X += ctx.measureText(sqDraw).width + 10;
    }
    const socialParts = [
      `Followers ${formatCompact(profile.followers)}`,
      `Likes ${formatCompact(profile.likes)}`,
      !hasLanePlate ? `Credit ${profile.creditScore || 100}` : null,
    ].filter(Boolean);
    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = '500 13px Bahnschrift, "Segoe UI", Arial';
    ctx.fillText(
      ellipsize(ctx, socialParts.join(" · "), Math.max(80, sub2LimitX - sub2X)),
      sub2X,
      104,
    );

    // Official MLBB Lane Mastery Style Plate (Guardian / Archmage / Slayer / Titan / Deadeye / Paragon from P[134])
    if (primaryStyle) {
      const lpX = 498;
      const lpY = 34;
      const lpW = 238;
      const lpH = 72;
      const styleColors =
        LANE_STYLE_COLORS[primaryStyle.key] || LANE_STYLE_COLORS.roam;
      drawMattePanel(ctx, lpX, lpY, lpW, lpH, 12, {
        gradient: true,
        fillTop: "rgba(48, 114, 228, 0.92)",
        fillBot: "rgba(28, 70, 158, 0.96)",
        stroke: "rgba(232, 244, 255, 0.86)",
        lineWidth: 1.6,
        topHighlight: true,
      });

      const laneIconImg = primaryStyle.icon
        ? imgMap.get(primaryStyle.icon)
        : null;
      drawLaneStyleMedallion(
        ctx,
        primaryStyle.key,
        laneIconImg,
        lpX + 38,
        lpY + lpH / 2,
        62,
      );

      const textStartX = lpX + 76;
      const textMaxW = lpW - 86;
      ctx.textAlign = "left";
      ctx.fillStyle = "#ffffff";
      // Auto-fit full title (e.g. "Guardian Level 6", "Archmage Level 5") cleanly without ugly ellipsis truncation
      let titleSize = 20.5;
      while (titleSize > 14.5) {
        ctx.font = `bold ${titleSize}px Bahnschrift, "Segoe UI", Arial`;
        if (ctx.measureText(primaryStyle.fullName).width <= textMaxW) break;
        titleSize -= 0.5;
      }
      ctx.fillText(primaryStyle.fullName, textStartX, lpY + 34);

      ctx.fillStyle = styleColors.rimLight;
      ctx.font = '600 13.5px Bahnschrift, "Segoe UI", Arial';
      ctx.fillText(
        ellipsize(
          ctx,
          `${primaryStyle.lane}  ·  ${primaryStyle.points} pts`,
          textMaxW,
        ),
        textStartX,
        lpY + 56,
      );
    }

    // Extra-Large Tilted Rough-Brush Watermark across upper-right sky above Top 3 Heroes
    const rightEdge = W - PAD_X;
    if (options.watermark) {
      drawBrushWatermark(ctx, options.watermark, 1278, 102, 570);
    }

    // 4. Left Focal Pillar: Unified Collector Tier + Official Highest Rank Showcase with recessed inner podium cards
    const colX = PAD_X;
    const colY = 140;
    const colW = 300;
    const colH = 496;
    const colCx = colX + colW / 2;

    drawMattePanel(ctx, colX, colY, colW, colH, 16, {
      gradient: true,
      fillTop: "rgba(32, 78, 168, 0.84)",
      fillBot: "rgba(20, 52, 122, 0.90)",
      stroke: PALETTE.goldHairline,
      lineWidth: 1.3,
      topHighlight: true,
    });

    // Recessed inner podium card 1 (Collector Tier) & card 2 (Highest Rank)
    drawMattePanel(ctx, colX + 12, colY + 12, colW - 24, 260, 12, {
      fill: PALETTE.recessed,
      stroke: PALETTE.hairlineSoft,
    });
    drawMattePanel(ctx, colX + 12, colY + 282, colW - 24, 202, 12, {
      fill: PALETTE.recessed,
      stroke: PALETTE.hairlineSoft,
    });

    // Top Half: Collector Emblem + Tier + Points (Glow Focal Point #1 of 2)
    ctx.save();
    roundRectPath(ctx, colX + 12, colY + 12, colW - 24, 260, 12);
    ctx.clip();
    const aura1 = ctx.createRadialGradient(
      colCx,
      colY + 114,
      10,
      colCx,
      colY + 114,
      104,
    );
    aura1.addColorStop(0, "rgba(232, 190, 102, 0.28)");
    aura1.addColorStop(0.6, "rgba(232, 190, 102, 0.06)");
    aura1.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = aura1;
    ctx.fillRect(colX + 12, colY + 12, colW - 24, 240);
    ctx.restore();

    // Bottom Half Focal Glow #2 of 2 (behind Rank Emblem)
    ctx.save();
    roundRectPath(ctx, colX + 12, colY + 282, colW - 24, 202, 12);
    ctx.clip();
    const aura2 = ctx.createRadialGradient(
      colCx,
      colY + 356,
      8,
      colCx,
      colY + 356,
      66,
    );
    aura2.addColorStop(0, "rgba(232, 190, 102, 0.22)");
    aura2.addColorStop(0.65, "rgba(232, 190, 102, 0.05)");
    aura2.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = aura2;
    ctx.fillRect(colX + 12, colY + 282, colW - 24, 150);
    ctx.restore();

    ctx.textAlign = "center";
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 11px Bahnschrift, "Segoe UI", Arial';
    ctx.fillText("COLLECTOR TIER", colCx, colY + 32);

    const coll = profile.collection || {};
    const collectorImg = collectorBadgeUrl
      ? imgMap.get(collectorBadgeUrl)
      : null;
    if (collectorImg) {
      drawImageContain(
        ctx,
        collectorImg,
        colCx - 77,
        colY + 39,
        154,
        154,
        0.5,
        0.5,
      );
    }

    const tierTitle = coll.tier
      ? coll.tier.fullNameId
      : `Collector Lv.${coll.level || "-"}`;
    ctx.fillStyle = PALETTE.textPrimary;
    ctx.font = 'bold 21px Bahnschrift, "Segoe UI", Arial';
    ctx.fillText(ellipsize(ctx, tierTitle, colW - 40), colCx, colY + 219);

    const ptsVal = coll.points ? coll.points.toLocaleString("id-ID") : "-";
    roundRectPath(ctx, colX + 58, colY + 231, colW - 116, 29, 14.5);
    ctx.fillStyle = PALETTE.goldTint;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = PALETTE.goldHairline;
    ctx.stroke();
    ctx.fillStyle = PALETTE.goldLight;
    ctx.font = 'bold 15.5px Bahnschrift, "Segoe UI", Arial';
    ctx.fillText(`${ptsVal} pts`, colCx, colY + 250.5);

    // Bottom Half: Official Highest Rank Emblem + Mythic Stars + Current Rank + Est. DM
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 11px Bahnschrift, "Segoe UI", Arial';
    ctx.fillText("RANK TERTINGGI", colCx, colY + 303);

    const rankImg = highestRankBadgeUrl
      ? imgMap.get(highestRankBadgeUrl)
      : null;
    if (rankImg) {
      drawImageContain(ctx, rankImg, colCx - 43, colY + 310, 86, 86, 0.5, 0.5);
    }

    const highestRankRaw =
      highestRankObj?.fullName || profile.rank?.fullName || "-";
    const curRank = profile.rank?.fullName || "-";
    if (highestRankObj && Number(highestRankObj.stars) > 0) {
      const tierNameOnly = String(
        highestRankObj.name || highestRankRaw.replace(/\s*★\d+/, ""),
      ).trim();
      const starText = String(highestRankObj.stars);
      ctx.font = 'bold 18.5px Bahnschrift, "Segoe UI", Arial';
      const nameWidth = ctx.measureText(tierNameOnly).width;
      const starWidth = ctx.measureText(starText).width;
      const gap1 = 9;
      const starDiameter = 14;
      const gap2 = 6;
      const totalW = nameWidth + gap1 + starDiameter + gap2 + starWidth;
      const startX = colCx - totalW / 2;

      ctx.textAlign = "left";
      ctx.fillStyle = PALETTE.textPrimary;
      ctx.fillText(tierNameOnly, startX, colY + 422);
      drawStar(
        ctx,
        startX + nameWidth + gap1 + starDiameter / 2,
        colY + 415.5,
        7.2,
        3.2,
        PALETTE.goldLight,
      );
      ctx.fillStyle = PALETTE.goldLight;
      ctx.fillText(
        starText,
        startX + nameWidth + gap1 + starDiameter + gap2,
        colY + 422,
      );
      ctx.textAlign = "center";
    } else {
      ctx.fillStyle = PALETTE.textPrimary;
      ctx.font = 'bold 18.5px Bahnschrift, "Segoe UI", Arial';
      ctx.fillText(
        ellipsize(ctx, highestRankRaw.replace(/★/g, "*"), colW - 40),
        colCx,
        colY + 422,
      );
    }

    ctx.fillStyle = PALETTE.textSecondary;
    ctx.font = '500 12.5px Bahnschrift, "Segoe UI", Arial';
    ctx.fillText(`Saat Ini: ${curRank}`, colCx, colY + 446);

    const estDm = skinPayload.analytics?.valuation?.estimatedDiamonds;
    const estLine = estDm
      ? `Est. Koleksi ~${estDm.toLocaleString("id-ID")} DM`
      : `Collector Level ${coll.level || "-"}`;
    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = '600 11.5px Bahnschrift, "Segoe UI", Arial';
    ctx.fillText(estLine, colCx, colY + 468);

    // 5. Middle Column (x: 344, y: 140, w: 392, h: 496)
    // Unified layered card system: outer matte shell + recessed inner sub-cards across all 3 modules
    const midX = colX + colW + 16;
    const midW = 392;

    // Module A: 2x2 Recessed Spec Sub-Cards (y: 140..304, h: 164)
    const specY = 140;
    const specH = 164;
    drawMattePanel(ctx, midX, specY, midW, specH, 14, { topHighlight: true });

    const subPad = 10;
    const subGap = 8;
    const subW = Math.floor((midW - subPad * 2 - subGap) / 2);
    const subH = Math.floor((specH - subPad * 2 - subGap) / 2);
    const permCount =
      skinPayload.analytics?.counts?.permanent ?? profile.skinCount ?? 0;
    const paintedCount = skinPayload.analytics?.counts?.painted ?? 0;
    const rankedMode = stats.modes?.ranked;
    const wrVal = rankedMode ? rankedMode.winRate : stats.winRate;
    const wrMatches = rankedMode ? rankedMode.matches : stats.totalMatches;
    const ageText = profile.accountAge?.text || "-";
    const regDateShort = profile.registeredAtWib
      ? profile.registeredAtWib.slice(0, 10)
      : "-";

    const specCells = [
      {
        cx: midX + subPad,
        cy: specY + subPad,
        eyebrow: "KOLEKSI SKIN",
        value: String(profile.skinCount ?? permCount),
        unit: "Skin",
        valueColor: PALETTE.textPrimary,
        valueFont: 'bold 23px Bahnschrift, "Segoe UI", Arial',
        sub:
          paintedCount > 0
            ? `Termasuk ${paintedCount} Painted`
            : `${permCount} Permanen`,
        subColor: PALETTE.textMuted,
      },
      {
        cx: midX + subPad + subW + subGap,
        cy: specY + subPad,
        eyebrow: "KOLEKSI HERO",
        value: String(profile.heroCount || "-"),
        unit: "Hero",
        valueColor: PALETTE.textPrimary,
        valueFont: 'bold 23px Bahnschrift, "Segoe UI", Arial',
        sub: `Total ${(stats.totalMatches || 0).toLocaleString("id-ID")} Match`,
        subColor: PALETTE.textMuted,
      },
      {
        cx: midX + subPad,
        cy: specY + subPad + subH + subGap,
        eyebrow: rankedMode ? "WIN RATE RANKED" : "WIN RATE TOTAL",
        value: `${wrVal ?? "-"}%`,
        unit: "",
        valueColor: wrColorOf(wrVal),
        valueFont: 'bold 22px Bahnschrift, "Segoe UI", Arial',
        sub: `${(wrMatches || 0).toLocaleString("id-ID")} Match · All ${stats.winRate ?? "-"}%`,
        subColor: PALETTE.textMuted,
      },
      {
        cx: midX + subPad + subW + subGap,
        cy: specY + subPad + subH + subGap,
        eyebrow: "USIA AKUN (EST.)",
        value: ageText,
        unit: "",
        valueColor: PALETTE.textPrimary,
        valueFont: 'bold 17.5px Bahnschrift, "Segoe UI", Arial',
        sub: `${regDateShort}${profile.accountAge?.isOgPre2019 ? " · OG <2019" : ""}`,
        subColor: profile.accountAge?.isOgPre2019
          ? PALETTE.goldLight
          : PALETTE.textMuted,
      },
    ];

    for (const cell of specCells) {
      drawMattePanel(ctx, cell.cx, cell.cy, subW, subH, 10, {
        fill: PALETTE.recessed,
        stroke: PALETTE.hairlineSoft,
      });
      ctx.textAlign = "left";
      ctx.fillStyle = PALETTE.textMuted;
      ctx.font = 'bold 10px Bahnschrift, "Segoe UI", Arial';
      ctx.fillText(cell.eyebrow, cell.cx + 12, cell.cy + 18);

      ctx.fillStyle = cell.valueColor;
      ctx.font = cell.valueFont;
      const fittedVal = ellipsize(
        ctx,
        cell.value,
        subW - (cell.unit ? 52 : 22),
      );
      ctx.fillText(fittedVal, cell.cx + 12, cell.cy + 43);
      if (cell.unit) {
        const vw = ctx.measureText(fittedVal).width;
        ctx.fillStyle = PALETTE.textMuted;
        ctx.font = '600 12px Bahnschrift, "Segoe UI", Arial';
        ctx.fillText(cell.unit, cell.cx + 12 + vw + 5, cell.cy + 42);
      }
      ctx.fillStyle = cell.subColor;
      ctx.font = '500 10.5px Bahnschrift, "Segoe UI", Arial';
      ctx.fillText(
        ellipsize(ctx, cell.sub, subW - 22),
        cell.cx + 12,
        cell.cy + 59,
      );
    }

    // Module B: 6 Official Role Emblems Strip (y: 316..478, h: 162)
    const roleY = 316;
    const roleH = 162;
    drawMattePanel(ctx, midX, roleY, midW, roleH, 14, { topHighlight: true });

    const primaryRole = roleEmblems.find((r) => r.isPrimary) || roleEmblems[0];
    ctx.textAlign = "left";
    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = 'bold 10.5px Bahnschrift, "Segoe UI", Arial';
    ctx.fillText("STATISTIK ROLE HERO", midX + 14, roleY + 22);
    ctx.textAlign = "right";
    ctx.fillStyle = PALETTE.goldLight;
    ctx.font = '600 11px Bahnschrift, "Segoe UI", Arial';
    const roleMetaRight =
      primaryRole && primaryRole.matches > 0
        ? `Main: ${primaryRole.name} (${primaryRole.sharePct || 0}% Match)`
        : "Match & WR per Role";
    ctx.fillText(roleMetaRight, midX + midW - 14, roleY + 22);

    const slotGap = 6;
    const slotPadX = 13;
    const slotW = Math.floor((midW - slotPadX * 2 - slotGap * 5) / 6);
    const slotH = 114;
    const slotTopY = roleY + 34;

    roleEmblems.slice(0, 6).forEach((role, idx) => {
      const sx = midX + slotPadX + idx * (slotW + slotGap);
      const isTop = Boolean(role.isPrimary) || (idx === 0 && role.matches > 0);
      drawMattePanel(ctx, sx, slotTopY, slotW, slotH, 10, {
        fill: isTop ? "rgba(232, 190, 102, 0.11)" : PALETTE.subTile,
        stroke: isTop ? PALETTE.goldHairline : PALETTE.hairlineSoft,
        lineWidth: 1,
      });

      const rImg = role.icon ? imgMap.get(role.icon) : null;
      if (rImg) {
        drawImageContain(
          ctx,
          rImg,
          sx + (slotW - 38) / 2,
          slotTopY + 9,
          38,
          38,
          0.5,
          0.5,
        );
      }

      ctx.textAlign = "center";
      const shortLbl =
        ROLE_SHORT_LABELS[role.key] || role.shortName || role.name;
      ctx.fillStyle = isTop ? PALETTE.goldLight : PALETTE.textSecondary;
      ctx.font = '600 10.5px Bahnschrift, "Segoe UI", Arial';
      ctx.fillText(shortLbl, sx + slotW / 2, slotTopY + 64);

      ctx.fillStyle =
        role.matches > 0 ? PALETTE.textPrimary : PALETTE.textMuted;
      ctx.font = 'bold 13px Bahnschrift, "Segoe UI", Arial';
      ctx.fillText(formatCompact(role.matches), sx + slotW / 2, slotTopY + 84);

      ctx.fillStyle =
        role.matches > 0 ? wrColorOf(role.winRate) : PALETTE.textMuted;
      ctx.font = '600 10px Bahnschrift, "Segoe UI", Arial';
      ctx.fillText(
        role.matches > 0 ? `${Number(role.winRate).toFixed(1)}%` : "-",
        sx + slotW / 2,
        slotTopY + 102,
      );
    });

    // Module C: Rare Series & Collab Badges (y: 490..636, h: 146)
    const serY = 490;
    const serH = 146;
    drawMattePanel(ctx, midX, serY, midW, serH, 14);

    const q = coll.qualities || {};
    const collabTotal = skinPayload.analytics?.collab?.total || 0;
    ctx.textAlign = "left";
    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = 'bold 10.5px Bahnschrift, "Segoe UI", Arial';
    ctx.fillText("SERI LANGKA & KOLABORASI", midX + 14, serY + 22);
    ctx.textAlign = "right";
    ctx.fillStyle = PALETTE.gold;
    ctx.font = '600 11px Bahnschrift, "Segoe UI", Arial';
    const serMetaParts = [
      q.legend ? `Legend ${q.legend}` : null,
      q.grand ? `Grand ${q.grand}` : null,
      collabTotal ? `Collab ${collabTotal}` : null,
    ].filter(Boolean);
    ctx.fillText(
      serMetaParts.join(" · ") || "Koleksi Skin",
      midX + midW - 14,
      serY + 22,
    );

    if (badgeShowcase.length > 0) {
      const bTileTopY = serY + 34;
      const bTileH = 98;
      badgeShowcase.slice(0, 6).forEach((b, idx) => {
        const tx = midX + slotPadX + idx * (slotW + slotGap);
        const isHighlight = b.isLegend || b.isCollab;
        drawMattePanel(ctx, tx, bTileTopY, slotW, bTileH, 10, {
          fill: PALETTE.subTile,
          stroke: isHighlight
            ? "rgba(232, 190, 102, 0.34)"
            : PALETTE.hairlineSoft,
          lineWidth: 1,
        });
        const bImg = imgMap.get(b.url);
        if (bImg) {
          drawImageContain(
            ctx,
            bImg,
            tx + 4,
            bTileTopY + 10,
            slotW - 8,
            38,
            0.5,
            0.5,
          );
        }
        ctx.textAlign = "center";
        ctx.fillStyle = PALETTE.textSecondary;
        ctx.font = '600 10px Bahnschrift, "Segoe UI", Arial';
        ctx.fillText(
          ellipsize(ctx, shortSeriesLabel(b.name), slotW - 6),
          tx + slotW / 2,
          bTileTopY + 66,
        );
        ctx.fillStyle = PALETTE.goldLight;
        ctx.font = 'bold 13.5px Bahnschrift, "Segoe UI", Arial';
        ctx.fillText(`x${b.count}`, tx + slotW / 2, bTileTopY + 86);
      });
    } else {
      const fallbackQuals = [
        ["Exquisite", q.exquisite || 0],
        ["Deluxe", q.deluxe || 0],
        ["Exceptional", q.exceptional || 0],
        ["Common", q.common || 0],
      ];
      const fw = Math.floor((midW - 26 - 18) / 4);
      fallbackQuals.forEach(([label, val], idx) => {
        const fx = midX + 13 + idx * (fw + 6);
        drawMattePanel(ctx, fx, serY + 38, fw, 90, 10, {
          fill: PALETTE.subTile,
          stroke: PALETTE.hairlineSoft,
        });
        ctx.textAlign = "center";
        ctx.fillStyle = PALETTE.textMuted;
        ctx.font = '600 11px Bahnschrift, "Segoe UI", Arial';
        ctx.fillText(label, fx + fw / 2, serY + 68);
        ctx.fillStyle = PALETTE.textPrimary;
        ctx.font = 'bold 22px Bahnschrift, "Segoe UI", Arial';
        ctx.fillText(String(val), fx + fw / 2, serY + 104);
      });
    }

    // 6. Right Panel: Top 8 Favorite Hero Cards using player's actual equipped skin portrait + recessed stats tray
    const heroCardW = 155;
    const heroCardH = 192;
    const heroGap = 10;

    const drawHeroCard = (hero, hx, hy, rankNum) => {
      const isTop3 = rankNum <= 3;
      drawMattePanel(ctx, hx, hy, heroCardW, heroCardH, 12, {
        gradient: true,
        fillTop: "rgba(34, 82, 174, 0.84)",
        fillBot: "rgba(20, 52, 122, 0.90)",
        stroke: isTop3 ? PALETTE.goldHairline : PALETTE.hairline,
        lineWidth: 1.1,
        topHighlight: true,
      });

      // Top-left rank chip
      ctx.save();
      roundRectPath(ctx, hx + 8, hy + 8, 28, 18, 6);
      ctx.fillStyle = isTop3 ? PALETTE.goldTint : "rgba(148, 178, 220, 0.14)";
      ctx.fill();
      ctx.textAlign = "center";
      ctx.fillStyle = isTop3 ? PALETTE.goldLight : PALETTE.textSecondary;
      ctx.font = 'bold 10.5px Bahnschrift, "Segoe UI", Arial';
      ctx.fillText(`#${rankNum}`, hx + 22, hy + 20.5);
      ctx.restore();

      // Circular equipped skin portrait (falls back to default hero icon if hero wears default skin)
      const iconSize = 64;
      const ix = hx + (heroCardW - iconSize) / 2;
      const iy = hy + 13;
      const eqSkinImg = hero.equippedSkinImage
        ? imgMap.get(hero.equippedSkinImage)
        : null;
      const fallbackIconImg = hero.heroIcon ? imgMap.get(hero.heroIcon) : null;

      ctx.save();
      ctx.beginPath();
      ctx.arc(
        ix + iconSize / 2,
        iy + iconSize / 2,
        iconSize / 2,
        0,
        Math.PI * 2,
      );
      ctx.closePath();
      ctx.fillStyle = "#0d1e46";
      ctx.fill();
      ctx.clip();
      if (eqSkinImg) {
        drawFacePortrait(ctx, eqSkinImg, ix, iy, iconSize, true);
      } else if (fallbackIconImg) {
        drawFacePortrait(ctx, fallbackIconImg, ix, iy, iconSize, false);
      }
      ctx.restore();

      ctx.beginPath();
      ctx.arc(
        ix + iconSize / 2,
        iy + iconSize / 2,
        iconSize / 2,
        0,
        Math.PI * 2,
      );
      ctx.lineWidth = isTop3 ? 2 : 1.5;
      ctx.strokeStyle = isTop3 ? PALETTE.gold : "rgba(196, 224, 255, 0.36)";
      ctx.stroke();

      // Hero Name + Equipped Skin subtitle
      ctx.textAlign = "center";
      ctx.fillStyle = PALETTE.textPrimary;
      ctx.font = 'bold 15.5px Bahnschrift, "Segoe UI", Arial';
      ctx.fillText(
        ellipsize(ctx, hero.heroName || `Hero #${hero.heroId}`, heroCardW - 14),
        hx + heroCardW / 2,
        hy + 96,
      );

      const skinLabel = hero.equippedSkinName || "Default Skin";
      ctx.fillStyle = hero.equippedSkinName
        ? PALETTE.goldLight
        : PALETTE.textMuted;
      ctx.font = '600 10px Bahnschrift, "Segoe UI", Arial';
      ctx.fillText(
        ellipsize(ctx, skinLabel, heroCardW - 16),
        hx + heroCardW / 2,
        hy + 111,
      );

      // Recessed inner stats tray for crisp readability
      const trayX = hx + 9;
      const trayY = hy + 120;
      const trayW = heroCardW - 18;
      const trayH = 62;
      drawMattePanel(ctx, trayX, trayY, trayW, trayH, 8, {
        fill: PALETTE.recessed,
        stroke: PALETTE.hairlineSoft,
      });

      ctx.strokeStyle = PALETTE.hairlineSoft;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(trayX + 8, trayY + trayH / 2);
      ctx.lineTo(trayX + trayW - 8, trayY + trayH / 2);
      ctx.stroke();

      const row1Y = trayY + 21;
      const row2Y = trayY + 51;
      ctx.font = '500 11.5px Bahnschrift, "Segoe UI", Arial';
      ctx.textAlign = "left";
      ctx.fillStyle = PALETTE.textMuted;
      ctx.fillText("Match", trayX + 10, row1Y);
      ctx.fillText("Win Rate", trayX + 10, row2Y);

      ctx.textAlign = "right";
      ctx.font = 'bold 12.5px Bahnschrift, "Segoe UI", Arial';
      ctx.fillStyle = PALETTE.textPrimary;
      ctx.fillText(
        Number(hero.matches || 0).toLocaleString("id-ID"),
        trayX + trayW - 10,
        row1Y,
      );
      ctx.fillStyle = wrColorOf(hero.winRate);
      ctx.fillText(`${hero.winRate}%`, trayX + trayW - 10, row2Y);
    };

    const topRowHeroes = topHeroes.slice(0, 3);
    const botRowHeroes = topHeroes.slice(3, 8);
    const topRowY = 242;
    const botRowY = 444;

    // High-contrast recessed pill header for Top 8 Hero section (never blends into bright splash art)
    if (topRowHeroes.length > 0) {
      const hdrLabel = `HERO FAVORIT  ·  TOP ${topHeroes.length}`;
      ctx.font = 'bold 11.5px Bahnschrift, "Segoe UI", Arial';
      const lblW = ctx.measureText(hdrLabel).width;
      const pillW = Math.ceil(lblW + 34);
      const pillH = 26;
      const pillX = rightEdge - pillW;
      const pillY = topRowY - pillH - 10;

      drawMattePanel(ctx, pillX, pillY, pillW, pillH, 8, {
        fill: "rgba(22, 55, 128, 0.90)",
        stroke: PALETTE.goldHairline,
        lineWidth: 1.1,
      });
      ctx.beginPath();
      ctx.arc(pillX + 13, pillY + pillH / 2, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.goldLight;
      ctx.fill();

      ctx.textAlign = "left";
      ctx.fillStyle = PALETTE.textPrimary;
      ctx.fillText(hdrLabel, pillX + 22, pillY + 17);
    }

    const topRowStartX =
      rightEdge -
      (topRowHeroes.length * heroCardW +
        Math.max(0, topRowHeroes.length - 1) * heroGap);
    topRowHeroes.forEach((h, i) =>
      drawHeroCard(h, topRowStartX + i * (heroCardW + heroGap), topRowY, i + 1),
    );

    const botRowStartX =
      rightEdge -
      (botRowHeroes.length * heroCardW +
        Math.max(0, botRowHeroes.length - 1) * heroGap);
    botRowHeroes.forEach((h, i) =>
      drawHeroCard(h, botRowStartX + i * (heroCardW + heroGap), botRowY, i + 4),
    );

    // 7. Structured Full-Width Section Header Card above Skin Grid (replaces plain loose text line)
    const secBarY = HEADER_H;
    const secBarH = 48;
    drawMattePanel(ctx, PAD_X, secBarY, innerW, secBarH, 11, {
      gradient: true,
      fillTop: "rgba(32, 78, 168, 0.88)",
      fillBot: "rgba(22, 55, 128, 0.92)",
      stroke: PALETTE.hairline,
      lineWidth: 1.1,
      topHighlight: true,
    });

    // Warm gold left structural bar
    ctx.save();
    roundRectPath(ctx, PAD_X + 10, secBarY + 10, 4, secBarH - 20, 2);
    ctx.fillStyle = PALETTE.gold;
    ctx.fill();
    ctx.restore();

    const totalOwnedShow =
      skinPayload.analytics?.counts?.permanent ??
      profile.skinCount ??
      displaySkins.length;
    const titleX = PAD_X + 24;
    ctx.textAlign = "left";
    ctx.fillStyle = PALETTE.textPrimary;
    ctx.font = 'bold 14.5px Bahnschrift, "Segoe UI", Arial';
    ctx.fillText("KOLEKSI SKIN UNGGULAN", titleX, secBarY + 29);
    const secTitleW = ctx.measureText("KOLEKSI SKIN UNGGULAN").width;

    // Recessed skin count badge pill
    const countPillText = `${displaySkins.length} / ${totalOwnedShow} Permanen`;
    ctx.font = '600 12px Bahnschrift, "Segoe UI", Arial';
    const countPillW = Math.ceil(ctx.measureText(countPillText).width + 20);
    const countPillX = titleX + secTitleW + 14;
    drawMattePanel(ctx, countPillX, secBarY + 11, countPillW, 26, 7, {
      fill: PALETTE.recessed,
      stroke: PALETTE.goldHairline,
    });
    ctx.textAlign = "center";
    ctx.fillStyle = PALETTE.goldLight;
    ctx.fillText(countPillText, countPillX + countPillW / 2, secBarY + 28.5);

    // Right-aligned recessed tier breakdown micro-cards
    const tierChips = [
      { label: "Legend", count: q.legend, dot: "#f8d778" },
      { label: "Grand", count: q.grand, dot: "#c2a4ff" },
      { label: "Exquisite", count: q.exquisite, dot: "#f2be63" },
      { label: "Deluxe", count: q.deluxe, dot: "#78b4ff" },
      { label: "Exceptional", count: q.exceptional, dot: "#64dfca" },
      { label: "Common", count: q.common, dot: "#a3b9dc" },
    ].filter((t) => Number(t.count) > 0);

    const chipH = 28;
    const chipY = secBarY + 10;
    const chipGap = 8;
    const measuredChips = tierChips.map((t) => {
      ctx.font = '600 11.5px Bahnschrift, "Segoe UI", Arial';
      const lw = ctx.measureText(t.label).width;
      ctx.font = 'bold 12px Bahnschrift, "Segoe UI", Arial';
      const cw = ctx.measureText(String(t.count)).width;
      return { ...t, lw, cw, w: Math.ceil(22 + lw + 7 + cw + 12) };
    });
    let chipCursorX = rightEdge - 12;
    for (let i = measuredChips.length - 1; i >= 0; i--) {
      const ch = measuredChips[i];
      chipCursorX -= ch.w;
      drawMattePanel(ctx, chipCursorX, chipY, ch.w, chipH, 7, {
        fill: PALETTE.recessed,
        stroke: PALETTE.hairlineSoft,
      });
      ctx.beginPath();
      ctx.arc(chipCursorX + 12, chipY + chipH / 2, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = ch.dot;
      ctx.fill();

      ctx.textAlign = "left";
      ctx.fillStyle = PALETTE.textSecondary;
      ctx.font = '600 11.5px Bahnschrift, "Segoe UI", Arial';
      ctx.fillText(ch.label, chipCursorX + 21, chipY + 18);

      ctx.fillStyle = PALETTE.textPrimary;
      ctx.font = 'bold 12px Bahnschrift, "Segoe UI", Arial';
      ctx.fillText(String(ch.count), chipCursorX + 21 + ch.lw + 7, chipY + 18);

      chipCursorX -= chipGap;
    }

    // 8. Skin Collection Grid (Portrait + Refined Metallic Frame + Official Tag Badge + High-Contrast Caption)
    displaySkins.forEach((sk, idx) => {
      const row = Math.floor(idx / cols);
      const col = idx % cols;
      const sx = PAD_X + col * (cardW + GAP_X);
      const sy = gridStartY + row * (cardH + GAP_Y);

      ctx.save();
      roundRectPath(ctx, sx, sy, cardW, cardH, 8);
      ctx.fillStyle = "#0a1632";
      ctx.fill();
      ctx.clip();

      const skImg = sk.image ? imgMap.get(sk.image) : null;
      if (skImg) {
        drawImageCover(ctx, skImg, sx, sy, cardW, cardH, 0.5, 0.2);
      }

      // Lighter bottom caption scrim starting lower so skin artwork stays bright and vivid
      const capGrad = ctx.createLinearGradient(
        sx,
        sy + cardH * 0.62,
        sx,
        sy + cardH,
      );
      capGrad.addColorStop(0, "rgba(14, 34, 82, 0)");
      capGrad.addColorStop(0.55, "rgba(14, 34, 82, 0.72)");
      capGrad.addColorStop(1, "rgba(10, 26, 66, 0.92)");
      ctx.fillStyle = capGrad;
      ctx.fillRect(sx, sy + cardH * 0.62, cardW, cardH * 0.38);

      if (sk.badgeUrl) {
        const topShade = ctx.createLinearGradient(sx, sy, sx, sy + 40);
        topShade.addColorStop(0, "rgba(12, 30, 74, 0.34)");
        topShade.addColorStop(1, "rgba(12, 30, 74, 0)");
        ctx.fillStyle = topShade;
        ctx.fillRect(sx, sy, cardW, 40);
      }

      const bImg = sk.badgeUrl ? imgMap.get(sk.badgeUrl) : null;
      if (bImg) {
        ctx.save();
        ctx.shadowColor = "rgba(0, 0, 0, 0.80)";
        ctx.shadowBlur = 5;
        drawImageContain(ctx, bImg, sx + cardW - 82, sy + 5, 76, 32, 1, 0);
        ctx.restore();
      } else if (sk.label) {
        ctx.save();
        ctx.font = 'bold 10px Bahnschrift, "Segoe UI", Arial';
        const lbl = ellipsize(ctx, String(sk.label).trim().toUpperCase(), 70);
        const pillW = Math.min(
          80,
          Math.max(36, ctx.measureText(lbl).width + 12),
        );
        const pillX = sx + cardW - pillW - 6;
        const pillY = sy + 6;
        roundRectPath(ctx, pillX, pillY, pillW, 18, 5);
        ctx.fillStyle = "rgba(14, 30, 68, 0.88)";
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = sk.isCollab ? PALETTE.goldHairline : PALETTE.hairline;
        ctx.stroke();
        ctx.textAlign = "center";
        ctx.fillStyle = sk.isCollab ? PALETTE.goldLight : PALETTE.textPrimary;
        ctx.fillText(lbl, pillX + pillW / 2, pillY + 12.5);
        ctx.restore();
      }

      // Bottom skin & hero title
      ctx.textAlign = "center";
      ctx.font = 'bold 12px Bahnschrift, "Segoe UI", Arial';
      const lines = wrapTwoLines(
        ctx,
        sk.name || `Skin #${sk.skinId}`,
        cardW - 12,
      );
      ctx.fillStyle = PALETTE.textPrimary;
      if (lines.length === 2) {
        ctx.fillText(lines[0], sx + cardW / 2, sy + cardH - 34);
        ctx.fillText(lines[1], sx + cardW / 2, sy + cardH - 21);
      } else {
        ctx.fillText(lines[0], sx + cardW / 2, sy + cardH - 22);
      }

      ctx.fillStyle = PALETTE.textSecondary;
      ctx.font = '500 10.5px Bahnschrift, "Segoe UI", Arial';
      ctx.fillText(
        ellipsize(ctx, sk.heroName || "", cardW - 12),
        sx + cardW / 2,
        sy + cardH - 7,
      );
      ctx.restore();

      // Refined metallic tier frame
      const tierKey = String(sk.rarity || "common").toLowerCase();
      const borderCfg = TIER_BORDERS[tierKey] || TIER_BORDERS.common;
      const borderGrad = ctx.createLinearGradient(
        sx,
        sy,
        sx + cardW,
        sy + cardH,
      );
      borderCfg.colors.forEach((c, cIdx) => {
        borderGrad.addColorStop(
          cIdx / Math.max(1, borderCfg.colors.length - 1),
          c,
        );
      });
      roundRectPath(ctx, sx + 0.75, sy + 0.75, cardW - 1.5, cardH - 1.5, 8);
      ctx.lineWidth = borderCfg.width;
      ctx.strokeStyle = borderGrad;
      ctx.stroke();
    });

    // 9. Clean Footer Bar (strictly Rikka branding, no "Core")
    const footY = H - FOOTER_H;
    ctx.fillStyle = "#14347a";
    ctx.fillRect(0, footY, W, FOOTER_H);
    ctx.strokeStyle = PALETTE.hairline;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, footY);
    ctx.lineTo(W, footY);
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = '600 12.5px Bahnschrift, "Segoe UI", Arial';
    const footLeft = `Menampilkan ${displaySkins.length} dari ${totalOwnedShow} Skin Permanen  ·  Daftar Est. ${regDateShort} (${ageText})`;
    ctx.fillText(footLeft, PAD_X, footY + 31);

    const nowWib =
      new Date(Date.now() + 7 * 3600 * 1000)
        .toISOString()
        .slice(0, 16)
        .replace("T", " ") + " WIB";
    const timeSuffix = `  ·  ${nowWib}`;
    ctx.textAlign = "right";
    ctx.font = '500 12.5px Bahnschrift, "Segoe UI", Arial';
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText(timeSuffix, rightEdge, footY + 31);
    const timeW = ctx.measureText(timeSuffix).width;

    // Footer brand is always Rikka only (top watermark stays exclusively in the header)
    const brandLabel = "Rikka";
    ctx.font = 'bold 13.5px Bahnschrift, "Segoe UI", Arial';
    ctx.fillStyle = PALETTE.goldLight;
    ctx.fillText(brandLabel, rightEdge - timeW, footY + 31);

    // Encode PNG and optionally save to disk (save: true by default)
    const pngBuf = canvas.toBuffer("image/png");
    const shouldSave = options.save !== false;
    let outputPath = null;
    if (shouldSave) {
      const outDir = options.outputDir || DEFAULT_POSTER_DIR;
      const defaultFile = `poster_${profile.roleId || "player"}_${profile.zoneId || "0"}.png`;
      outputPath = options.outputPath
        ? path.resolve(options.outputPath)
        : path.join(outDir, defaultFile);
      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      fs.writeFileSync(outputPath, pngBuf);
    }

    return {
      outputPath,
      width: W,
      height: H,
      cols,
      rows,
      skinsRendered: displaySkins.length,
      totalPermanent: totalOwnedShow,
      bannerSkin: bannerSkin
        ? `${bannerSkin.heroName} - ${bannerSkin.name}`
        : null,
      avatarBorder: profile.avatar?.borderStyle || null,
      rankEmblem: highestRankObj?.name || profile.rank?.name || null,
      size: pngBuf.length,
      ...(!shouldSave || options.returnBuffer ? { buffer: pngBuf } : {}),
    };
  };

  return { renderMlbbPoster, composeBorderedAvatar };
})();

/**
 * Generate poster showcase PNG bergaya katalog akun MLBB (banner splash art, avatar, Collector + emblem,
 * grid 8 Top Hero, strip badge seri langka, dan grid skin bertag resmi).
 * @param {Object|string|number} targetOrStalkData
 * @param {number|string|Object} [zoneIdOrOptions]
 * @param {Object} [maybeOptions]
 */
const generatePoster = async (
  targetOrStalkData,
  zoneIdOrOptions,
  maybeOptions = {},
) => {
  const { isTwoArgId, zoneArg, options } = normalizeTargetArgs(
    targetOrStalkData,
    zoneIdOrOptions,
    maybeOptions,
  );
  let data = null;

  if (
    targetOrStalkData &&
    typeof targetOrStalkData === "object" &&
    targetOrStalkData.profile &&
    targetOrStalkData.skins
  ) {
    data = targetOrStalkData;
  } else {
    const stalkOpts = { ...options, withSkins: true, limit: undefined };
    data = isTwoArgId
      ? await stalk(targetOrStalkData, zoneArg, stalkOpts)
      : await stalk(targetOrStalkData, stalkOpts);
  }

  if (data.found === false || data.status === "not_found" || !data.profile) {
    throw accountNotFoundError(data.roleId || "", data.zoneId || "");
  }

  if (!data.skins) {
    data.skins = await resolvePlayerSkins(data.profile, {
      ...options,
      limit: undefined,
    });
  }

  return renderMlbbPoster(data, options);
};

/**
 * Unified 1-request helper: Stalk profil + statistik + koleksi skin + render Poster Card PNG sekaligus
 * dalam 1 sesi protokol Moonton (aman untuk akun tidak ditemukan, tanpa double login).
 */
const stalkWithCard = async (target, zoneIdOrOptions, maybeOptions = {}) => {
  const { isTwoArgId, zoneArg, options } = normalizeTargetArgs(
    target,
    zoneIdOrOptions,
    maybeOptions,
  );
  const merged = {
    ...options,
    withSkins: true,
    withCard: options.card !== false && options.withCard !== false,
  };
  return isTwoArgId ? stalk(target, zoneArg, merged) : stalk(target, merged);
};

const safeJsonStringify = (data, includeRaw = false) =>
  JSON.stringify(
    data,
    (key, value) => {
      if (!includeRaw && (key === "raw" || key === "tags")) return undefined;
      if (typeof value === "bigint") return value.toString();
      if (value && value.type === "Buffer" && Array.isArray(value.data)) {
        return `[Buffer ${value.data.length} bytes]`;
      }
      return value;
    },
    2,
  );

// =========================================================================
//  PLUGIN HANDLER (ESM, format sama seperti plugin TikTok downloader)
// =========================================================================
const handler = async (m, { conn, text, command, usedPrefix }) => {
  if (!text) {
    return m.reply(
      `Cara penggunaan:\n\n` +
        `${usedPrefix + command} <role id> (<zone id>)\n\n` +
        `Contoh:\n` +
        `${usedPrefix + command} 8961254 (2201)\n` +
        `${usedPrefix + command} 8961254 2201 --wm=Rikka --all\n\n` +
        `Opsi:\n` +
        `--wm=TEKS  Watermark di poster\n` +
        `--all      Tampilkan semua skin permanen\n` +
        `--limit=N  Batas jumlah skin (default 50)\n` +
        `--cols=N   Jumlah kolom skin (5-12)\n` +
        `--bg=HERO  Hero untuk background splash art`,
    );
  }

  const flagRe = /--([a-z-]+)(?:=(\S+))?/gi;
  const flags = {};
  let flagMatch;
  while ((flagMatch = flagRe.exec(text))) {
    flags[flagMatch[1].toLowerCase()] = flagMatch[2] ?? true;
  }
  const target = text.replace(flagRe, "").trim();

  try {
    parseTarget(target);
  } catch (err) {
    return m.reply(
      `❌ Format tidak valid!\nGunakan: ${usedPrefix + command} 8961254 (2201)`,
    );
  }

  await m.reply("⚔️ Sedang mengambil data akun MLBB, mohon tunggu...");

  try {
    const limitNum = Number(flags.limit);
    const limit = flags.all
      ? 0
      : Number.isFinite(limitNum) && limitNum > 0
        ? limitNum
        : 50;
    const colsNum = Number(flags.cols);
    const wm = flags.wm ?? flags.watermark;
    const bg = flags.bg;

    const res = await stalkWithCard(target, {
      save: false,
      limit,
      ...(Number.isFinite(colsNum) ? { cols: colsNum } : {}),
      ...(typeof wm === "string" ? { watermark: wm } : {}),
      ...(typeof bg === "string" ? { bgHero: bg } : {}),
    });

    if (res.found === false || res.status === "not_found") {
      throw new Error(res.message || "Akun MLBB tidak ditemukan.");
    }

    const profile = res.profile || res.stats?.profile || {};
    const stats = res.stats || {};
    const buffer = res.poster?.buffer;

    if (!buffer) {
      throw new Error(
        res.errors?.poster ||
          res.errors?.skins ||
          "Gagal merender poster MLBB.",
      );
    }

    const highest = profile.highestRank?.fullName || "-";
    const current = profile.rank?.fullName || "-";
    let caption = `⚔️ *MLBB Stalker*\n\n`;
    caption += `👤 *Nama:* ${profile.name || "-"}\n`;
    caption += `🆔 *ID:* ${res.roleId} (${res.zoneId})\n`;
    caption += `⭐ *Level:* ${profile.level || "-"}\n`;
    caption += `🏆 *Rank:* ${current}\n`;
    caption += `👑 *Rank Tertinggi:* ${highest}\n`;
    caption += `📊 *Match:* ${(stats.totalMatches || 0).toLocaleString("id-ID")} | WR ${stats.winRate ?? "-"}%\n`;
    caption += `🎭 *Koleksi:* ${profile.heroCount || 0} Hero | ${profile.skinCount || 0} Skin`;
    if (profile.registeredAtWib && profile.accountAge?.text) {
      caption += `\n📅 *Daftar (Est.):* ${profile.registeredAtWib.slice(0, 10)} (${profile.accountAge.text})`;
    }

    await conn.sendMessage(
      m.chat,
      {
        image: buffer,
        caption,
      },
      { quoted: m },
    );
  } catch (error) {
    console.error("[MLBB STALK ERROR]", error);
    await m.reply(`❌ Terjadi kesalahan:\n*Alasan:* ${error.message}`);
  }
};

handler.command = ["mlbb", "mlbbstalk", "stalkmlbb", "ml"];
handler.tags = ["stalk"];
handler.help = ["mlbb <role id> (<zone id>)"];

export default handler;

// =========================================================================
//  CLI Handler (hanya jalan jika file dieksekusi langsung: node mlbb.js ...)
// =========================================================================
const isMainModule = Boolean(
  process.argv[1] &&
    import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href,
);

if (isMainModule) {
  const boolFlags = [
    "json", "raw", "stats", "full", "download-skins", "no-card", "stalk-only",
    "poster", "card", "skins", "splash", "illustration", "all", "no-enrich",
    "collab", "showcase", "badges", "badge", "no-trial", "permanent",
    "trial-only", "debug", "legend", "supreme", "grand", "collector",
    "exquisite", "epic", "deluxe",
  ];
  const strFlags = [
    "top", "matches", "timeout", "limit", "rarity", "series", "hero", "sort",
    "watermark", "wm", "bg", "cols", "out",
  ];
  const { values: cli, positionals: positional } = parseArgs({
    args: process.argv.slice(2),
    strict: false,
    allowPositionals: true,
    options: {
      ...Object.fromEntries(boolFlags.map((k) => [k, { type: "boolean" }])),
      ...Object.fromEntries(strFlags.map((k) => [k, { type: "string" }])),
      download: { type: "boolean", short: "d" },
      help: { type: "boolean", short: "h" },
    },
  });

  const numOpt = (raw, min = 0, max = Infinity) => {
    if (raw === undefined) return undefined;
    const n = Number(raw);
    return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
  };

  const isJson = Boolean(cli.json || process.env.npm_config_json === "true");
  const includeRaw = Boolean(cli.raw);
  const modeStats = Boolean(cli.stats);
  const modeFull = Boolean(cli.full);
  const modeDownloadSkins = Boolean(cli["download-skins"] || cli.download);
  const showHelp = Boolean(cli.help);
  const noCard = Boolean(cli["no-card"] || cli["stalk-only"]);
  const explicitCard = Boolean(cli.poster || cli.card);
  const explicitNonCardMode =
    modeStats || modeFull || modeDownloadSkins || Boolean(cli.skins);
  const modePoster = explicitCard || (!noCard && !explicitNonCardMode);
  const useSplash = Boolean(cli.splash || cli.illustration);
  const showAllSkins = Boolean(cli.all);
  const noEnrich = Boolean(cli["no-enrich"]);
  const collabOnly = Boolean(cli.collab);
  const showcaseOnly = Boolean(cli.showcase);
  const includeBadges = Boolean(cli.badges || cli.badge);
  const excludeTrial = Boolean(cli["no-trial"] || cli.permanent);
  const trialOnly = Boolean(cli["trial-only"]);
  if (cli.debug) process.env.MLBB_DEBUG = "1";

  const rarityShortcuts = [
    (cli.legend || cli.supreme) && "Legend",
    cli.grand && "Grand",
    (cli.collector || cli.exquisite) && "Exquisite",
    (cli.epic || cli.deluxe) && "Deluxe",
  ].filter(Boolean);

  const topHeroesArg = numOpt(cli.top, 1);
  const matchesLimitArg = numOpt(cli.matches, 0);
  const timeout = numOpt(cli.timeout, 1);
  const limitArg = numOpt(cli.limit, 0);
  const rarityArg =
    [cli.rarity, ...rarityShortcuts].filter(Boolean).join(",") || undefined;
  const seriesArg = cli.series;
  const heroArg = cli.hero;
  const sortArg = cli.sort;
  const watermarkArg = cli.watermark ?? cli.wm;
  const bgHeroArg = cli.bg;
  const colsArg = numOpt(cli.cols, 5, 12);
  const outArg = cli.out;

  const modeSkins =
    modeDownloadSkins ||
    modePoster ||
    Boolean(
      cli.skins ||
      rarityArg ||
      seriesArg ||
      heroArg ||
      sortArg ||
      collabOnly ||
      showcaseOnly ||
      includeBadges ||
      excludeTrial ||
      trialOnly,
    );

  if (showHelp || positional.length === 0) {
    console.log(`
\x1b[35m[Rikka - Mobile Legends (MLBB) Stalker + Poster Card Suite (1-File)]\\x1b[0m
Penggunaan:
  node request/mlbb.js "<ROLE_ID> (<ZONE_ID>)" [opsi]
  node request/mlbb.js <ROLE_ID> <ZONE_ID> [opsi]

Default:
  Menjalankan Stalk Profil + Statistik + Koleksi Skin + Render Poster Card PNG sekaligus dalam 1 request.
  Tambahkan --no-card (atau --stalk-only) jika hanya ingin mengambil data stalk tanpa merender poster.

Contoh:
  \\x1b[36mnode request/mlbb.js "8961254 (2201)"\\x1b[0m
  \\x1b[36mnode request/mlbb.js "8961254 (2201)" --wm="Rikka"\\x1b[0m
  \\x1b[36mnode request/mlbb.js "8961254 (2201)" --all --wm="Rikka"\\x1b[0m
  \\x1b[36mnode request/mlbb.js "8961254 (2201)" --no-card\\x1b[0m
  \\x1b[36mnode request/mlbb.js 8961254 2201 --skins --no-trial\\x1b[0m
  \\x1b[36mnode request/mlbb.js 8961254 2201 --legend --card\\x1b[0m
  \\x1b[36mnode request/mlbb.js 8961254 2201 --collab -d\\x1b[0m

Opsi:
  --poster, --card      Render poster PNG HD showcase (aktif otomatis secara default)
  --no-card             Lewati render poster PNG (alias: --stalk-only)
  --watermark=TEKS      Tambahkan watermark brush di bagian atas poster (alias: --wm=TEKS)
  --bg=HERO             Pilih hero/skin tertentu untuk background splash art poster
  --cols=N              Jumlah kolom kartu skin per baris pada poster (5-12, default: 10)
  --out=PATH            Lokasi file output PNG poster (default: downloads/mlbb/poster_<id>_<zone>.png)
  --stats               Ambil statistik karier saja (playerStats, tanpa poster)
  --full                Ambil profil, statistik, dan riwayat (fullStats)
  --skins               Ambil daftar skin lengkap + rekap seri/kolaborasi + estimasi Diamond/IDR
  --download-skins, -d  Unduh gambar skin terpilih ke downloads/mlbb/<role>_<zone>/
  --splash              Gunakan gambar HD Splash Art/Illustration (default: Skin Portrait)
  --legend              Shortcut filter skin Legend / Supreme saja
  --grand               Shortcut filter skin Grand saja (KOF, Naruto, Aspirants, dll.)
  --collector           Shortcut filter skin Collector / Exquisite saja
  --epic                Shortcut filter skin Epic / Deluxe saja
  --collab              Shortcut filter semua skin kolaborasi IP (KOF, Naruto, AoT, Transformers, dll.)
  --showcase            Shortcut ambil skin yang dipajang di dinding Koleksi profil (+ badge tag)
  --badges              Tampilkan URL badge/tag skin & ikut unduh saat -d
  --rarity=LIST         Filter rarity skin (cth: Legend,Grand,Exquisite,Deluxe)
  --series=LIST         Filter seri skin (cth: KOF,Naruto,StarLight,M-Series,Collector,Zodiac)
  --hero=LIST           Filter skin milik hero tertentu (cth: --hero=Gusion atau --hero=Gusion,Franco)
  --no-trial            Hanya tampilkan/unduh skin permanen (abaikan trial card)
  --trial-only          Hanya tampilkan skin trial card aktif
  --sort=MODE           Urutkan skin: rarity (default), value, oldest, newest, hero
  --limit=N             Batas jumlah skin pada poster/daftar (default poster: 50, 0 = semua)
  --top=N               Jumlah Top Hero favorit yang ditampilkan di terminal (default: 5)
  --matches=N           Jumlah riwayat match terakhir di terminal (default: 5, maks 10)
  --all                 Tampilkan semua hero top, match, dan render seluruh skin permanen di poster
  --no-enrich           Lewati pemetaan nama hero/item online (mode protokol murni)
  --json                Keluaran dalam format JSON (BigInt & Buffer safe)
  --raw                 Sertakan raw SDP nodes & tags pada keluaran --json
  --timeout=MS          Timeout koneksi/request dalam milidetik (default: 12000)
  --debug               Tampilkan hex frame protokol (MLBB_DEBUG=1)
  --help, -h            Tampilkan bantuan ini
`);
    process.exit(0);
  }

  const targetArg =
    positional.length >= 2
      ? `${positional[0]} (${positional[1]})`
      : positional[0];
  const opts = {
    ...(timeout ? { timeout } : {}),
    ...(noEnrich ? { enrich: false } : {}),
    ...(topHeroesArg ? { topHeroesLimit: topHeroesArg } : {}),
    ...(modeSkins ? { withSkins: true } : {}),
    ...(rarityArg ? { rarity: rarityArg } : {}),
    ...(seriesArg ? { series: seriesArg } : {}),
    ...(heroArg ? { hero: heroArg } : {}),
    ...(collabOnly ? { collabOnly: true } : {}),
    ...(showcaseOnly ? { showcaseOnly: true } : {}),
    ...(excludeTrial ? { excludeTrial: true } : {}),
    ...(trialOnly ? { trialOnly: true } : {}),
    ...(sortArg ? { sort: sortArg } : {}),
    ...(!modePoster && limitArg && limitArg > 0 ? { limit: limitArg } : {}),
  };

  (async () => {
    const startTime = Date.now();
    if (!isJson) {
      console.log(
        `\x1b[35m[MLBB Stalker]\x1b[0m Menghubungi server Moonton untuk target \x1b[36m${targetArg}\x1b[0m ...`,
      );
    }

    try {
      let data;
      if (modeStats && !modePoster) {
        data = await playerStats(targetArg, opts);
      } else if (modeFull) {
        data = await fullStats(targetArg, opts);
      } else {
        data = await stalk(targetArg, opts);
      }

      let downloadSummary = null;
      if (modeDownloadSkins && data.skins) {
        if (!isJson) {
          console.log(
            `\x1b[33m[+ Downloader]\x1b[0m Mengunduh ${data.skins.skins.length} gambar ${useSplash ? "splash art" : "skin"} ...`,
          );
        }
        downloadSummary = await downloadPlayerSkins(data.skins, {
          type: useSplash ? "illustration" : "skin",
          includeBadges,
        });
        data.skinDownloads = downloadSummary;
      }

      let posterSummary = null;
      if (modePoster && data.found !== false && data.profile && data.skins) {
        const posterLimit =
          showAllSkins || limitArg === 0
            ? 0
            : limitArg && limitArg > 0
              ? limitArg
              : 50;
        if (!isJson) {
          console.log(
            `\x1b[33m[+ Poster]\x1b[0m Merender poster showcase PNG (${posterLimit === 0 ? "semua" : posterLimit} skin, ${colsArg || 10} kolom) ...`,
          );
        }
        posterSummary = await renderMlbbPoster(data, {
          limit: posterLimit,
          cols: colsArg || 10,
          watermark: watermarkArg,
          bgHero: bgHeroArg,
          outputPath: outArg,
          includeTrial: trialOnly,
        });
        data.poster = posterSummary;
      }

      if (isJson) {
        console.log(safeJsonStringify(data, includeRaw));
        return;
      }

      const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
      const isStatsOnly = modeStats && !modePoster;
      const profile = isStatsOnly
        ? data.profile
        : data.profile || data.stats?.profile;
      const stats = isStatsOnly ? data : data.stats;

      const SEP = "=".repeat(72);
      const printNotFound = (elapsedSec, msg, roleId, zoneId) => {
        console.log(`\n${SEP}`);
        console.log(
          `❌ \x1b[31m[!] AKUN TIDAK DITEMUKAN (${elapsedSec}s):\x1b[0m \x1b[1m${targetArg}\x1b[0m`,
        );
        console.log(SEP);
        if (roleId !== undefined)
          console.log(`🆔 Role / Zone : ${roleId} (${zoneId})`);
        console.log(
          `📛 Status      : ${msg || "Akun tidak ditemukan di server Moonton"}`,
        );
        console.log(
          "💡 Saran       : Periksa kembali Role ID dan Zone ID (Server), atau\n                 pastikan akun bukan Advance Server / sudah dihapus.",
        );
        console.log(`${SEP}\n`);
      };

      if (data.status === "not_found") {
        printNotFound(elapsed, data.message, data.roleId, data.zoneId);
        process.exit(1);
      }

      if (
        !profile &&
        !stats &&
        data.errors &&
        Object.keys(data.errors).length > 0
      ) {
        console.error(
          `\x1b[31m[Error MLBB Stalker]\x1b[0m Gagal mengambil data target ${targetArg} (${elapsed}s):`,
        );
        for (const [k, msg] of Object.entries(data.errors)) {
          console.error(`   - ${k}: ${msg}`);
        }
        process.exit(1);
      }

      console.log(
        "\n========================================================================",
      );
      console.log(
        `⚔️  \x1b[32m[✓] HASIL MLBB STALKER (${elapsed}s):\x1b[0m \x1b[1m${profile?.name || stats?.name || "-"}\x1b[0m`,
      );
      console.log(
        "========================================================================",
      );

      if (profile) {
        const rankStr = profile.rank
          ? `${profile.rank.fullName} (Lvl ${profile.rank.level})`
          : "-";
        const highestRank =
          profile.highestRank || mythicRankOfStars(profile.highestRankPoints);
        const genderStr =
          profile.gender === 1
            ? "Laki-laki"
            : profile.gender === 2
              ? "Perempuan"
              : "-";
        console.log(`🆔 Role / Zone   : ${profile.roleId} (${profile.zoneId})`);
        console.log(`⭐ Level Akun    : ${profile.level}`);
        console.log(`🏆 Rank Saat Ini : ${rankStr}`);
        if (highestRank) {
          console.log(`👑 Rank Tertinggi: ${highestRank.fullName}`);
        }
        if (profile.laneMastery?.primary) {
          const lm = profile.laneMastery;
          const others = lm.styles
            .slice(1)
            .map((s) => `${s.title} Lv.${s.level}`)
            .join(" | ");
          console.log(
            `🎖️  Lane Style    : ${lm.primary.fullName} (${lm.primary.lane}, ${lm.primary.points} pts)${others ? ` | ${others}` : ""}`,
          );
        }
        console.log(`🛡️  Credit Score  : ${profile.creditScore}`);
        console.log(
          `🌍 Negara/Lokasi : ${profile.countryCode || "-"}${profile.location?.length ? ` (${profile.location.join(", ")})` : ""}`,
        );
        console.log(
          `👤 Gender / Verif: ${genderStr} | ${profile.certified ? "Verified" : "Standard"}`,
        );
        if (profile.squad && (profile.squad.name || profile.squad.tag)) {
          const sqTag = profile.squad.tag ? `[${profile.squad.tag}] ` : "";
          const sqId = profile.squad.id ? ` (ID: ${profile.squad.id})` : "";
          console.log(
            `🏴 Squad         : ${sqTag}${profile.squad.name || "-"}${sqId}`,
          );
        }
        if (profile.signature)
          console.log(`📝 Bio           : ${profile.signature}`);
        if (profile.lastLoginAt) {
          console.log(
            `🕒 Login Terakhir: ${profile.lastLoginAtWib || profile.lastLoginAt}`,
          );
        }
        if (profile.registeredAtWib || profile.accountAge) {
          const age = profile.accountAge || {};
          const ageText = age.text ? ` (${age.text})` : "";
          if (profile.registeredAtWib) {
            console.log(
              `📅 Daftar (Est.) : ${profile.registeredAtWib}${ageText}`,
            );
          }
          if (age.isOgPre2019) {
            console.log(
              `   └─ Info OG    : Akun pra-Maret 2019 (${age.pre2019SkinCount} skin sebelum pencatatan timestamp; usia asli lebih tua)`,
            );
          } else if (!profile.registeredAtWib) {
            console.log(
              `📅 Usia Akun     : Tanggal buat tidak tersedia di protokol Moonton`,
            );
          }
        }
        console.log(
          `👥 Sosial        : ${profile.followers} Followers | ${profile.following} Following | ${profile.likes} Likes | ${profile.battleLikes} Battle Likes`,
        );
        if (profile.avatarUrl) {
          console.log(
            `🖼️  Avatar        : \x1b[36m${profile.avatarUrl}\x1b[0m`,
          );
        } else if (profile.faceId) {
          console.log(
            `🖼️  Avatar        : Default Preset (faceId #${profile.faceId})`,
          );
        }
        console.log(
          `🎭 Koleksi       : ${profile.heroCount} Hero | ${profile.skinCount} Skin`,
        );
        if (profile.collection) {
          const c = profile.collection;
          const tierLabel = c.tier
            ? `${c.tier.fullNameId} (${c.tier.fullName})`
            : `Lv.${c.level}`;
          console.log(
            `💎 Collector     : \x1b[33m${tierLabel}\x1b[0m [Lv.${c.level} | ${c.points.toLocaleString("id-ID")} pts]`,
          );
          if (c.tier?.badgeUrl) {
            console.log(`   └─ Emblem     : \x1b[36m${c.tier.badgeUrl}\x1b[0m`);
          }
          if (c.skinPoints && c.skinPoints !== c.points) {
            const skinLabel = c.skinTier
              ? `${c.skinTier.fullNameId} (${c.skinTier.fullName})`
              : `Lv.${c.skinLevel}`;
            console.log(
              `   └─ Skin Only  : ${skinLabel} [Lv.${c.skinLevel} | ${c.skinPoints.toLocaleString("id-ID")} pts]`,
            );
          }
          const q = c.qualities || {};
          const qParts = [
            q.legend ? `Legend ${q.legend}` : null,
            q.grand ? `Grand ${q.grand}` : null,
            q.exquisite ? `Exquisite ${q.exquisite}` : null,
            q.deluxe ? `Deluxe ${q.deluxe}` : null,
            q.exceptional ? `Exceptional ${q.exceptional}` : null,
            q.common ? `Common ${q.common}` : null,
          ].filter(Boolean);
          if (qParts.length > 0) {
            console.log(`   └─ Kualitas   : ${qParts.join(" | ")}`);
          }
        }
        if (Array.isArray(profile.affinity) && profile.affinity.length > 0) {
          console.log(`\n💞 Relasi / Affinity (${profile.affinity.length}):`);
          profile.affinity.forEach((af, idx) => {
            const relStr = `${af.relationLabelId} (${af.relationLabel})`;
            console.log(
              `   [${String(idx + 1).padStart(2, "0")}] \x1b[1m${af.name || "-"}\x1b[0m (${af.roleId}/${af.zoneId}) | ${relStr} | Lv.${af.affinityLevel}`,
            );
            if (af.avatarUrl) {
              console.log(`        Avatar: \x1b[36m${af.avatarUrl}\x1b[0m`);
            }
          });
        }
        if (Array.isArray(profile.visitors) && profile.visitors.length > 0) {
          console.log(`\n👀 Pengunjung Terakhir (${profile.visitors.length}):`);
          profile.visitors.forEach((v, idx) => {
            const avStr = v.avatarUrl
              ? v.avatarUrl
              : `Default Preset (faceId #${v.faceId})`;
            console.log(
              `   [${String(idx + 1).padStart(2, "0")}] ID ${v.roleId} (${v.zoneId}) | Avatar: ${avStr}`,
            );
          });
        }
      }

      if (stats) {
        console.log("\n📊 Statistik Karier:");
        console.log(
          `   Match         : ${stats.totalMatches.toLocaleString("id-ID")} Total | ${stats.wins.toLocaleString("id-ID")} Win | ${stats.losses.toLocaleString("id-ID")} Lose | WR ${stats.winRate}%`,
        );
        console.log(
          `   MVP           : ${stats.mvp} Win MVP | ${stats.loseMvp} Lose MVP`,
        );
        console.log(
          `   Multi-Kill    : Double ${stats.kills.double} | Triple ${stats.kills.triple} | Maniac ${stats.kills.quadra} | Savage ${stats.kills.penta}`,
        );
        console.log(
          `   Rata-rata     : KDA ${stats.avg.kda} | Join ${stats.avg.join} | Gold ${stats.avg.money} | DMG ${stats.avg.damage}`,
        );
        if (Array.isArray(stats.modeList) && stats.modeList.length > 0) {
          console.log("\n🎮 Win Rate per Mode:");
          stats.modeList.forEach((m) => {
            console.log(
              `   - ${m.name.padEnd(18)} : ${String(m.matches.toLocaleString("id-ID")).padStart(6)} match | ${m.wins.toLocaleString("id-ID")}W ${m.losses.toLocaleString("id-ID")}L | WR \x1b[33m${m.winRate}%\x1b[0m | MVP ${m.mvp}`,
            );
          });
        }
        if (Array.isArray(stats.topHeroes) && stats.topHeroes.length > 0) {
          const heroPreviewLimit = showAllSkins
            ? stats.topHeroes.length
            : topHeroesArg || 5;
          const shownHeroes = stats.topHeroes.slice(0, heroPreviewLimit);
          console.log(
            `\n🔥 Top ${shownHeroes.length} Hero Favorit (dari ${stats.heroes.length} hero):`,
          );
          shownHeroes.forEach((h, idx) => {
            const hName = (h.heroName || `Hero#${h.heroId}`).padEnd(16);
            const skinPart = h.skinName ? ` | Skin: ${h.skinName}` : "";
            console.log(
              `   [${String(idx + 1).padStart(2, "0")}] \x1b[1m${hName}\x1b[0m ${String(h.matches.toLocaleString("id-ID")).padStart(5)} match | WR \x1b[32m${h.winRate}%\x1b[0m (${h.wins}W/${h.losses}L)${skinPart}`,
            );
          });
        }
        const matchSource =
          Array.isArray(stats.recentMatches) && stats.recentMatches.length > 0
            ? stats.recentMatches
            : stats.matches;
        if (Array.isArray(matchSource) && matchSource.length > 0) {
          const mLimit = showAllSkins
            ? matchSource.length
            : matchesLimitArg !== undefined
              ? matchesLimitArg
              : 5;
          const shownMatches = mLimit > 0 ? matchSource.slice(0, mLimit) : [];
          if (shownMatches.length > 0) {
            console.log(
              `\n⚔️  Riwayat Match Terakhir (${shownMatches.length}/${matchSource.length}):`,
            );
            shownMatches.forEach((m, idx) => {
              const resColor =
                m.won === true
                  ? "\x1b[32mWIN \x1b[0m"
                  : m.won === false
                    ? "\x1b[31mLOSE\x1b[0m"
                    : "----";
              const modeName =
                typeof m.mode === "string"
                  ? m.mode
                  : m.mode?.name || `Mode#${m.pvpType}`;
              const heroName = (
                m.heroName || `Hero#${m.heroId || m.detail?.heroId || "?"}`
              ).padEnd(14);
              const kdaText =
                typeof m.kda === "string" ? m.kda : m.kda?.text || "-";
              const dmg = m.heroDamage ?? m.detail?.heroDamage ?? 0;
              const dmgStr =
                dmg >= 1000 ? `${(dmg / 1000).toFixed(1)}k` : String(dmg);
              const wibShort = m.timeWib
                ? m.timeWib.slice(0, 16) + " WIB"
                : "-";
              console.log(
                `   [${String(idx + 1).padStart(2, "0")}] ${resColor} [${modeName}] \x1b[1m${heroName}\x1b[0m KDA ${kdaText.padEnd(9)} | ${m.durationText} | DMG ${dmgStr} | ${wibShort}`,
              );
              const itemNames = (m.items || [])
                .map((it) => it.name)
                .filter(Boolean);
              if (itemNames.length > 0) {
                console.log(
                  `        Build: \x1b[90m${itemNames.join(" · ")}\x1b[0m`,
                );
              }
            });
          }
        }
      }

      if (data.skins) {
        const s = data.skins;
        const an = s.analytics;
        if (an) {
          console.log("\n💎 Analitik Koleksi & Estimasi Nilai Akun:");
          console.log(
            `   📦 Komposisi     : ${an.counts.permanent} Permanen | ${an.counts.painted} Painted | ${an.counts.trial} Trial Aktif`,
          );
          if (an.collab && an.collab.series.length > 0) {
            const collabText = an.collab.series
              .map((c) => `${c.name} ${c.count}`)
              .join(" | ");
            console.log(
              `   🤝 Kolaborasi (${an.collab.total}): \x1b[35m${collabText}\x1b[0m`,
            );
          }
          if (an.rareSeries && an.rareSeries.series.length > 0) {
            const rareTop = an.rareSeries.series
              .filter((r) => !r.isCollab)
              .slice(0, 10)
              .map((r) => `${r.name} ${r.count}`)
              .join(" | ");
            if (rareTop) console.log(`   ✨ Seri Langka   : ${rareTop}`);
          }
          if (an.valuation) {
            const v = an.valuation;
            const mcPart =
              v.magicCoreCount > 0
                ? ` (${v.magicCoreCount.toLocaleString("id-ID")} Magic Core)`
                : "";
            console.log(
              `   💠 Est. Diamond  : \x1b[36m~${v.estimatedDiamonds.toLocaleString("id-ID")} DM\x1b[0m${mcPart}`,
            );
            console.log(`   🏷️  Nilai Top-up  : ${v.topupValueIdr.formatted}`);
          }
        }

        const filterTags = [];
        if (s.appliedFilters?.showcaseOnly) filterTags.push("showcase=true");
        if (s.appliedFilters?.hero)
          filterTags.push(`hero=${s.appliedFilters.hero}`);
        if (s.appliedFilters?.rarity)
          filterTags.push(`rarity=${s.appliedFilters.rarity}`);
        if (s.appliedFilters?.series)
          filterTags.push(`series=${s.appliedFilters.series}`);
        if (s.appliedFilters?.collabOnly) filterTags.push("collab=true");
        if (s.appliedFilters?.excludeTrial) filterTags.push("no-trial=true");
        if (s.appliedFilters?.trialOnly) filterTags.push("trial-only=true");
        if (s.appliedFilters?.sort && s.appliedFilters.sort !== "rarity")
          filterTags.push(`sort=${s.appliedFilters.sort}`);

        console.log(
          `\n🖼️  Daftar Skin Terpetakan: ${s.count} ditampilkan (dari ${s.totalMatched} cocok / ${s.totalOwned} total) | ${s.withImages} portrait, ${s.withIllustrations} HD splash, ${s.withBadges} badge tag`,
        );
        if (filterTags.length > 0) {
          console.log(`   🔎 Filter Aktif : ${filterTags.join(" | ")}`);
        }
        if (s.firstSkin && filterTags.length === 0) {
          const fsLabel = `${s.firstSkin.heroName || `Hero#${s.firstSkin.heroId}`} - ${s.firstSkin.name || `Skin#${s.firstSkin.skinId}`}`;
          console.log(
            `   🎁 Skin Pertama : \x1b[1m${fsLabel}\x1b[0m (${s.firstSkin.obtainedAtWib || s.firstSkin.obtainedAtIso})`,
          );
        }
        const previewLimit =
          showAllSkins || limitArg === 0 ? s.skins.length : limitArg || 20;
        const shown = s.skins.slice(0, previewLimit);
        shown.forEach((sk, idx) => {
          const badge =
            [sk.rarity, sk.label, sk.isTrial ? "Trial" : null]
              .filter(Boolean)
              .join(" · ") || "-";
          const dmTag =
            sk.estimatedDiamonds > 0
              ? ` \x1b[36m~${sk.estimatedDiamonds.toLocaleString("id-ID")} DM\x1b[0m`
              : "";
          const dateTag = sk.obtainedAtWib
            ? ` \x1b[90m[${sk.obtainedAtWib}]\x1b[0m`
            : "";
          const primaryUrl = useSplash
            ? sk.illustration || sk.image
            : sk.image || sk.illustration;
          console.log(
            `   [${String(idx + 1).padStart(2, "0")}] \x1b[1m${sk.heroName || `Hero#${sk.heroId}`}\x1b[0m - ${sk.name || `Skin#${sk.skinId}`} \x1b[33m(${badge})\x1b[0m${dmTag}${dateTag}`,
          );
          if (primaryUrl) {
            console.log(`        Skin  : \x1b[36m${primaryUrl}\x1b[0m`);
          }
          if (sk.badgeUrl && (includeBadges || showcaseOnly)) {
            console.log(`        Badge : \x1b[35m${sk.badgeUrl}\x1b[0m`);
          }
        });
        if (s.skins.length > shown.length) {
          console.log(
            `   ... dan ${s.skins.length - shown.length} skin lainnya (gunakan --all atau --json untuk seluruh daftar).`,
          );
        }
      }

      if (downloadSummary) {
        console.log(
          `\n💾 \x1b[32m[✓] Unduhan Skin Selesai:\x1b[0m ${downloadSummary.downloaded} baru | ${downloadSummary.skipped} sudah ada | ${downloadSummary.failed} gagal`,
        );
        console.log(`   Folder Output : ${downloadSummary.outputDir}`);
        if (downloadSummary.badges) {
          const b = downloadSummary.badges;
          console.log(
            `   🏷️  Badge Tag  : ${b.downloaded} baru | ${b.skipped} sudah ada | ${b.failed} gagal (${b.outputDir})`,
          );
        }
      }

      if (posterSummary) {
        console.log(
          `\n🎨 \x1b[32m[✓] Poster Showcase PNG Selesai:\x1b[0m ${posterSummary.width}x${posterSummary.height}px (${(posterSummary.size / 1024).toFixed(1)} KB, ${posterSummary.skinsRendered} skin)`,
        );
        if (posterSummary.bannerSkin) {
          console.log(`   Banner Splash : ${posterSummary.bannerSkin}`);
        }
        console.log(`   File Poster   : ${posterSummary.outputPath}`);
      }

      if (data.errors && Object.keys(data.errors).length > 0) {
        console.log("\n⚠️  Peringatan / Error Parsial:");
        for (const [k, msg] of Object.entries(data.errors)) {
          console.log(`   - ${k}: ${msg}`);
        }
      }

      console.log(
        "========================================================================\n",
      );
    } catch (err) {
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
      if (isJson) {
        console.log(
          JSON.stringify(
            {
              found: err.code === "ACCOUNT_NOT_FOUND" ? false : null,
              status: err.code === "ACCOUNT_NOT_FOUND" ? "not_found" : "error",
              error: err.message,
              code: err.code || null,
            },
            null,
            2,
          ),
        );
      } else if (err.code === "ACCOUNT_NOT_FOUND") {
        const SEP = "=".repeat(72);
        console.log(
          `\n${SEP}\n❌ \x1b[31m[!] AKUN TIDAK DITEMUKAN (${elapsed}s):\x1b[0m \x1b[1m${targetArg}\x1b[0m\n${SEP}\n📛 Status      : ${err.message}\n💡 Saran       : Periksa kembali Role ID dan Zone ID (Server), atau\n                 pastikan akun bukan Advance Server / sudah dihapus.\n${SEP}\n`,
        );
      } else {
        console.error(`\x1b[31m[Error MLBB Stalker]\x1b[0m ${err.message}`);
      }
      process.exit(1);
    }
  })();
}

// =========================================================================
//  Named exports (setara module.exports versi CommonJS)
// =========================================================================
export {
  stalk as stalkMlbb,
  stalk as mlbbStalk,
  stalk,
  fullStats,
  playerStats,
  guestLogin,
  closeSession,
  gameProfile,
  gameStats,
  gameHistory,
  rankOf,
  mythicRankOfStars,
  collectionTierOf,
  decodeLaneMastery,
  pvpModeOf,
  resolveAvatarUrl,
  decodeSkinId,
  classifySkinSeries,
  estimateSkinDiamonds,
  analyzeSkinCollection,
  getHeroMap,
  getEquipmentMap,
  getSkinBadgeMap,
  resolveSkinBadge,
  enrichGameStats,
  enrichProfileBadges,
  resolvePlayerSkins,
  downloadPlayerSkins,
  generatePoster,
  renderMlbbPoster,
  composeBorderedAvatar,
  stalkWithCard,
  stalkWithCard as stalkCard,
  stalkWithCard as stalkAndCard,
  stalkWithCard as mlbbCard,
  stalkWithCard as card,
  stalkWithCard as mlbb,
  generatePoster as poster,
  parseTarget,
  MlbbError,
  GAME_PROTOCOL_AVAILABLE,
};
