'use strict';

const { AnswerTooLargeError, readCappedJson } = require('./cappedAnswer');

const answerOf = (...parts) =>
  new Response(
    new ReadableStream({
      start(controller) {
        for (const part of parts) controller.enqueue(new TextEncoder().encode(part));
        controller.close();
      },
    }),
  );

describe('readCappedJson', () => {
  it('reads an answer up to the limit, in however many parts it comes', async () => {
    const parts = ['{"name":', '"Col"}'];

    expect(await readCappedJson(answerOf(...parts), { maxBytes: 14 })).toEqual({ name: 'Col' });
  });

  it('counts bytes, not characters', async () => {
    await expect(readCappedJson(answerOf('"é"'), { maxBytes: 3 })).rejects.toThrow(
      AnswerTooLargeError,
    );
  });

  it('stops reading as soon as it is too much', async () => {
    let sent = 0;
    const cancel = vi.fn();
    const endless = new Response(
      new ReadableStream({
        pull(controller) {
          sent += 1;
          if (sent > 50) controller.close();
          else controller.enqueue(new Uint8Array(10));
        },
        cancel,
      }),
    );

    await expect(readCappedJson(endless, { maxBytes: 25 })).rejects.toThrow('over 25 bytes');
    expect(sent).toBeLessThan(10);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('is no JSON without a body', async () => {
    await expect(readCappedJson(new Response(null), { maxBytes: 9 })).rejects.toThrow(SyntaxError);
  });
});
