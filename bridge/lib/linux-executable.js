'use strict';

const fs = require('node:fs');
const path = require('node:path');
const ELF64_HEADER_SIZE = 64;
const ELF64_PROGRAM_HEADER_SIZE = 56;
const ELF64_LE_SIGNATURE = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1]);

function isExecutable(file) {
  try {
    if (!fs.statSync(file).isFile()) return false;
    fs.accessSync(file, fs.constants.X_OK);
    return true;
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'EACCES', 'ELOOP'].includes(error.code)) return false;
    throw error;
  }
}

function findOnPath(command, searchPath = '') {
  // Empty and relative entries depend on cwd. Do not pick an executable from
  // a project merely because PATH contains an inherited empty component.
  for (const directory of searchPath.split(path.delimiter)) {
    if (!path.isAbsolute(directory)) continue;
    const candidate = path.join(directory, command);
    if (isExecutable(candidate)) return candidate;
  }
}

function isLinuxX64Elf(header, fileSize) {
  const abi = header[7]; // System V or GNU/Linux
  const type = header.readUInt16LE(16); // executable or position-independent executable
  const machine = header.readUInt16LE(18);
  const entrypoint = header.readBigUInt64LE(24);
  const programOffset = header.readBigUInt64LE(32);
  const programCount = header.readUInt16LE(56);
  return header.subarray(0, ELF64_LE_SIGNATURE.length).equals(ELF64_LE_SIGNATURE)
    && (abi === 0 || abi === 3) && (type === 2 || type === 3) && machine === 62
    && header.readUInt32LE(20) === 1 && entrypoint !== 0n
    && header.readUInt16LE(52) === ELF64_HEADER_SIZE && header.readUInt16LE(54) === ELF64_PROGRAM_HEADER_SIZE
    && programCount > 0 && programOffset >= BigInt(ELF64_HEADER_SIZE)
    && programOffset + BigInt(ELF64_PROGRAM_HEADER_SIZE * programCount) <= BigInt(fileSize);
}

function resolveLinuxExecutable(command, { home, path: searchPath }) {
  const candidate = command === 'claude'
    ? findOnPath(command, searchPath) || (path.isAbsolute(home || '') && path.join(home, '.local', 'bin', command))
    : path.isAbsolute(command) && command;
  if (!candidate || !isExecutable(candidate)) throw new Error('Native Claude executable unavailable.');

  // Official native installs publish a symlink to a versioned binary. Resolve
  // it once and validate the target, skipping scripts and Windows interop.
  const executable = fs.realpathSync.native(candidate);
  const header = Buffer.alloc(ELF64_HEADER_SIZE);
  const fd = fs.openSync(executable, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || fs.readSync(fd, header, 0, header.length, 0) !== header.length || !isLinuxX64Elf(header, stat.size)) {
      throw new Error('Native Claude executable must be Linux x64 ELF.');
    }
    fs.accessSync(executable, fs.constants.X_OK);
  } finally { fs.closeSync(fd); }
  return executable;
}

module.exports = { findOnPath, resolveLinuxExecutable };
