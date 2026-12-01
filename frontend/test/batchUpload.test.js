import { describe, it, expect, vi } from 'vitest';
import {
  planGpxBatch,
  hasSendable,
  runGpxBatch,
  batchSummary,
  skippedCount,
} from '../src/lib/batchUpload.js';
import { MAX_UPLOAD_BYTES } from '../src/lib/files.js';

const gpx = (name, size = 100) => ({ name, size });

// Fails the files named in `failures` with the given error key; resolves the rest.
const uploader = (failures = {}) =>
  vi.fn(async (entry) => {
    if (entry.file.name in failures) throw new Error(failures[entry.file.name]);
    return { id: entry.file.name };
  });

describe('planGpxBatch', () => {
  it('queues valid files and refuses the rest up front with their problem', () => {
    const entries = planGpxBatch([
      gpx('a.gpx'),
      gpx('notes.txt'),
      gpx('big.gpx', MAX_UPLOAD_BYTES + 1),
    ]);

    expect(entries.map((entry) => entry.status)).toEqual(['pending', 'invalid', 'invalid']);
    expect(entries[0]).toEqual({ file: gpx('a.gpx'), status: 'pending' });
    expect(entries[1].problem.key).toBe('errors.gpxType');
    expect(entries[2].problem.key).toBe('errors.gpxSize');
  });
});

describe('hasSendable', () => {
  it('is true while a pending, failed or skipped entry remains', () => {
    for (const status of ['pending', 'failed', 'skipped']) {
      expect(hasSendable([{ status: 'done' }, { status }])).toBe(true);
    }
  });

  it('is false once everything is uploaded, invalid or in flight', () => {
    expect(hasSendable([{ status: 'done' }, { status: 'invalid' }, { status: 'uploading' }])).toBe(
      false,
    );
    expect(hasSendable([])).toBe(false);
  });
});

describe('runGpxBatch', () => {
  it('uploads every sendable file in order, one at a time, and reports each change', async () => {
    const entries = planGpxBatch([gpx('a.gpx'), gpx('b.txt'), gpx('c.gpx')]);
    const changes = [];
    let inFlight = 0;
    const upload = vi.fn(async () => {
      inFlight += 1;
      expect(inFlight).toBe(1);
      await Promise.resolve();
      inFlight -= 1;
    });

    const result = await runGpxBatch({
      entries,
      upload,
      onChange: (entry) => changes.push(`${entry.file.name}:${entry.status}`),
    });

    expect(result).toEqual({ stoppedBy: '' });
    expect(upload.mock.calls.map(([entry]) => entry.file.name)).toEqual(['a.gpx', 'c.gpx']);
    expect(changes).toEqual(['a.gpx:uploading', 'a.gpx:done', 'c.gpx:uploading', 'c.gpx:done']);
    expect(entries.map((entry) => entry.status)).toEqual(['done', 'invalid', 'done']);
  });

  it('carries on past an ordinary failure, keeping its error key', async () => {
    const entries = planGpxBatch([gpx('a.gpx'), gpx('b.gpx')]);

    const result = await runGpxBatch({
      entries,
      upload: uploader({ 'a.gpx': 'errors.gpxInvalid' }),
      onChange: () => {},
    });

    expect(result.stoppedBy).toBe('');
    expect(entries[0]).toMatchObject({ status: 'failed', message: 'errors.gpxInvalid' });
    expect(entries[1].status).toBe('done');
  });

  it.each(['errors.rateLimited', 'errors.tourLimit', 'errors.storageLimit'])(
    'stops at %s and skips the rest, naming the limit',
    async (limit) => {
      const names = ['a.gpx', 'b.gpx', 'c.gpx', 'd.gpx', 'e.gpx'];
      const entries = planGpxBatch(names.map((name) => gpx(name)));
      const upload = uploader({ 'b.gpx': limit });
      const changes = [];

      const result = await runGpxBatch({
        entries,
        upload,
        onChange: (entry) => changes.push(`${entry.file.name}:${entry.status}`),
      });

      expect(result).toEqual({ stoppedBy: limit });
      expect(upload).toHaveBeenCalledTimes(2);
      expect(entries.map((entry) => entry.status)).toEqual([
        'done',
        'failed',
        'skipped',
        'skipped',
        'skipped',
      ]);
      expect(changes.slice(-3)).toEqual(['c.gpx:skipped', 'd.gpx:skipped', 'e.gpx:skipped']);
      expect(entries[4].message).toBe(limit);
      expect(skippedCount(entries)).toBe(3);
    },
  );

  it('sends only what is left on a second run, and clears an earlier message', async () => {
    const entries = planGpxBatch([gpx('a.gpx'), gpx('b.gpx'), gpx('c.gpx')]);
    await runGpxBatch({
      entries,
      upload: uploader({ 'b.gpx': 'errors.tourLimit' }),
      onChange: () => {},
    });
    const retry = uploader();

    const result = await runGpxBatch({ entries, upload: retry, onChange: () => {} });

    expect(result.stoppedBy).toBe('');
    expect(retry.mock.calls.map(([entry]) => entry.file.name)).toEqual(['b.gpx', 'c.gpx']);
    expect(entries.every((entry) => entry.status === 'done')).toBe(true);
    expect(entries[1].message).toBe('');
  });
});

describe('batchSummary', () => {
  it('counts the tours uploaded when every file made it', () => {
    expect(batchSummary([{ status: 'done' }, { status: 'done' }])).toEqual({
      key: 'upload.batchDone',
      params: { count: 2 },
      type: 'success',
    });
  });

  it('counts invalid, failed and skipped files as not uploaded', () => {
    const entries = ['done', 'invalid', 'failed', 'skipped'].map((status) => ({ status }));
    expect(batchSummary(entries)).toEqual({
      key: 'upload.batchPartial',
      params: { count: 1, failed: 3 },
      type: 'error',
    });
  });
});
