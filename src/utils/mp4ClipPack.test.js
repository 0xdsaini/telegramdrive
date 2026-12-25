import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { TextDecoder as NodeTextDecoder } from 'util';
import { buildMp4ClipPack } from './mp4ClipPack';

// jsdom lacks TextDecoder; mp4box needs it while parsing udta/meta boxes.
if (typeof global.TextDecoder === 'undefined') {
  global.TextDecoder = NodeTextDecoder;
}

const hasFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

const suite = hasFfmpeg ? describe : describe.skip;

function makeFixture(name, extraArgs, seconds = 30) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clip-pack-'));
  const file = path.join(dir, name);
  execFileSync('ffmpeg', [
    '-v', 'error', '-y',
    '-f', 'lavfi', '-i', `testsrc=duration=${seconds}:size=640x360:rate=25`,
    ...extraArgs,
    '-c:v', 'libx264', '-g', '50', '-pix_fmt', 'yuv420p',
    file,
  ]);
  return file;
}

function readerFor(file) {
  const fd = fs.openSync(file, 'r');
  const size = fs.fstatSync(fd).size;
  const reads = [];
  const readRange = async (offset, length) => {
    reads.push({ offset, length });
    const buf = Buffer.alloc(Math.min(length, size - offset));
    fs.readSync(fd, buf, 0, buf.length, offset);
    return new Uint8Array(buf);
  };
  return { size, readRange, reads, close: () => fs.closeSync(fd) };
}

function ffprobeDuration(file) {
  const out = execFileSync('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file,
  ]).toString();
  return Number(out.trim());
}

function ffprobeFrameCount(file) {
  const out = execFileSync('ffprobe', [
    '-v', 'error', '-count_frames', '-select_streams', 'v:0',
    '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', file,
  ]).toString();
  return Number(out.trim());
}

suite('buildMp4ClipPack (ffmpeg fixtures)', () => {
  test.each([
    ['faststart with audio', ['-c:a', 'aac', '-movflags', '+faststart']],
    ['moov at end, no audio', ['-an']],
  ])('%s: builds ~20 s playable clip pack', async (label, args) => {
    const name = `${label.replace(/\W+/g, '_')}.mp4`;
    const file = makeFixture(name, args);
    const reader = readerFor(file);
    const out = await buildMp4ClipPack({ size: reader.size, readRange: reader.readRange });
    reader.close();

    expect(out).toBeInstanceOf(Uint8Array);
    const packFile = file.replace(/\.mp4$/, '.pack.mp4');
    fs.writeFileSync(packFile, out);

    const duration = ffprobeDuration(packFile);
    expect(duration).toBeGreaterThan(11);
    expect(duration).toBeLessThan(13);
    // 4 clips x 3 s x 25 fps = 300 frames (small tolerance for keyframe-aligned edges)
    const frames = ffprobeFrameCount(packFile);
    expect(frames).toBeGreaterThanOrEqual(280);
    expect(frames).toBeLessThanOrEqual(320);
  });

  test('reads far less than the whole file', async () => {
    const file = makeFixture('reads_check.mp4', ['-an'], 120);
    const reader = readerFor(file);
    await buildMp4ClipPack({ size: reader.size, readRange: reader.readRange });
    reader.close();
    const total = reader.reads.reduce((n, r) => n + r.length, 0);
    expect(total).toBeLessThan(reader.size * 0.5);
  });
});
