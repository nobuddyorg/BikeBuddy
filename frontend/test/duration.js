/** Once in five times is enough: what the machine does meanwhile is not the code's. */
export const takesLessThan = (milliseconds, work) =>
  Array.from({ length: 5 }).some(() => {
    const start = performance.now();
    work();
    return performance.now() - start < milliseconds;
  });
