import { bench, suite } from 'node:bench';
import { deepEqual } from 'node:assert/strict';
import { __asyncTakeSorted, __takeSorted } from 'iter-tools';
import './polyfill.mjs';

const compareAsc = (a, b) => (a > b) - (a < b);

// deterministic random for easier verification
function makeArray(n) {
  return Object.freeze(Array.from({ length: n }, (_, i) => (i * 0x9e3779b1) >>> 0));
}
function* makeIterable(n) {
  for (let i = 0; i < n; i++) yield (i * 0x9e3779b1) >>> 0;
}
async function* makeAsyncIterable(n) {
  for (let i = 0; i < n; i++) yield (i * 0x9e3779b1) >>> 0;
}
function makeTypedArray(n) {
  return Uint32Array.from(makeArray(n));
}

const sizes = [
  { n: 1e1, ks: [1, 1e1] },
  { n: 1e2, ks: [1, 1e1, 1e2] },
  { n: 1e3, ks: [1, 1e1, 1e2, 1e3] },
  { n: 1e4, ks: [1, 1e1, 1e2, 1e3, 1e4] },
  { n: 1e5, ks: [1, 1e1, 1e2, 1e3, 1e4, 1e5] },
  { n: 1e6, ks: [1, 1e1, 1e2, 1e3, 1e4, 1e5, 1e6] },
];

for (const { n, ks } of sizes) {
  const data = makeArray(n);
  const typedData = makeTypedArray(n);

  for (const k of ks) {
    const expected = data.toSorted(compareAsc).slice(-k);
    const expectedTyped = Array.from(typedData.toSorted(compareAsc).slice(-k));
    const label = `n=${n} k=${k}`;

    suite(`array ${label}`, () => {
      bench(`array > polyfill .topStrict > ${label}`, (b) => {
        b.start();
        const result = data.topStrict(k, compareAsc);
        b.end(1);
        deepEqual(result, expected);
      });
      bench(`array > polyfill .top > ${label}`, (b) => {
        b.start();
        const result = data.top(k, compareAsc);
        b.end(1);
      });
      bench(`array > iter-tools __takeSorted + toArray > ${label}`, (b) => {
        b.start();
        const result = __takeSorted(data, k, compareAsc).toArray();
        b.end(1);
        deepEqual(result, expected);
      });
      bench(`array > toSorted + slice > ${label}`, (b) => {
        b.start();
        const result = data.toSorted(compareAsc).slice(-k);
        b.end(1);
        deepEqual(result, expected);
      });
    });

    suite(`iterable ${label}`, () => {
      bench(`iterable > polyfill .topStrict > ${label}`, (b) => {
        const iterable = makeIterable(n);
        b.start();
        const result = iterable.topStrict(k, compareAsc);
        b.end(1);
        deepEqual(result, expected);
      });
      bench(`iterable > polyfill .top > ${label}`, (b) => {
        const iterable = makeIterable(n);
        b.start();
        const result = iterable.top(k, compareAsc);
        b.end(1);
      });
      bench(`iterable > iter-tools __takeSorted + toArray > ${label}`, (b) => {
        const iterable = makeIterable(n);
        b.start();
        const result = __takeSorted(iterable, k, compareAsc).toArray();
        b.end(1);
        deepEqual(result, expected);
      });
      bench(`iterable > toArray + sort + slice > ${label}`, (b) => {
        const iterable = makeIterable(n);
        b.start();
        const result = iterable.toArray().sort(compareAsc).slice(-k);
        b.end(1);
        deepEqual(result, expected);
      });
    });

    suite(`async iterable ${label}`, () => {
      bench(`async iterable > polyfill .asyncTopStrict > ${label}`, async (b) => {
        const iterable = makeAsyncIterable(n);
        b.start();
        const result = await iterable.asyncTopStrict(k, compareAsc);
        b.end(1);
        deepEqual(result, expected);
      });
      bench(`async iterable > polyfill .asyncTop > ${label}`, async (b) => {
        const iterable = makeAsyncIterable(n);
        b.start();
        const result = await iterable.asyncTop(k, compareAsc);
        b.end(1);
      });
      bench(`async iterable > iter-tools __asyncTakeSorted + fromAsync > ${label}`, async (b) => {
        const iterable = makeAsyncIterable(n);
        b.start();
        const result = await Array.fromAsync(__asyncTakeSorted(iterable, k, compareAsc));
        b.end(1);
        deepEqual(result, expected);
      });
      bench(`async iterable > Array.fromAsync + sort + slice > ${label}`, async (b) => {
        const iterable = makeAsyncIterable(n);
        b.start();
        const result = (await Array.fromAsync(iterable))
          .sort(compareAsc)
          .slice(-k);
        b.end(1);
        deepEqual(result, expected);
      });
    });

    suite(`typedarray ${label}`, () => {
      bench(`typedarray > polyfill .topStrict > ${label}`, (b) => {
        b.start();
        const result = typedData.topStrict(k, compareAsc);
        b.end(1);
        deepEqual(result, expectedTyped);
      });
      bench(`typedarray > polyfill .top > ${label}`, (b) => {
        b.start();
        const result = typedData.top(k, compareAsc);
        b.end(1);
      });
      bench(`typedarray > iter-tools __takeSorted + toArray > ${label}`, (b) => {
        b.start();
        const result = __takeSorted(typedData, k, compareAsc).toArray();
        b.end(1);
        deepEqual(result, expectedTyped);
      });
      bench(`typedarray > toSorted + slice > ${label}`, (b) => {
        b.start();
        const result = Array.from(
          typedData.toSorted(compareAsc).slice(-k)
        );
        b.end(1);
        deepEqual(result, expectedTyped);
      });
    });
  }
}
