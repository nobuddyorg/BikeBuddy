// @ts-check
'use strict';

/**
 * At most `limit` requests of one rider at a time in this instance, so that none can fill what all
 * riders share.
 *
 * @param {number} limit
 */
function createRiderSlots(limit) {
  /** @type {string[]} one entry per running request */
  const running = [];

  /**
   * Answers with `work()`, or with `refusal` while the rider's slots are all taken.
   *
   * @template Answer
   * @param {string} userId
   * @param {{ work: () => Promise<Answer>, refusal: Answer }} request
   * @returns {Promise<Answer>}
   */
  async function run(userId, { work, refusal }) {
    if (running.filter((rider) => rider === userId).length >= limit) return refusal;
    running.push(userId);
    try {
      return await work();
    } finally {
      running.splice(running.indexOf(userId), 1);
    }
  }

  return { run };
}

module.exports = { createRiderSlots };
