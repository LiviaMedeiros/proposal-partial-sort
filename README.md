# Partial Sort

Status: Stage 0

## The problem

In many applications, sorting frequently comes with selecting "Top K" elements when we don't really want *every* item of array being ordered, we just need a few items from the top. Sometimes just one.

In JavaScript, it's typically done in one of these:
```js
const topItemsFromLegacy = [...array].sort(compareFn).slice(0, k);
const topItemsFromModern = array.toSorted(compareFn).slice(0, k);
const topItemSingle = array.toSorted(compareFn)[0];
const [ itemFirst, itemSecond, itemThird ] = array.toSorted(compareFn);
```

Any of these approaches has an issue when `array.length ≫ k`: before taking the few elements, we have to perform full sort and allocate new array, even though most of items will be discarded right away. This comes with significant overhead in terms of both CPU time and memory consumption.

### Typical usecases

#### Leaderboards & ranking

Textbook example, rank and show top scores.

This pattern applies to game leaderboards, most active users, popular products, etc.

#### Analytics and reporting

Anything where we have a lot of data, define a metric and want to see "top few X that Y the most".

- Most frequent search queries
- Products with highest/lowest revenue
- Most common errors or warnings
- Most CPU-heavy or memory-heavy tasks
- Basically any other business-specific analytics

#### Search and recommendation systems

Searching systems often calculate relevance score and show top k items sorted by this score.

The selection is frequently shuffled to make it less irrigatingly obvious and spliced with promoted items but the basic way to get the selected set is usually partial sort.

#### Anything else where full sorting takes too much resources

Let's say, we are running out of space and want to find biggest files. There might be millions of files and we don't need more than 100, but sorting them will cause OOM.

#### Streaming data

Logs, chat messages, tables, anything that has many lines and is either emitted as stream, or is just a file than can be read line by line without mapping whole thing in memory. Full sorting, even if not reaching OOM threshold, has to hold everything in memory until all data is read. Partial sort would only hold desired amount of items.

#### And so on...

The [.sort().slice()](https://github.com/search?q=%2F%5C.%5Cs*%28%3F%3Asort%7CtoSorted%29%5Cs*%5C%28%28%3F%3A%5B%5E%28%29%5D%7C%5C%28%28%3F%3A%5B%5E%28%29%5D%7C%5C%28%5B%5E%28%29%5D*%5C%29%29*%5C%29%29*%5C%29%5Cs*%5C.%5Cs*slice%5Cs*%5C%28%5Cs*%28%3F%3A%5B%5E%28%29%5Cs%5D%7C%5C%28%28%3F%3A%5B%5E%28%29%5D%7C%5C%28%5B%5E%28%29%5D*%5C%29%29*%5C%29%29%28%3F%3A%28%3F%3A%5B%5E%28%29%5D%7C%5C%28%28%3F%3A%5B%5E%28%29%5D*%7C%5B%5E%28%29%5D%7C%5C%28%5B%5E%28%29%5D*%5C%29%29*%5C%29%29*%29%5C%29%2F+language%3Ajavascript&type=code) pattern happens quite frequently in the wild.

## Solution

We can improve this from `O(n log n)` time and `O(n)` space complexity to `O(n log k)` time and `O(k)` memory by ignoring every `x > max(H)` element, where `H` is the set of element currently held.

## Proposed API

`Iterator.prototype.top(k, compareFn)`.

```js
const array = [ 5, 1, 4, 3, 6, 8, 2, 7, 9 ];
const topItemsFromFuture = array.values().top(3); // [ 1, 2, 3 ]
```

## Additional API considering for this proposal

- `AsyncIterator.prototype.top(k, compareFn)`.
  Same but for `AsyncIterator`.
  Pros:
    - lazy calculation gets lazier
    - faster and better than `(await Array.fromAsync(asyncIterator)).sort(compareFn).slice(-k)`
    - consistency
  Cons:
    - [Async Iterator Helpers](https://tc39.es/proposal-async-iterator-helpers/) are currently at Stage 2 draft stage
    - might be slower than purely sync version
- `Array.prototype.top(k, compareFn)`.
  Same but for `Array`.
  Pros:
    - nice syntax sugar for rewriting legacy code
    - might be optimized in native implementations if `length` is known.
  Cons:
    - implementors are reluctant about adding new methods on `Array.prototype`
- `TypedArray.prototype.top(k, compareFn)`.
  Same but for `TypedArray`s.
  Pros:
    - consistency
  Cons:
    - usecases currently unknown

## Prior art

- C++: `std::partial_sort_copy`
- Python: `heapq.nsmallest`
- Rust: `select_nth_unstable_by`
- D: `partialSort`
- Haskell: has this by design
- SQL: any decent engine does this for `ORDER BY ... LIMIT k`

## Name bikeshedding

- `top`
- `toPartialSorted`
- `toSortedSlice`
- `takeSmallest`
- etc.

## Alternative API

### Extending `Array.prototype.toSorted(compareFn)` into `Array.prototype.toSorted(compareFn, k)`.

This proposal prefers defining separate method, because:
- Adding new method is likely to be less breaking change than changing signature of already implemented method
- The internal implementation for partial sort should be different from regular sort, which will likely introduce incompatibility or surprising behaviour (especially if `compareFn` has side effects)
- We don't chase inplace partial sort so it would be incompatible with `Array.prototype.sort`
- We focus on `Iterator` first, enabling memory-friendly evaluation

### Leaving `array.sort(compareFn).slice(...)` optimization to engines

Implementations can not automatically perform partial sort when they see sort+slice combo, because they have to follow spec and comply with observable behaviours.
- What if `array` is a proxy, trapping indexed getters and `length`?
- What if `array` is inspected when it's supposed to be fully sorted?
- What if `compareFn` has side effects?
- What if `compareFn` throws?

Also even if optimized, it still requires building `Array` first, making it consume `O(n)` memory even when it's avoidable.

## Polyfill

See [polyfill.mjs](./polyfill.mjs).

This polyfill is not production-ready, does not follow any formal spec, and will definitely have multiple breaking changes.

## Benchmark

See [benchmark.mjs](./benchmark.mjs).

The benchmark uses Node.js's builtin `node:bench` module. It compares polyfilled impelementations against `.toSorted().slice()` and `iter-tools`'s `__takeSorted()`.

### Benchmark results

<details>
<summary>Raw results</summary>

```r
node: v28.0.0-pre (V8 15.8.62.61-node.4), linux x64 (Linux 7.3.7-gentoo-g7)
cpu: 24 x Intel(R) Xeon(R) CPU           X5675  @ 3.07GHz (available parallelism: 24)
memory: 47.2 GiB total, 46.3 GiB free
load average: 0.15, 0.03, 0.01
exec argv: --experimental-bench --bench

benchmark | samples | mean rate | 95% CI | median rate | warning
array > polyfill .topStrict > n=10 k=1 | 30 | 225.32k ops/s | [212.45k ops/s, 238.20k ops/s] | 234.77k ops/s | noisy, skewed
array > polyfill .top > n=10 k=1 | 30 | 217.81k ops/s | [213.08k ops/s, 222.55k ops/s] | 217.02k ops/s | noisy, skewed
array > iter-tools __takeSorted + toArray > n=10 k=1 | 30 | 31.00k ops/s | [29.48k ops/s, 32.51k ops/s] | 32.27k ops/s | noisy, skewed
array > toSorted + slice > n=10 k=1 | 30 | 188.01k ops/s | [186.55k ops/s, 189.47k ops/s] | 188.13k ops/s |
iterable > polyfill .topStrict > n=10 k=1 | 30 | 162.22k ops/s | [146.08k ops/s, 178.37k ops/s] | 171.56k ops/s | noisy, skewed
iterable > polyfill .top > n=10 k=1 | 30 | 214.64k ops/s | [204.61k ops/s, 224.68k ops/s] | 220.09k ops/s | noisy, skewed
iterable > iter-tools __takeSorted + toArray > n=10 k=1 | 30 | 42.54k ops/s | [39.44k ops/s, 45.64k ops/s] | 47.38k ops/s | noisy, skewed
iterable > toArray + sort + slice > n=10 k=1 | 30 | 215.47k ops/s | [212.49k ops/s, 218.45k ops/s] | 214.64k ops/s | skewed
async iterable > polyfill .asyncTopStrict > n=10 k=1 | 30 | 78.45k ops/s | [77.37k ops/s, 79.53k ops/s] | 78.02k ops/s | skewed
async iterable > polyfill .asyncTop > n=10 k=1 | 30 | 41.19k ops/s | [39.86k ops/s, 42.51k ops/s] | 41.61k ops/s | noisy, skewed
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=10 k=1 | 30 | 15.16k ops/s | [13.79k ops/s, 16.54k ops/s] | 13.93k ops/s | noisy
async iterable > Array.fromAsync + sort + slice > n=10 k=1 | 30 | 63.29k ops/s | [61.06k ops/s, 65.52k ops/s] | 64.23k ops/s | noisy, skewed
typedarray > polyfill .topStrict > n=10 k=1 | 30 | 169.73k ops/s | [161.07k ops/s, 178.39k ops/s] | 176.41k ops/s | noisy, skewed
typedarray > polyfill .top > n=10 k=1 | 30 | 160.20k ops/s | [154.95k ops/s, 165.45k ops/s] | 161.88k ops/s | noisy, skewed
typedarray > iter-tools __takeSorted + toArray > n=10 k=1 | 30 | 40.27k ops/s | [37.65k ops/s, 42.90k ops/s] | 43.43k ops/s | noisy, skewed
typedarray > toSorted + slice > n=10 k=1 | 30 | 104.36k ops/s | [101.74k ops/s, 106.98k ops/s] | 103.77k ops/s | noisy, skewed
array > polyfill .topStrict > n=10 k=10 | 30 | 115.47k ops/s | [110.39k ops/s, 120.56k ops/s] | 116.76k ops/s | noisy
array > polyfill .top > n=10 k=10 | 30 | 138.76k ops/s | [130.11k ops/s, 147.42k ops/s] | 142.19k ops/s | noisy, skewed
array > iter-tools __takeSorted + toArray > n=10 k=10 | 30 | 29.26k ops/s | [27.02k ops/s, 31.50k ops/s] | 29.32k ops/s | noisy
array > toSorted + slice > n=10 k=10 | 30 | 184.24k ops/s | [176.18k ops/s, 192.31k ops/s] | 188.04k ops/s | noisy, skewed
iterable > polyfill .topStrict > n=10 k=10 | 30 | 147.14k ops/s | [126.76k ops/s, 167.51k ops/s] | 143.64k ops/s | noisy
iterable > polyfill .top > n=10 k=10 | 30 | 207.50k ops/s | [174.75k ops/s, 240.25k ops/s] | 162.76k ops/s | noisy
iterable > iter-tools __takeSorted + toArray > n=10 k=10 | 30 | 33.75k ops/s | [30.70k ops/s, 36.80k ops/s] | 33.57k ops/s | noisy
iterable > toArray + sort + slice > n=10 k=10 | 30 | 218.77k ops/s | [210.00k ops/s, 227.55k ops/s] | 215.43k ops/s | noisy, skewed
async iterable > polyfill .asyncTopStrict > n=10 k=10 | 30 | 67.42k ops/s | [66.98k ops/s, 67.85k ops/s] | 67.38k ops/s |
async iterable > polyfill .asyncTop > n=10 k=10 | 30 | 43.45k ops/s | [40.16k ops/s, 46.74k ops/s] | 46.01k ops/s | noisy, skewed
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=10 k=10 | 30 | 16.06k ops/s | [14.86k ops/s, 17.27k ops/s] | 15.46k ops/s | noisy
async iterable > Array.fromAsync + sort + slice > n=10 k=10 | 30 | 69.05k ops/s | [68.02k ops/s, 70.07k ops/s] | 69.60k ops/s | skewed
typedarray > polyfill .topStrict > n=10 k=10 | 30 | 137.84k ops/s | [133.44k ops/s, 142.25k ops/s] | 136.27k ops/s | noisy, skewed
typedarray > polyfill .top > n=10 k=10 | 30 | 176.18k ops/s | [171.17k ops/s, 181.20k ops/s] | 175.76k ops/s | noisy, skewed
typedarray > iter-tools __takeSorted + toArray > n=10 k=10 | 30 | 28.07k ops/s | [26.19k ops/s, 29.94k ops/s] | 29.31k ops/s | noisy
typedarray > toSorted + slice > n=10 k=10 | 30 | 83.02k ops/s | [81.24k ops/s, 84.79k ops/s] | 83.18k ops/s | noisy
array > polyfill .topStrict > n=100 k=1 | 30 | 158.72k ops/s | [147.83k ops/s, 169.61k ops/s] | 163.99k ops/s | noisy, skewed
array > polyfill .top > n=100 k=1 | 30 | 157.79k ops/s | [147.49k ops/s, 168.10k ops/s] | 164.07k ops/s | noisy, skewed
array > iter-tools __takeSorted + toArray > n=100 k=1 | 30 | 12.61k ops/s | [11.92k ops/s, 13.30k ops/s] | 13.18k ops/s | noisy, skewed
array > toSorted + slice > n=100 k=1 | 30 | 33.37k ops/s | [31.99k ops/s, 34.74k ops/s] | 34.56k ops/s | noisy, skewed
iterable > polyfill .topStrict > n=100 k=1 | 30 | 69.42k ops/s | [66.68k ops/s, 72.16k ops/s] | 71.29k ops/s | noisy, skewed
iterable > polyfill .top > n=100 k=1 | 30 | 121.02k ops/s | [116.22k ops/s, 125.83k ops/s] | 123.54k ops/s | noisy, skewed
iterable > iter-tools __takeSorted + toArray > n=100 k=1 | 30 | 14.12k ops/s | [13.68k ops/s, 14.55k ops/s] | 14.59k ops/s | noisy, skewed
iterable > toArray + sort + slice > n=100 k=1 | 30 | 35.18k ops/s | [33.98k ops/s, 36.37k ops/s] | 36.08k ops/s | noisy, skewed
async iterable > polyfill .asyncTopStrict > n=100 k=1 | 30 | 11.45k ops/s | [10.82k ops/s, 12.07k ops/s] | 11.52k ops/s | noisy, skewed
async iterable > polyfill .asyncTop > n=100 k=1 | 30 | 28.43k ops/s | [26.05k ops/s, 30.81k ops/s] | 24.51k ops/s | noisy
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=100 k=1 | 30 | 5.24k ops/s | [4.25k ops/s, 6.23k ops/s] | 5.60k ops/s | noisy
async iterable > Array.fromAsync + sort + slice > n=100 k=1 | 30 | 9.64k ops/s | [9.12k ops/s, 10.16k ops/s] | 9.82k ops/s | noisy, skewed
typedarray > polyfill .topStrict > n=100 k=1 | 30 | 135.74k ops/s | [134.02k ops/s, 137.46k ops/s] | 134.05k ops/s |
typedarray > polyfill .top > n=100 k=1 | 30 | 124.15k ops/s | [112.77k ops/s, 135.53k ops/s] | 135.24k ops/s | noisy, skewed
typedarray > iter-tools __takeSorted + toArray > n=100 k=1 | 30 | 22.07k ops/s | [20.38k ops/s, 23.77k ops/s] | 20.76k ops/s | noisy
typedarray > toSorted + slice > n=100 k=1 | 30 | 28.99k ops/s | [28.52k ops/s, 29.45k ops/s] | 29.33k ops/s | skewed
array > polyfill .topStrict > n=100 k=10 | 30 | 60.79k ops/s | [53.37k ops/s, 68.21k ops/s] | 74.18k ops/s | noisy
array > polyfill .top > n=100 k=10 | 30 | 29.81k ops/s | [27.10k ops/s, 32.51k ops/s] | 33.32k ops/s | noisy, skewed
array > iter-tools __takeSorted + toArray > n=100 k=10 | 30 | 16.98k ops/s | [15.64k ops/s, 18.32k ops/s] | 17.63k ops/s | noisy
array > toSorted + slice > n=100 k=10 | 30 | 24.80k ops/s | [24.32k ops/s, 25.28k ops/s] | 25.34k ops/s | noisy, skewed
iterable > polyfill .topStrict > n=100 k=10 | 30 | 62.66k ops/s | [60.22k ops/s, 65.09k ops/s] | 64.67k ops/s | noisy, skewed
iterable > polyfill .top > n=100 k=10 | 30 | 25.35k ops/s | [24.60k ops/s, 26.09k ops/s] | 26.53k ops/s | noisy
iterable > iter-tools __takeSorted + toArray > n=100 k=10 | 30 | 16.66k ops/s | [15.30k ops/s, 18.01k ops/s] | 15.97k ops/s | noisy
iterable > toArray + sort + slice > n=100 k=10 | 30 | 20.87k ops/s | [19.16k ops/s, 22.57k ops/s] | 22.42k ops/s | noisy, skewed
async iterable > polyfill .asyncTopStrict > n=100 k=10 | 30 | 23.25k ops/s | [21.41k ops/s, 25.10k ops/s] | 23.57k ops/s | noisy
async iterable > polyfill .asyncTop > n=100 k=10 | 30 | 10.21k ops/s | [9.43k ops/s, 10.98k ops/s] | 10.60k ops/s | noisy, skewed
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=100 k=10 | 30 | 7.33k ops/s | [7.02k ops/s, 7.63k ops/s] | 7.48k ops/s | noisy, skewed
async iterable > Array.fromAsync + sort + slice > n=100 k=10 | 30 | 10.03k ops/s | [9.85k ops/s, 10.22k ops/s] | 9.94k ops/s |
typedarray > polyfill .topStrict > n=100 k=10 | 30 | 39.89k ops/s | [34.01k ops/s, 45.78k ops/s] | 32.05k ops/s | noisy, skewed
typedarray > polyfill .top > n=100 k=10 | 30 | 29.68k ops/s | [27.76k ops/s, 31.60k ops/s] | 32.33k ops/s | noisy, skewed
typedarray > iter-tools __takeSorted + toArray > n=100 k=10 | 30 | 19.34k ops/s | [18.12k ops/s, 20.56k ops/s] | 18.71k ops/s | noisy
typedarray > toSorted + slice > n=100 k=10 | 30 | 27.92k ops/s | [25.87k ops/s, 29.96k ops/s] | 28.15k ops/s | noisy, skewed
array > polyfill .topStrict > n=100 k=100 | 30 | 12.54k ops/s | [11.85k ops/s, 13.23k ops/s] | 13.23k ops/s | noisy, skewed
array > polyfill .top > n=100 k=100 | 30 | 48.60k ops/s | [38.95k ops/s, 58.26k ops/s] | 26.24k ops/s | noisy
array > iter-tools __takeSorted + toArray > n=100 k=100 | 30 | 6.38k ops/s | [4.66k ops/s, 8.10k ops/s] | 4.74k ops/s | noisy
array > toSorted + slice > n=100 k=100 | 30 | 25.08k ops/s | [24.57k ops/s, 25.59k ops/s] | 25.62k ops/s | noisy, skewed
iterable > polyfill .topStrict > n=100 k=100 | 30 | 24.50k ops/s | [21.95k ops/s, 27.05k ops/s] | 29.10k ops/s | noisy
iterable > polyfill .top > n=100 k=100 | 30 | 20.42k ops/s | [19.20k ops/s, 21.65k ops/s] | 20.73k ops/s | noisy, skewed
iterable > iter-tools __takeSorted + toArray > n=100 k=100 | 30 | 12.46k ops/s | [11.48k ops/s, 13.45k ops/s] | 14.01k ops/s | noisy
iterable > toArray + sort + slice > n=100 k=100 | 30 | 21.53k ops/s | [21.06k ops/s, 22.00k ops/s] | 22.16k ops/s | noisy, skewed
async iterable > polyfill .asyncTopStrict > n=100 k=100 | 30 | 16.86k ops/s | [15.74k ops/s, 17.98k ops/s] | 18.50k ops/s | noisy
async iterable > polyfill .asyncTop > n=100 k=100 | 30 | 9.93k ops/s | [9.74k ops/s, 10.13k ops/s] | 9.77k ops/s | noisy
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=100 k=100 | 30 | 5.42k ops/s | [5.34k ops/s, 5.51k ops/s] | 5.46k ops/s | skewed
async iterable > Array.fromAsync + sort + slice > n=100 k=100 | 30 | 9.73k ops/s | [8.74k ops/s, 10.72k ops/s] | 10.61k ops/s | noisy, skewed
typedarray > polyfill .topStrict > n=100 k=100 | 30 | 23.43k ops/s | [20.75k ops/s, 26.10k ops/s] | 17.71k ops/s | noisy
typedarray > polyfill .top > n=100 k=100 | 30 | 17.77k ops/s | [14.53k ops/s, 21.01k ops/s] | 21.21k ops/s | noisy
typedarray > iter-tools __takeSorted + toArray > n=100 k=100 | 30 | 13.84k ops/s | [12.70k ops/s, 14.97k ops/s] | 15.02k ops/s | noisy, skewed
typedarray > toSorted + slice > n=100 k=100 | 30 | 23.78k ops/s | [23.23k ops/s, 24.34k ops/s] | 24.43k ops/s | noisy, skewed
array > polyfill .topStrict > n=1000 k=1 | 30 | 22.29k ops/s | [21.79k ops/s, 22.79k ops/s] | 22.91k ops/s | noisy, skewed
array > polyfill .top > n=1000 k=1 | 30 | 29.31k ops/s | [27.47k ops/s, 31.16k ops/s] | 28.03k ops/s | noisy, skewed
array > iter-tools __takeSorted + toArray > n=1000 k=1 | 30 | 5.59k ops/s | [5.39k ops/s, 5.79k ops/s] | 5.44k ops/s | noisy
array > toSorted + slice > n=1000 k=1 | 30 | 2.69k ops/s | [2.54k ops/s, 2.85k ops/s] | 2.93k ops/s | noisy
iterable > polyfill .topStrict > n=1000 k=1 | 30 | 12.37k ops/s | [12.15k ops/s, 12.59k ops/s] | 12.25k ops/s |
iterable > polyfill .top > n=1000 k=1 | 30 | 18.79k ops/s | [18.49k ops/s, 19.09k ops/s] | 19.01k ops/s | skewed
iterable > iter-tools __takeSorted + toArray > n=1000 k=1 | 30 | 4.15k ops/s | [3.57k ops/s, 4.74k ops/s] | 3.86k ops/s | noisy
iterable > toArray + sort + slice > n=1000 k=1 | 30 | 2.64k ops/s | [2.42k ops/s, 2.85k ops/s] | 2.97k ops/s | noisy
async iterable > polyfill .asyncTopStrict > n=1000 k=1 | 30 | 3.67k ops/s | [3.19k ops/s, 4.16k ops/s] | 4.50k ops/s | noisy
async iterable > polyfill .asyncTop > n=1000 k=1 | 30 | 3.52k ops/s | [3.00k ops/s, 4.04k ops/s] | 4.49k ops/s | noisy
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=1000 k=1 | 30 | 1.31k ops/s | [1.24k ops/s, 1.38k ops/s] | 1.37k ops/s | noisy, skewed
async iterable > Array.fromAsync + sort + slice > n=1000 k=1 | 30 | 2.02k ops/s | [1.96k ops/s, 2.08k ops/s] | 2.09k ops/s | noisy, skewed
typedarray > polyfill .topStrict > n=1000 k=1 | 30 | 27.30k ops/s | [26.80k ops/s, 27.79k ops/s] | 27.63k ops/s | skewed
typedarray > polyfill .top > n=1000 k=1 | 30 | 27.81k ops/s | [27.39k ops/s, 28.22k ops/s] | 28.05k ops/s | skewed
typedarray > iter-tools __takeSorted + toArray > n=1000 k=1 | 30 | 6.10k ops/s | [6.05k ops/s, 6.16k ops/s] | 6.16k ops/s | skewed
typedarray > toSorted + slice > n=1000 k=1 | 30 | 4.73k ops/s | [4.70k ops/s, 4.76k ops/s] | 4.77k ops/s | skewed
array > polyfill .topStrict > n=1000 k=10 | 30 | 15.89k ops/s | [14.40k ops/s, 17.38k ops/s] | 17.00k ops/s | noisy, skewed
array > polyfill .top > n=1000 k=10 | 30 | 30.49k ops/s | [29.68k ops/s, 31.30k ops/s] | 31.18k ops/s | noisy, skewed
array > iter-tools __takeSorted + toArray > n=1000 k=10 | 30 | 3.77k ops/s | [3.68k ops/s, 3.85k ops/s] | 3.80k ops/s | noisy
array > toSorted + slice > n=1000 k=10 | 30 | 2.69k ops/s | [2.54k ops/s, 2.85k ops/s] | 2.95k ops/s | noisy
iterable > polyfill .topStrict > n=1000 k=10 | 30 | 16.63k ops/s | [16.42k ops/s, 16.84k ops/s] | 16.90k ops/s | skewed
iterable > polyfill .top > n=1000 k=10 | 30 | 11.38k ops/s | [10.67k ops/s, 12.09k ops/s] | 11.68k ops/s | noisy, skewed
iterable > iter-tools __takeSorted + toArray > n=1000 k=10 | 30 | 3.81k ops/s | [3.77k ops/s, 3.85k ops/s] | 3.86k ops/s |
iterable > toArray + sort + slice > n=1000 k=10 | 30 | 2.71k ops/s | [2.51k ops/s, 2.91k ops/s] | 3.00k ops/s | noisy, skewed
async iterable > polyfill .asyncTopStrict > n=1000 k=10 | 30 | 3.67k ops/s | [3.08k ops/s, 4.26k ops/s] | 4.77k ops/s | noisy
async iterable > polyfill .asyncTop > n=1000 k=10 | 30 | 3.96k ops/s | [3.41k ops/s, 4.52k ops/s] | 4.95k ops/s | noisy
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=1000 k=10 | 30 | 1.17k ops/s | [1.12k ops/s, 1.23k ops/s] | 1.22k ops/s | noisy, skewed
async iterable > Array.fromAsync + sort + slice > n=1000 k=10 | 30 | 2.03k ops/s | [1.97k ops/s, 2.09k ops/s] | 2.09k ops/s | noisy, skewed
typedarray > polyfill .topStrict > n=1000 k=10 | 30 | 23.68k ops/s | [23.50k ops/s, 23.87k ops/s] | 23.84k ops/s | skewed
typedarray > polyfill .top > n=1000 k=10 | 30 | 26.03k ops/s | [25.70k ops/s, 26.37k ops/s] | 26.39k ops/s | skewed
typedarray > iter-tools __takeSorted + toArray > n=1000 k=10 | 30 | 4.06k ops/s | [4.03k ops/s, 4.09k ops/s] | 4.10k ops/s | skewed
typedarray > toSorted + slice > n=1000 k=10 | 30 | 4.73k ops/s | [4.70k ops/s, 4.75k ops/s] | 4.76k ops/s | skewed
array > polyfill .topStrict > n=1000 k=100 | 30 | 6.42k ops/s | [5.20k ops/s, 7.64k ops/s] | 4.13k ops/s | noisy
array > polyfill .top > n=1000 k=100 | 30 | 17.73k ops/s | [17.45k ops/s, 18.02k ops/s] | 18.00k ops/s | skewed
array > iter-tools __takeSorted + toArray > n=1000 k=100 | 30 | 2.68k ops/s | [2.67k ops/s, 2.69k ops/s] | 2.69k ops/s | skewed
array > toSorted + slice > n=1000 k=100 | 30 | 2.94k ops/s | [2.93k ops/s, 2.96k ops/s] | 2.96k ops/s |
iterable > polyfill .topStrict > n=1000 k=100 | 30 | 8.64k ops/s | [8.54k ops/s, 8.74k ops/s] | 8.73k ops/s | skewed
iterable > polyfill .top > n=1000 k=100 | 30 | 8.61k ops/s | [8.18k ops/s, 9.03k ops/s] | 8.87k ops/s | noisy, skewed
iterable > iter-tools __takeSorted + toArray > n=1000 k=100 | 30 | 2.57k ops/s | [2.55k ops/s, 2.58k ops/s] | 2.58k ops/s |
iterable > toArray + sort + slice > n=1000 k=100 | 30 | 2.35k ops/s | [2.11k ops/s, 2.60k ops/s] | 1.86k ops/s | noisy
async iterable > polyfill .asyncTopStrict > n=1000 k=100 | 30 | 3.21k ops/s | [2.84k ops/s, 3.58k ops/s] | 3.73k ops/s | noisy, skewed
async iterable > polyfill .asyncTop > n=1000 k=100 | 30 | 3.48k ops/s | [3.01k ops/s, 3.95k ops/s] | 4.27k ops/s | noisy
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=1000 k=100 | 30 | 998.25 ops/s | [972.61 ops/s, 1.02k ops/s] | 988.70 ops/s | noisy
async iterable > Array.fromAsync + sort + slice > n=1000 k=100 | 30 | 2.10k ops/s | [2.10k ops/s, 2.11k ops/s] | 2.10k ops/s |
typedarray > polyfill .topStrict > n=1000 k=100 | 30 | 10.20k ops/s | [10.10k ops/s, 10.31k ops/s] | 10.17k ops/s |
typedarray > polyfill .top > n=1000 k=100 | 30 | 15.93k ops/s | [15.72k ops/s, 16.14k ops/s] | 16.05k ops/s | skewed
typedarray > iter-tools __takeSorted + toArray > n=1000 k=100 | 30 | 2.66k ops/s | [2.65k ops/s, 2.68k ops/s] | 2.67k ops/s |
typedarray > toSorted + slice > n=1000 k=100 | 30 | 4.61k ops/s | [4.58k ops/s, 4.64k ops/s] | 4.64k ops/s | skewed
array > polyfill .topStrict > n=1000 k=1000 | 30 | 3.14k ops/s | [3.13k ops/s, 3.15k ops/s] | 3.16k ops/s |
array > polyfill .top > n=1000 k=1000 | 30 | 18.33k ops/s | [18.05k ops/s, 18.60k ops/s] | 18.53k ops/s |
array > iter-tools __takeSorted + toArray > n=1000 k=1000 | 30 | 1.75k ops/s | [1.73k ops/s, 1.76k ops/s] | 1.75k ops/s | skewed
array > toSorted + slice > n=1000 k=1000 | 30 | 2.94k ops/s | [2.93k ops/s, 2.95k ops/s] | 2.96k ops/s |
iterable > polyfill .topStrict > n=1000 k=1000 | 30 | 2.51k ops/s | [2.31k ops/s, 2.72k ops/s] | 2.85k ops/s | noisy
iterable > polyfill .top > n=1000 k=1000 | 30 | 12.55k ops/s | [12.34k ops/s, 12.76k ops/s] | 12.77k ops/s | skewed
iterable > iter-tools __takeSorted + toArray > n=1000 k=1000 | 30 | 1.67k ops/s | [1.66k ops/s, 1.68k ops/s] | 1.67k ops/s |
iterable > toArray + sort + slice > n=1000 k=1000 | 30 | 2.74k ops/s | [2.55k ops/s, 2.93k ops/s] | 3.01k ops/s | noisy, skewed
async iterable > polyfill .asyncTopStrict > n=1000 k=1000 | 30 | 1.90k ops/s | [1.78k ops/s, 2.01k ops/s] | 2.02k ops/s | noisy, skewed
async iterable > polyfill .asyncTop > n=1000 k=1000 | 30 | 2.99k ops/s | [2.48k ops/s, 3.51k ops/s] | 1.86k ops/s | noisy
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=1000 k=1000 | 30 | 661.36 ops/s | [645.32 ops/s, 677.39 ops/s] | 668.67 ops/s | noisy, skewed
async iterable > Array.fromAsync + sort + slice > n=1000 k=1000 | 30 | 2.10k ops/s | [2.09k ops/s, 2.11k ops/s] | 2.10k ops/s |
typedarray > polyfill .topStrict > n=1000 k=1000 | 30 | 3.09k ops/s | [3.07k ops/s, 3.10k ops/s] | 3.09k ops/s |
typedarray > polyfill .top > n=1000 k=1000 | 30 | 16.30k ops/s | [15.98k ops/s, 16.63k ops/s] | 16.62k ops/s | noisy, skewed
typedarray > iter-tools __takeSorted + toArray > n=1000 k=1000 | 30 | 1.73k ops/s | [1.71k ops/s, 1.74k ops/s] | 1.73k ops/s | skewed
typedarray > toSorted + slice > n=1000 k=1000 | 30 | 3.81k ops/s | [3.79k ops/s, 3.83k ops/s] | 3.84k ops/s |
array > polyfill .topStrict > n=10000 k=1 | 30 | 3.38k ops/s | [3.36k ops/s, 3.39k ops/s] | 3.40k ops/s |
array > polyfill .top > n=10000 k=1 | 30 | 3.66k ops/s | [3.64k ops/s, 3.68k ops/s] | 3.68k ops/s | skewed
array > iter-tools __takeSorted + toArray > n=10000 k=1 | 30 | 760.71 ops/s | [758.30 ops/s, 763.11 ops/s] | 761.36 ops/s | skewed
array > toSorted + slice > n=10000 k=1 | 30 | 246.67 ops/s | [246.59 ops/s, 246.74 ops/s] | 246.72 ops/s |
iterable > polyfill .topStrict > n=10000 k=1 | 30 | 1.96k ops/s | [1.96k ops/s, 1.97k ops/s] | 1.97k ops/s |
iterable > polyfill .top > n=10000 k=1 | 30 | 1.97k ops/s | [1.96k ops/s, 1.98k ops/s] | 1.97k ops/s |
iterable > iter-tools __takeSorted + toArray > n=10000 k=1 | 30 | 742.09 ops/s | [740.59 ops/s, 743.60 ops/s] | 743.52 ops/s | skewed
iterable > toArray + sort + slice > n=10000 k=1 | 30 | 259.65 ops/s | [254.30 ops/s, 264.99 ops/s] | 250.44 ops/s | noisy
async iterable > polyfill .asyncTopStrict > n=10000 k=1 | 30 | 544.07 ops/s | [541.65 ops/s, 546.49 ops/s] | 544.79 ops/s |
async iterable > polyfill .asyncTop > n=10000 k=1 | 30 | 541.45 ops/s | [539.59 ops/s, 543.32 ops/s] | 542.75 ops/s |
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=10000 k=1 | 30 | 155.16 ops/s | [154.83 ops/s, 155.50 ops/s] | 154.93 ops/s |
async iterable > Array.fromAsync + sort + slice > n=10000 k=1 | 30 | 188.55 ops/s | [188.37 ops/s, 188.73 ops/s] | 188.55 ops/s |
typedarray > polyfill .topStrict > n=10000 k=1 | 30 | 2.97k ops/s | [2.96k ops/s, 2.99k ops/s] | 3.00k ops/s |
typedarray > polyfill .top > n=10000 k=1 | 30 | 2.98k ops/s | [2.96k ops/s, 3.01k ops/s] | 3.01k ops/s |
typedarray > iter-tools __takeSorted + toArray > n=10000 k=1 | 30 | 726.07 ops/s | [725.00 ops/s, 727.14 ops/s] | 726.49 ops/s | skewed
typedarray > toSorted + slice > n=10000 k=1 | 30 | 394.75 ops/s | [394.41 ops/s, 395.08 ops/s] | 394.83 ops/s | skewed
array > polyfill .topStrict > n=10000 k=10 | 30 | 3.28k ops/s | [3.26k ops/s, 3.29k ops/s] | 3.30k ops/s |
array > polyfill .top > n=10000 k=10 | 30 | 3.60k ops/s | [3.57k ops/s, 3.63k ops/s] | 3.64k ops/s | skewed
array > iter-tools __takeSorted + toArray > n=10000 k=10 | 30 | 475.46 ops/s | [474.52 ops/s, 476.40 ops/s] | 475.56 ops/s |
array > toSorted + slice > n=10000 k=10 | 30 | 246.58 ops/s | [246.52 ops/s, 246.65 ops/s] | 246.58 ops/s |
iterable > polyfill .topStrict > n=10000 k=10 | 30 | 1.94k ops/s | [1.93k ops/s, 1.94k ops/s] | 1.94k ops/s |
iterable > polyfill .top > n=10000 k=10 | 30 | 1.92k ops/s | [1.87k ops/s, 1.97k ops/s] | 1.96k ops/s | noisy, skewed
iterable > iter-tools __takeSorted + toArray > n=10000 k=10 | 30 | 434.02 ops/s | [433.66 ops/s, 434.38 ops/s] | 434.16 ops/s |
iterable > toArray + sort + slice > n=10000 k=10 | 30 | 249.91 ops/s | [249.73 ops/s, 250.09 ops/s] | 249.93 ops/s |
async iterable > polyfill .asyncTopStrict > n=10000 k=10 | 30 | 608.40 ops/s | [606.32 ops/s, 610.49 ops/s] | 609.21 ops/s |
async iterable > polyfill .asyncTop > n=10000 k=10 | 30 | 606.04 ops/s | [603.97 ops/s, 608.12 ops/s] | 606.31 ops/s |
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=10000 k=10 | 30 | 156.08 ops/s | [155.77 ops/s, 156.39 ops/s] | 156.08 ops/s |
async iterable > Array.fromAsync + sort + slice > n=10000 k=10 | 30 | 211.95 ops/s | [211.65 ops/s, 212.25 ops/s] | 212.14 ops/s | skewed
typedarray > polyfill .topStrict > n=10000 k=10 | 30 | 3.26k ops/s | [3.23k ops/s, 3.28k ops/s] | 3.27k ops/s | skewed
typedarray > polyfill .top > n=10000 k=10 | 30 | 3.30k ops/s | [3.27k ops/s, 3.33k ops/s] | 3.32k ops/s | skewed
typedarray > iter-tools __takeSorted + toArray > n=10000 k=10 | 30 | 520.87 ops/s | [518.44 ops/s, 523.30 ops/s] | 522.38 ops/s | skewed
typedarray > toSorted + slice > n=10000 k=10 | 30 | 445.67 ops/s | [445.38 ops/s, 445.95 ops/s] | 445.60 ops/s |
array > polyfill .topStrict > n=10000 k=100 | 30 | 2.81k ops/s | [2.79k ops/s, 2.83k ops/s] | 2.84k ops/s |
array > polyfill .top > n=10000 k=100 | 30 | 3.43k ops/s | [3.39k ops/s, 3.48k ops/s] | 3.48k ops/s | skewed
array > iter-tools __takeSorted + toArray > n=10000 k=100 | 30 | 308.36 ops/s | [307.74 ops/s, 308.98 ops/s] | 308.69 ops/s | skewed
array > toSorted + slice > n=10000 k=100 | 30 | 246.61 ops/s | [246.50 ops/s, 246.72 ops/s] | 246.65 ops/s | skewed
iterable > polyfill .topStrict > n=10000 k=100 | 30 | 1.64k ops/s | [1.63k ops/s, 1.64k ops/s] | 1.63k ops/s | skewed
iterable > polyfill .top > n=10000 k=100 | 30 | 1.80k ops/s | [1.80k ops/s, 1.81k ops/s] | 1.81k ops/s |
iterable > iter-tools __takeSorted + toArray > n=10000 k=100 | 30 | 290.25 ops/s | [289.86 ops/s, 290.64 ops/s] | 290.55 ops/s | skewed
iterable > toArray + sort + slice > n=10000 k=100 | 30 | 249.62 ops/s | [249.14 ops/s, 250.10 ops/s] | 249.68 ops/s | skewed
async iterable > polyfill .asyncTopStrict > n=10000 k=100 | 30 | 513.87 ops/s | [512.12 ops/s, 515.61 ops/s] | 514.48 ops/s |
async iterable > polyfill .asyncTop > n=10000 k=100 | 30 | 523.15 ops/s | [520.25 ops/s, 526.06 ops/s] | 524.62 ops/s | skewed
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=10000 k=100 | 30 | 121.38 ops/s | [121.22 ops/s, 121.54 ops/s] | 121.38 ops/s |
async iterable > Array.fromAsync + sort + slice > n=10000 k=100 | 30 | 187.99 ops/s | [187.80 ops/s, 188.19 ops/s] | 187.99 ops/s |
typedarray > polyfill .topStrict > n=10000 k=100 | 30 | 2.30k ops/s | [2.29k ops/s, 2.31k ops/s] | 2.31k ops/s |
typedarray > polyfill .top > n=10000 k=100 | 30 | 2.89k ops/s | [2.87k ops/s, 2.92k ops/s] | 2.93k ops/s |
typedarray > iter-tools __takeSorted + toArray > n=10000 k=100 | 30 | 341.76 ops/s | [341.08 ops/s, 342.44 ops/s] | 342.20 ops/s | skewed
typedarray > toSorted + slice > n=10000 k=100 | 30 | 443.61 ops/s | [443.12 ops/s, 444.10 ops/s] | 443.93 ops/s | skewed
array > polyfill .topStrict > n=10000 k=1000 | 30 | 900.69 ops/s | [897.62 ops/s, 903.77 ops/s] | 902.12 ops/s | skewed
array > polyfill .top > n=10000 k=1000 | 30 | 1.71k ops/s | [1.69k ops/s, 1.73k ops/s] | 1.73k ops/s |
array > iter-tools __takeSorted + toArray > n=10000 k=1000 | 30 | 246.12 ops/s | [245.90 ops/s, 246.33 ops/s] | 246.15 ops/s |
array > toSorted + slice > n=10000 k=1000 | 30 | 278.96 ops/s | [278.55 ops/s, 279.38 ops/s] | 278.75 ops/s |
iterable > polyfill .topStrict > n=10000 k=1000 | 30 | 766.55 ops/s | [763.75 ops/s, 769.35 ops/s] | 768.50 ops/s | skewed
iterable > polyfill .top > n=10000 k=1000 | 30 | 1.29k ops/s | [1.28k ops/s, 1.29k ops/s] | 1.29k ops/s | skewed
iterable > iter-tools __takeSorted + toArray > n=10000 k=1000 | 30 | 233.68 ops/s | [233.30 ops/s, 234.07 ops/s] | 233.43 ops/s | skewed
iterable > toArray + sort + slice > n=10000 k=1000 | 30 | 280.84 ops/s | [280.40 ops/s, 281.27 ops/s] | 280.96 ops/s | skewed
async iterable > polyfill .asyncTopStrict > n=10000 k=1000 | 30 | 365.98 ops/s | [353.89 ops/s, 378.07 ops/s] | 375.14 ops/s | noisy, skewed
async iterable > polyfill .asyncTop > n=10000 k=1000 | 30 | 485.74 ops/s | [483.58 ops/s, 487.91 ops/s] | 486.86 ops/s |
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=10000 k=1000 | 30 | 113.01 ops/s | [112.31 ops/s, 113.71 ops/s] | 114.03 ops/s | skewed
async iterable > Array.fromAsync + sort + slice > n=10000 k=1000 | 30 | 212.28 ops/s | [211.14 ops/s, 213.41 ops/s] | 212.67 ops/s | skewed
typedarray > polyfill .topStrict > n=10000 k=1000 | 30 | 873.32 ops/s | [870.17 ops/s, 876.48 ops/s] | 874.97 ops/s | skewed
typedarray > polyfill .top > n=10000 k=1000 | 30 | 1.56k ops/s | [1.55k ops/s, 1.58k ops/s] | 1.57k ops/s |
typedarray > iter-tools __takeSorted + toArray > n=10000 k=1000 | 30 | 242.92 ops/s | [242.76 ops/s, 243.08 ops/s] | 242.99 ops/s | skewed
typedarray > toSorted + slice > n=10000 k=1000 | 30 | 435.20 ops/s | [434.48 ops/s, 435.92 ops/s] | 435.34 ops/s | skewed
array > polyfill .topStrict > n=10000 k=10000 | 30 | 281.29 ops/s | [280.98 ops/s, 281.61 ops/s] | 281.52 ops/s |
array > polyfill .top > n=10000 k=10000 | 30 | 2.07k ops/s | [2.05k ops/s, 2.09k ops/s] | 2.08k ops/s | skewed
array > iter-tools __takeSorted + toArray > n=10000 k=10000 | 30 | 166.67 ops/s | [166.44 ops/s, 166.90 ops/s] | 166.45 ops/s |
array > toSorted + slice > n=10000 k=10000 | 30 | 279.76 ops/s | [279.50 ops/s, 280.01 ops/s] | 279.93 ops/s | skewed
iterable > polyfill .topStrict > n=10000 k=10000 | 30 | 261.39 ops/s | [260.43 ops/s, 262.34 ops/s] | 261.76 ops/s | skewed
iterable > polyfill .top > n=10000 k=10000 | 30 | 1.53k ops/s | [1.52k ops/s, 1.54k ops/s] | 1.53k ops/s |
iterable > iter-tools __takeSorted + toArray > n=10000 k=10000 | 30 | 161.24 ops/s | [160.78 ops/s, 161.69 ops/s] | 161.69 ops/s |
iterable > toArray + sort + slice > n=10000 k=10000 | 30 | 280.79 ops/s | [280.60 ops/s, 280.98 ops/s] | 280.81 ops/s |
async iterable > polyfill .asyncTopStrict > n=10000 k=10000 | 30 | 195.81 ops/s | [195.59 ops/s, 196.03 ops/s] | 195.99 ops/s |
async iterable > polyfill .asyncTop > n=10000 k=10000 | 30 | 525.80 ops/s | [523.85 ops/s, 527.75 ops/s] | 526.23 ops/s |
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=10000 k=10000 | 30 | 72.54 ops/s | [72.18 ops/s, 72.89 ops/s] | 73.02 ops/s |
async iterable > Array.fromAsync + sort + slice > n=10000 k=10000 | 30 | 213.52 ops/s | [213.27 ops/s, 213.76 ops/s] | 213.64 ops/s |
typedarray > polyfill .topStrict > n=10000 k=10000 | 30 | 242.80 ops/s | [242.68 ops/s, 242.92 ops/s] | 242.76 ops/s |
typedarray > polyfill .top > n=10000 k=10000 | 30 | 1.73k ops/s | [1.72k ops/s, 1.74k ops/s] | 1.73k ops/s |
typedarray > iter-tools __takeSorted + toArray > n=10000 k=10000 | 30 | 146.27 ops/s | [146.12 ops/s, 146.41 ops/s] | 146.35 ops/s |
typedarray > toSorted + slice > n=10000 k=10000 | 30 | 333.05 ops/s | [332.71 ops/s, 333.38 ops/s] | 333.29 ops/s | skewed
array > polyfill .topStrict > n=100000 k=1 | 30 | 297.77 ops/s | [297.39 ops/s, 298.15 ops/s] | 298.06 ops/s | skewed
array > polyfill .top > n=100000 k=1 | 30 | 304.33 ops/s | [303.94 ops/s, 304.72 ops/s] | 304.55 ops/s | skewed
array > iter-tools __takeSorted + toArray > n=100000 k=1 | 30 | 76.24 ops/s | [76.13 ops/s, 76.34 ops/s] | 76.22 ops/s | skewed
array > toSorted + slice > n=100000 k=1 | 30 | 22.03 ops/s | [21.68 ops/s, 22.38 ops/s] | 22.39 ops/s | skewed
iterable > polyfill .topStrict > n=100000 k=1 | 30 | 199.20 ops/s | [198.43 ops/s, 199.97 ops/s] | 199.58 ops/s | skewed
iterable > polyfill .top > n=100000 k=1 | 30 | 199.99 ops/s | [199.54 ops/s, 200.44 ops/s] | 199.91 ops/s |
iterable > iter-tools __takeSorted + toArray > n=100000 k=1 | 30 | 66.68 ops/s | [66.56 ops/s, 66.80 ops/s] | 66.71 ops/s | skewed
iterable > toArray + sort + slice > n=100000 k=1 | 30 | 19.89 ops/s | [19.88 ops/s, 19.90 ops/s] | 19.90 ops/s | skewed
async iterable > polyfill .asyncTopStrict > n=100000 k=1 | 30 | 57.86 ops/s | [56.62 ops/s, 59.10 ops/s] | 59.95 ops/s | noisy
async iterable > polyfill .asyncTop > n=100000 k=1 | 30 | 60.81 ops/s | [60.62 ops/s, 61.00 ops/s] | 60.69 ops/s |
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=100000 k=1 | 30 | 16.39 ops/s | [16.34 ops/s, 16.44 ops/s] | 16.40 ops/s |
async iterable > Array.fromAsync + sort + slice > n=100000 k=1 | 30 | 15.01 ops/s | [14.53 ops/s, 15.49 ops/s] | 15.49 ops/s | noisy, skewed
typedarray > polyfill .topStrict > n=100000 k=1 | 30 | 303.71 ops/s | [303.04 ops/s, 304.37 ops/s] | 304.19 ops/s | skewed
typedarray > polyfill .top > n=100000 k=1 | 30 | 278.96 ops/s | [277.83 ops/s, 280.08 ops/s] | 279.56 ops/s | skewed
typedarray > iter-tools __takeSorted + toArray > n=100000 k=1 | 30 | 73.66 ops/s | [73.59 ops/s, 73.72 ops/s] | 73.60 ops/s |
typedarray > toSorted + slice > n=100000 k=1 | 30 | 33.15 ops/s | [32.26 ops/s, 34.04 ops/s] | 31.72 ops/s | noisy
array > polyfill .topStrict > n=100000 k=10 | 30 | 295.08 ops/s | [292.82 ops/s, 297.34 ops/s] | 296.69 ops/s | skewed
array > polyfill .top > n=100000 k=10 | 30 | 302.69 ops/s | [301.81 ops/s, 303.56 ops/s] | 303.63 ops/s | skewed
array > iter-tools __takeSorted + toArray > n=100000 k=10 | 30 | 47.73 ops/s | [47.69 ops/s, 47.77 ops/s] | 47.72 ops/s | skewed
array > toSorted + slice > n=100000 k=10 | 30 | 21.19 ops/s | [20.72 ops/s, 21.66 ops/s] | 21.32 ops/s | noisy
iterable > polyfill .topStrict > n=100000 k=10 | 30 | 198.42 ops/s | [197.43 ops/s, 199.42 ops/s] | 199.48 ops/s | skewed
iterable > polyfill .top > n=100000 k=10 | 30 | 199.40 ops/s | [198.61 ops/s, 200.20 ops/s] | 199.93 ops/s | skewed
iterable > iter-tools __takeSorted + toArray > n=100000 k=10 | 30 | 45.63 ops/s | [44.62 ops/s, 46.64 ops/s] | 43.75 ops/s | noisy
iterable > toArray + sort + slice > n=100000 k=10 | 30 | 22.30 ops/s | [22.29 ops/s, 22.31 ops/s] | 22.30 ops/s |
async iterable > polyfill .asyncTopStrict > n=100000 k=10 | 30 | 60.75 ops/s | [60.50 ops/s, 61.01 ops/s] | 60.72 ops/s |
async iterable > polyfill .asyncTop > n=100000 k=10 | 30 | 60.42 ops/s | [60.09 ops/s, 60.74 ops/s] | 60.44 ops/s |
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=100000 k=10 | 30 | 14.84 ops/s | [14.80 ops/s, 14.88 ops/s] | 14.85 ops/s |
async iterable > Array.fromAsync + sort + slice > n=100000 k=10 | 30 | 15.02 ops/s | [14.53 ops/s, 15.50 ops/s] | 15.49 ops/s | noisy, skewed
typedarray > polyfill .topStrict > n=100000 k=10 | 30 | 303.56 ops/s | [303.17 ops/s, 303.94 ops/s] | 303.65 ops/s |
typedarray > polyfill .top > n=100000 k=10 | 30 | 278.86 ops/s | [278.54 ops/s, 279.18 ops/s] | 279.07 ops/s | skewed
typedarray > iter-tools __takeSorted + toArray > n=100000 k=10 | 30 | 46.59 ops/s | [46.52 ops/s, 46.66 ops/s] | 46.61 ops/s | skewed
typedarray > toSorted + slice > n=100000 k=10 | 30 | 35.28 ops/s | [34.87 ops/s, 35.69 ops/s] | 35.61 ops/s | skewed
array > polyfill .topStrict > n=100000 k=100 | 30 | 283.99 ops/s | [283.45 ops/s, 284.54 ops/s] | 284.31 ops/s | skewed
array > polyfill .top > n=100000 k=100 | 30 | 296.40 ops/s | [296.01 ops/s, 296.79 ops/s] | 296.69 ops/s | skewed
array > iter-tools __takeSorted + toArray > n=100000 k=100 | 30 | 31.09 ops/s | [31.02 ops/s, 31.15 ops/s] | 31.13 ops/s | skewed
array > toSorted + slice > n=100000 k=100 | 30 | 21.54 ops/s | [21.08 ops/s, 22.00 ops/s] | 22.40 ops/s | noisy
iterable > polyfill .topStrict > n=100000 k=100 | 30 | 194.05 ops/s | [193.04 ops/s, 195.05 ops/s] | 194.84 ops/s | skewed
iterable > polyfill .top > n=100000 k=100 | 30 | 197.49 ops/s | [197.33 ops/s, 197.65 ops/s] | 197.49 ops/s |
iterable > iter-tools __takeSorted + toArray > n=100000 k=100 | 30 | 31.82 ops/s | [31.15 ops/s, 32.50 ops/s] | 33.09 ops/s | noisy
iterable > toArray + sort + slice > n=100000 k=100 | 30 | 22.30 ops/s | [22.28 ops/s, 22.32 ops/s] | 22.31 ops/s |
async iterable > polyfill .asyncTopStrict > n=100000 k=100 | 30 | 60.38 ops/s | [60.12 ops/s, 60.64 ops/s] | 60.40 ops/s |
async iterable > polyfill .asyncTop > n=100000 k=100 | 30 | 60.35 ops/s | [60.20 ops/s, 60.51 ops/s] | 60.42 ops/s |
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=100000 k=100 | 30 | 13.05 ops/s | [13.02 ops/s, 13.08 ops/s] | 13.06 ops/s |
async iterable > Array.fromAsync + sort + slice > n=100000 k=100 | 30 | 15.01 ops/s | [14.52 ops/s, 15.50 ops/s] | 15.48 ops/s | noisy, skewed
typedarray > polyfill .topStrict > n=100000 k=100 | 30 | 292.09 ops/s | [291.67 ops/s, 292.51 ops/s] | 292.00 ops/s |
typedarray > polyfill .top > n=100000 k=100 | 30 | 273.91 ops/s | [273.58 ops/s, 274.23 ops/s] | 273.96 ops/s | skewed
typedarray > iter-tools __takeSorted + toArray > n=100000 k=100 | 30 | 30.76 ops/s | [30.52 ops/s, 30.99 ops/s] | 30.65 ops/s | skewed
typedarray > toSorted + slice > n=100000 k=100 | 30 | 32.65 ops/s | [31.87 ops/s, 33.43 ops/s] | 31.66 ops/s | noisy
array > polyfill .topStrict > n=100000 k=1000 | 30 | 196.01 ops/s | [195.84 ops/s, 196.18 ops/s] | 196.04 ops/s |
array > polyfill .top > n=100000 k=1000 | 30 | 243.81 ops/s | [243.65 ops/s, 243.97 ops/s] | 243.89 ops/s |
array > iter-tools __takeSorted + toArray > n=100000 k=1000 | 30 | 23.20 ops/s | [22.73 ops/s, 23.67 ops/s] | 22.53 ops/s | noisy, skewed
array > toSorted + slice > n=100000 k=1000 | 30 | 22.53 ops/s | [22.44 ops/s, 22.62 ops/s] | 22.70 ops/s | skewed
iterable > polyfill .topStrict > n=100000 k=1000 | 30 | 164.34 ops/s | [163.33 ops/s, 165.34 ops/s] | 165.44 ops/s | skewed
iterable > polyfill .top > n=100000 k=1000 | 30 | 195.76 ops/s | [192.97 ops/s, 198.56 ops/s] | 198.10 ops/s | skewed
iterable > iter-tools __takeSorted + toArray > n=100000 k=1000 | 30 | 24.02 ops/s | [23.97 ops/s, 24.08 ops/s] | 24.00 ops/s |
iterable > toArray + sort + slice > n=100000 k=1000 | 30 | 22.22 ops/s | [22.17 ops/s, 22.27 ops/s] | 22.29 ops/s | skewed
async iterable > polyfill .asyncTopStrict > n=100000 k=1000 | 30 | 53.92 ops/s | [53.73 ops/s, 54.11 ops/s] | 53.86 ops/s |
async iterable > polyfill .asyncTop > n=100000 k=1000 | 30 | 57.75 ops/s | [57.48 ops/s, 58.03 ops/s] | 57.76 ops/s |
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=100000 k=1000 | 30 | 10.56 ops/s | [10.36 ops/s, 10.76 ops/s] | 10.25 ops/s |
async iterable > Array.fromAsync + sort + slice > n=100000 k=1000 | 30 | 14.99 ops/s | [14.52 ops/s, 15.47 ops/s] | 15.42 ops/s | noisy, skewed
typedarray > polyfill .topStrict > n=100000 k=1000 | 30 | 200.45 ops/s | [200.24 ops/s, 200.65 ops/s] | 200.46 ops/s |
typedarray > polyfill .top > n=100000 k=1000 | 30 | 232.54 ops/s | [231.91 ops/s, 233.17 ops/s] | 232.99 ops/s | skewed
typedarray > iter-tools __takeSorted + toArray > n=100000 k=1000 | 30 | 23.68 ops/s | [23.14 ops/s, 24.23 ops/s] | 23.49 ops/s | noisy
typedarray > toSorted + slice > n=100000 k=1000 | 30 | 34.33 ops/s | [33.51 ops/s, 35.14 ops/s] | 35.17 ops/s | noisy, skewed
array > polyfill .topStrict > n=100000 k=10000 | 30 | 53.67 ops/s | [53.58 ops/s, 53.76 ops/s] | 53.79 ops/s |
array > polyfill .top > n=100000 k=10000 | 30 | 110.57 ops/s | [109.91 ops/s, 111.22 ops/s] | 111.26 ops/s | skewed
array > iter-tools __takeSorted + toArray > n=100000 k=10000 | 30 | 17.34 ops/s | [16.95 ops/s, 17.73 ops/s] | 16.89 ops/s | noisy
array > toSorted + slice > n=100000 k=10000 | 30 | 21.62 ops/s | [21.16 ops/s, 22.07 ops/s] | 22.42 ops/s | noisy
iterable > polyfill .topStrict > n=100000 k=10000 | 30 | 49.52 ops/s | [49.44 ops/s, 49.60 ops/s] | 49.64 ops/s |
iterable > polyfill .top > n=100000 k=10000 | 30 | 102.86 ops/s | [101.88 ops/s, 103.84 ops/s] | 102.22 ops/s | skewed
iterable > iter-tools __takeSorted + toArray > n=100000 k=10000 | 30 | 17.91 ops/s | [17.87 ops/s, 17.95 ops/s] | 17.93 ops/s | skewed
iterable > toArray + sort + slice > n=100000 k=10000 | 30 | 22.28 ops/s | [22.27 ops/s, 22.29 ops/s] | 22.28 ops/s |
async iterable > polyfill .asyncTopStrict > n=100000 k=10000 | 30 | 29.69 ops/s | [29.66 ops/s, 29.72 ops/s] | 29.70 ops/s | skewed
async iterable > polyfill .asyncTop > n=100000 k=10000 | 30 | 41.20 ops/s | [41.18 ops/s, 41.22 ops/s] | 41.21 ops/s | skewed
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=100000 k=10000 | 30 | 8.25 ops/s | [8.05 ops/s, 8.46 ops/s] | 8.45 ops/s | noisy, skewed
async iterable > Array.fromAsync + sort + slice > n=100000 k=10000 | 30 | 15.34 ops/s | [15.00 ops/s, 15.67 ops/s] | 15.51 ops/s | noisy, skewed
typedarray > polyfill .topStrict > n=100000 k=10000 | 30 | 54.03 ops/s | [53.94 ops/s, 54.12 ops/s] | 54.11 ops/s | skewed
typedarray > polyfill .top > n=100000 k=10000 | 30 | 117.22 ops/s | [117.11 ops/s, 117.33 ops/s] | 117.17 ops/s |
typedarray > iter-tools __takeSorted + toArray > n=100000 k=10000 | 30 | 17.26 ops/s | [16.87 ops/s, 17.66 ops/s] | 17.39 ops/s | noisy
typedarray > toSorted + slice > n=100000 k=10000 | 30 | 35.06 ops/s | [34.99 ops/s, 35.13 ops/s] | 35.16 ops/s |
array > polyfill .topStrict > n=100000 k=100000 | 30 | 21.58 ops/s | [21.57 ops/s, 21.59 ops/s] | 21.58 ops/s |
array > polyfill .top > n=100000 k=100000 | 30 | 193.95 ops/s | [193.10 ops/s, 194.80 ops/s] | 194.49 ops/s | skewed
array > iter-tools __takeSorted + toArray > n=100000 k=100000 | 30 | 13.88 ops/s | [13.87 ops/s, 13.90 ops/s] | 13.88 ops/s |
array > toSorted + slice > n=100000 k=100000 | 30 | 22.38 ops/s | [22.25 ops/s, 22.50 ops/s] | 22.35 ops/s |
iterable > polyfill .topStrict > n=100000 k=100000 | 30 | 18.19 ops/s | [18.12 ops/s, 18.26 ops/s] | 18.26 ops/s | skewed
iterable > polyfill .top > n=100000 k=100000 | 30 | 135.09 ops/s | [134.30 ops/s, 135.88 ops/s] | 135.97 ops/s | skewed
iterable > iter-tools __takeSorted + toArray > n=100000 k=100000 | 30 | 12.32 ops/s | [12.10 ops/s, 12.53 ops/s] | 12.10 ops/s | skewed
iterable > toArray + sort + slice > n=100000 k=100000 | 30 | 22.34 ops/s | [22.33 ops/s, 22.35 ops/s] | 22.35 ops/s |
async iterable > polyfill .asyncTopStrict > n=100000 k=100000 | 30 | 14.36 ops/s | [14.09 ops/s, 14.63 ops/s] | 13.94 ops/s | skewed
async iterable > polyfill .asyncTop > n=100000 k=100000 | 30 | 46.57 ops/s | [46.32 ops/s, 46.81 ops/s] | 46.73 ops/s |
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=100000 k=100000 | 30 | 5.23 ops/s | [5.18 ops/s, 5.28 ops/s] | 5.26 ops/s | skewed
async iterable > Array.fromAsync + sort + slice > n=100000 k=100000 | 30 | 15.54 ops/s | [15.52 ops/s, 15.57 ops/s] | 15.56 ops/s |
typedarray > polyfill .topStrict > n=100000 k=100000 | 30 | 18.83 ops/s | [18.76 ops/s, 18.91 ops/s] | 18.90 ops/s | skewed
typedarray > polyfill .top > n=100000 k=100000 | 30 | 171.09 ops/s | [170.90 ops/s, 171.28 ops/s] | 171.10 ops/s |
typedarray > iter-tools __takeSorted + toArray > n=100000 k=100000 | 30 | 12.98 ops/s | [12.70 ops/s, 13.27 ops/s] | 12.86 ops/s | noisy
typedarray > toSorted + slice > n=100000 k=100000 | 30 | 30.92 ops/s | [30.91 ops/s, 30.92 ops/s] | 30.92 ops/s |
array > polyfill .topStrict > n=1000000 k=1 | 30 | 36.95 ops/s | [36.91 ops/s, 36.99 ops/s] | 36.99 ops/s | skewed
array > polyfill .top > n=1000000 k=1 | 30 | 35.43 ops/s | [35.39 ops/s, 35.47 ops/s] | 35.45 ops/s | skewed
array > iter-tools __takeSorted + toArray > n=1000000 k=1 | 30 | 8.41 ops/s | [8.39 ops/s, 8.42 ops/s] | 8.42 ops/s |
array > toSorted + slice > n=1000000 k=1 | 30 | 1.55 ops/s | [1.53 ops/s, 1.58 ops/s] | 1.55 ops/s |
iterable > polyfill .topStrict > n=1000000 k=1 | 30 | 19.64 ops/s | [19.58 ops/s, 19.69 ops/s] | 19.57 ops/s |
iterable > polyfill .top > n=1000000 k=1 | 30 | 19.93 ops/s | [19.66 ops/s, 20.21 ops/s] | 19.82 ops/s | skewed
iterable > iter-tools __takeSorted + toArray > n=1000000 k=1 | 30 | 7.16 ops/s | [7.00 ops/s, 7.32 ops/s] | 7.51 ops/s | noisy
iterable > toArray + sort + slice > n=1000000 k=1 | 30 | 1.48 ops/s | [1.47 ops/s, 1.49 ops/s] | 1.50 ops/s |
async iterable > polyfill .asyncTopStrict > n=1000000 k=1 | 30 | 5.15 ops/s | [5.06 ops/s, 5.24 ops/s] | 5.27 ops/s | skewed
async iterable > polyfill .asyncTop > n=1000000 k=1 | 30 | 5.25 ops/s | [5.22 ops/s, 5.28 ops/s] | 5.24 ops/s |
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=1000000 k=1 | 30 | 1.51 ops/s | [1.50 ops/s, 1.53 ops/s] | 1.53 ops/s | skewed
async iterable > Array.fromAsync + sort + slice > n=1000000 k=1 | 30 | 0.804 ops/s | [0.772 ops/s, 0.836 ops/s] | 0.770 ops/s | noisy, skewed
typedarray > polyfill .topStrict > n=1000000 k=1 | 30 | 30.95 ops/s | [30.32 ops/s, 31.58 ops/s] | 29.90 ops/s | noisy
typedarray > polyfill .top > n=1000000 k=1 | 30 | 29.66 ops/s | [29.11 ops/s, 30.21 ops/s] | 30.43 ops/s | skewed
typedarray > iter-tools __takeSorted + toArray > n=1000000 k=1 | 30 | 8.12 ops/s | [8.03 ops/s, 8.21 ops/s] | 8.18 ops/s | skewed
typedarray > toSorted + slice > n=1000000 k=1 | 30 | 2.63 ops/s | [2.59 ops/s, 2.67 ops/s] | 2.68 ops/s | skewed
array > polyfill .topStrict > n=1000000 k=10 | 30 | 32.94 ops/s | [32.89 ops/s, 32.99 ops/s] | 32.99 ops/s | skewed
array > polyfill .top > n=1000000 k=10 | 30 | 32.75 ops/s | [32.08 ops/s, 33.41 ops/s] | 31.63 ops/s | noisy
array > iter-tools __takeSorted + toArray > n=1000000 k=10 | 30 | 5.36 ops/s | [5.35 ops/s, 5.37 ops/s] | 5.36 ops/s |
array > toSorted + slice > n=1000000 k=10 | 30 | 1.55 ops/s | [1.52 ops/s, 1.57 ops/s] | 1.55 ops/s |
iterable > polyfill .topStrict > n=1000000 k=10 | 30 | 19.62 ops/s | [19.52 ops/s, 19.73 ops/s] | 19.71 ops/s | skewed
iterable > polyfill .top > n=1000000 k=10 | 30 | 19.67 ops/s | [19.61 ops/s, 19.74 ops/s] | 19.76 ops/s |
iterable > iter-tools __takeSorted + toArray > n=1000000 k=10 | 30 | 4.93 ops/s | [4.92 ops/s, 4.93 ops/s] | 4.92 ops/s |
iterable > toArray + sort + slice > n=1000000 k=10 | 30 | 1.48 ops/s | [1.46 ops/s, 1.49 ops/s] | 1.49 ops/s | skewed
async iterable > polyfill .asyncTopStrict > n=1000000 k=10 | 30 | 5.25 ops/s | [5.20 ops/s, 5.31 ops/s] | 5.29 ops/s | skewed
async iterable > polyfill .asyncTop > n=1000000 k=10 | 30 | 5.22 ops/s | [5.20 ops/s, 5.25 ops/s] | 5.25 ops/s |
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=1000000 k=10 | 30 | 1.32 ops/s | [1.29 ops/s, 1.34 ops/s] | 1.36 ops/s | noisy
async iterable > Array.fromAsync + sort + slice > n=1000000 k=10 | 30 | 0.817 ops/s | [0.780 ops/s, 0.855 ops/s] | 0.767 ops/s | noisy
typedarray > polyfill .topStrict > n=1000000 k=10 | 30 | 29.77 ops/s | [29.73 ops/s, 29.81 ops/s] | 29.80 ops/s |
typedarray > polyfill .top > n=1000000 k=10 | 30 | 30.04 ops/s | [29.55 ops/s, 30.52 ops/s] | 30.67 ops/s | skewed
typedarray > iter-tools __takeSorted + toArray > n=1000000 k=10 | 30 | 5.20 ops/s | [5.20 ops/s, 5.21 ops/s] | 5.21 ops/s |
typedarray > toSorted + slice > n=1000000 k=10 | 30 | 2.66 ops/s | [2.63 ops/s, 2.69 ops/s] | 2.68 ops/s | skewed
array > polyfill .topStrict > n=1000000 k=100 | 30 | 32.64 ops/s | [32.55 ops/s, 32.74 ops/s] | 32.70 ops/s | skewed
array > polyfill .top > n=1000000 k=100 | 30 | 31.48 ops/s | [31.46 ops/s, 31.50 ops/s] | 31.50 ops/s |
array > iter-tools __takeSorted + toArray > n=1000000 k=100 | 30 | 3.50 ops/s | [3.50 ops/s, 3.50 ops/s] | 3.50 ops/s |
array > toSorted + slice > n=1000000 k=100 | 30 | 1.56 ops/s | [1.53 ops/s, 1.59 ops/s] | 1.55 ops/s | noisy
iterable > polyfill .topStrict > n=1000000 k=100 | 30 | 19.54 ops/s | [19.49 ops/s, 19.59 ops/s] | 19.60 ops/s |
iterable > polyfill .top > n=1000000 k=100 | 30 | 22.03 ops/s | [21.97 ops/s, 22.09 ops/s] | 22.10 ops/s |
iterable > iter-tools __takeSorted + toArray > n=1000000 k=100 | 30 | 3.28 ops/s | [3.28 ops/s, 3.28 ops/s] | 3.28 ops/s | skewed
iterable > toArray + sort + slice > n=1000000 k=100 | 30 | 1.49 ops/s | [1.49 ops/s, 1.50 ops/s] | 1.49 ops/s | skewed
async iterable > polyfill .asyncTopStrict > n=1000000 k=100 | 30 | 5.00 ops/s | [4.90 ops/s, 5.11 ops/s] | 5.12 ops/s | noisy
async iterable > polyfill .asyncTop > n=1000000 k=100 | 30 | 5.19 ops/s | [5.16 ops/s, 5.22 ops/s] | 5.17 ops/s |
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=1000000 k=100 | 30 | 1.19 ops/s | [1.17 ops/s, 1.21 ops/s] | 1.23 ops/s | noisy
async iterable > Array.fromAsync + sort + slice > n=1000000 k=100 | 30 | 0.801 ops/s | [0.768 ops/s, 0.833 ops/s] | 0.769 ops/s | noisy, skewed
typedarray > polyfill .topStrict > n=1000000 k=100 | 30 | 29.63 ops/s | [29.60 ops/s, 29.66 ops/s] | 29.63 ops/s | skewed
typedarray > polyfill .top > n=1000000 k=100 | 30 | 29.59 ops/s | [29.02 ops/s, 30.16 ops/s] | 30.57 ops/s | noisy
typedarray > iter-tools __takeSorted + toArray > n=1000000 k=100 | 30 | 3.40 ops/s | [3.40 ops/s, 3.41 ops/s] | 3.41 ops/s |
typedarray > toSorted + slice > n=1000000 k=100 | 30 | 2.64 ops/s | [2.60 ops/s, 2.68 ops/s] | 2.68 ops/s | skewed
array > polyfill .topStrict > n=1000000 k=1000 | 30 | 30.08 ops/s | [30.04 ops/s, 30.12 ops/s] | 30.11 ops/s |
array > polyfill .top > n=1000000 k=1000 | 30 | 30.52 ops/s | [30.46 ops/s, 30.58 ops/s] | 30.59 ops/s | skewed
array > iter-tools __takeSorted + toArray > n=1000000 k=1000 | 30 | 2.54 ops/s | [2.54 ops/s, 2.55 ops/s] | 2.54 ops/s |
array > toSorted + slice > n=1000000 k=1000 | 30 | 1.56 ops/s | [1.53 ops/s, 1.59 ops/s] | 1.55 ops/s |
iterable > polyfill .topStrict > n=1000000 k=1000 | 30 | 18.61 ops/s | [18.55 ops/s, 18.67 ops/s] | 18.62 ops/s |
iterable > polyfill .top > n=1000000 k=1000 | 30 | 19.33 ops/s | [19.27 ops/s, 19.38 ops/s] | 19.43 ops/s |
iterable > iter-tools __takeSorted + toArray > n=1000000 k=1000 | 30 | 2.41 ops/s | [2.38 ops/s, 2.45 ops/s] | 2.45 ops/s | skewed
iterable > toArray + sort + slice > n=1000000 k=1000 | 30 | 1.45 ops/s | [1.44 ops/s, 1.47 ops/s] | 1.43 ops/s |
async iterable > polyfill .asyncTopStrict > n=1000000 k=1000 | 30 | 4.60 ops/s | [4.52 ops/s, 4.68 ops/s] | 4.54 ops/s | skewed
async iterable > polyfill .asyncTop > n=1000000 k=1000 | 30 | 5.13 ops/s | [5.08 ops/s, 5.19 ops/s] | 5.17 ops/s | skewed
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=1000000 k=1000 | 30 | 1.12 ops/s | [1.11 ops/s, 1.12 ops/s] | 1.12 ops/s |
async iterable > Array.fromAsync + sort + slice > n=1000000 k=1000 | 30 | 0.806 ops/s | [0.772 ops/s, 0.840 ops/s] | 0.763 ops/s | noisy
typedarray > polyfill .topStrict > n=1000000 k=1000 | 30 | 27.29 ops/s | [27.22 ops/s, 27.35 ops/s] | 27.23 ops/s |
typedarray > polyfill .top > n=1000000 k=1000 | 30 | 26.54 ops/s | [26.49 ops/s, 26.59 ops/s] | 26.63 ops/s | skewed
typedarray > iter-tools __takeSorted + toArray > n=1000000 k=1000 | 30 | 2.43 ops/s | [2.38 ops/s, 2.48 ops/s] | 2.52 ops/s | noisy
typedarray > toSorted + slice > n=1000000 k=1000 | 30 | 2.61 ops/s | [2.56 ops/s, 2.66 ops/s] | 2.68 ops/s | skewed
array > polyfill .topStrict > n=1000000 k=10000 | 30 | 16.12 ops/s | [16.02 ops/s, 16.22 ops/s] | 16.14 ops/s |
array > polyfill .top > n=1000000 k=10000 | 30 | 25.09 ops/s | [24.63 ops/s, 25.56 ops/s] | 24.98 ops/s |
array > iter-tools __takeSorted + toArray > n=1000000 k=10000 | 30 | 1.83 ops/s | [1.83 ops/s, 1.83 ops/s] | 1.83 ops/s |
array > toSorted + slice > n=1000000 k=10000 | 30 | 1.53 ops/s | [1.51 ops/s, 1.56 ops/s] | 1.52 ops/s |
iterable > polyfill .topStrict > n=1000000 k=10000 | 30 | 12.06 ops/s | [12.01 ops/s, 12.12 ops/s] | 12.07 ops/s |
iterable > polyfill .top > n=1000000 k=10000 | 30 | 16.78 ops/s | [16.78 ops/s, 16.79 ops/s] | 16.78 ops/s |
iterable > iter-tools __takeSorted + toArray > n=1000000 k=10000 | 30 | 1.78 ops/s | [1.78 ops/s, 1.78 ops/s] | 1.78 ops/s | skewed
iterable > toArray + sort + slice > n=1000000 k=10000 | 30 | 1.49 ops/s | [1.48 ops/s, 1.49 ops/s] | 1.49 ops/s | skewed
async iterable > polyfill .asyncTopStrict > n=1000000 k=10000 | 30 | 3.76 ops/s | [3.73 ops/s, 3.79 ops/s] | 3.77 ops/s | skewed
async iterable > polyfill .asyncTop > n=1000000 k=10000 | 30 | 4.33 ops/s | [4.26 ops/s, 4.39 ops/s] | 4.29 ops/s | skewed
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=1000000 k=10000 | 30 | 0.844 ops/s | [0.843 ops/s, 0.845 ops/s] | 0.845 ops/s | skewed
async iterable > Array.fromAsync + sort + slice > n=1000000 k=10000 | 30 | 0.812 ops/s | [0.778 ops/s, 0.846 ops/s] | 0.790 ops/s | noisy
typedarray > polyfill .topStrict > n=1000000 k=10000 | 30 | 14.81 ops/s | [14.74 ops/s, 14.87 ops/s] | 14.79 ops/s |
typedarray > polyfill .top > n=1000000 k=10000 | 30 | 23.06 ops/s | [23.05 ops/s, 23.07 ops/s] | 23.06 ops/s | skewed
typedarray > iter-tools __takeSorted + toArray > n=1000000 k=10000 | 30 | 1.75 ops/s | [1.72 ops/s, 1.78 ops/s] | 1.80 ops/s | skewed
typedarray > toSorted + slice > n=1000000 k=10000 | 30 | 2.64 ops/s | [2.60 ops/s, 2.68 ops/s] | 2.68 ops/s | skewed
array > polyfill .topStrict > n=1000000 k=100000 | 30 | 2.86 ops/s | [2.85 ops/s, 2.87 ops/s] | 2.85 ops/s |
array > polyfill .top > n=1000000 k=100000 | 30 | 9.39 ops/s | [9.29 ops/s, 9.49 ops/s] | 9.44 ops/s | skewed
array > iter-tools __takeSorted + toArray > n=1000000 k=100000 | 30 | 1.40 ops/s | [1.37 ops/s, 1.43 ops/s] | 1.35 ops/s | noisy
array > toSorted + slice > n=1000000 k=100000 | 30 | 1.53 ops/s | [1.51 ops/s, 1.55 ops/s] | 1.52 ops/s |
iterable > polyfill .topStrict > n=1000000 k=100000 | 30 | 2.64 ops/s | [2.63 ops/s, 2.65 ops/s] | 2.64 ops/s | skewed
iterable > polyfill .top > n=1000000 k=100000 | 30 | 7.86 ops/s | [7.73 ops/s, 7.99 ops/s] | 7.62 ops/s |
iterable > iter-tools __takeSorted + toArray > n=1000000 k=100000 | 30 | 1.31 ops/s | [1.30 ops/s, 1.32 ops/s] | 1.31 ops/s | skewed
iterable > toArray + sort + slice > n=1000000 k=100000 | 30 | 1.46 ops/s | [1.46 ops/s, 1.47 ops/s] | 1.47 ops/s | skewed
async iterable > polyfill .asyncTopStrict > n=1000000 k=100000 | 30 | 1.65 ops/s | [1.65 ops/s, 1.66 ops/s] | 1.66 ops/s | skewed
async iterable > polyfill .asyncTop > n=1000000 k=100000 | 30 | 3.33 ops/s | [3.31 ops/s, 3.36 ops/s] | 3.33 ops/s | skewed
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=1000000 k=100000 | 30 | 0.723 ops/s | [0.718 ops/s, 0.729 ops/s] | 0.721 ops/s | skewed
async iterable > Array.fromAsync + sort + slice > n=1000000 k=100000 | 30 | 0.771 ops/s | [0.753 ops/s, 0.789 ops/s] | 0.739 ops/s | noisy
typedarray > polyfill .topStrict > n=1000000 k=100000 | 30 | 2.82 ops/s | [2.81 ops/s, 2.82 ops/s] | 2.81 ops/s |
typedarray > polyfill .top > n=1000000 k=100000 | 30 | 8.77 ops/s | [8.76 ops/s, 8.77 ops/s] | 8.76 ops/s |
typedarray > iter-tools __takeSorted + toArray > n=1000000 k=100000 | 30 | 1.33 ops/s | [1.31 ops/s, 1.35 ops/s] | 1.31 ops/s |
typedarray > toSorted + slice > n=1000000 k=100000 | 30 | 2.22 ops/s | [2.14 ops/s, 2.29 ops/s] | 2.36 ops/s | noisy
array > polyfill .topStrict > n=1000000 k=1000000 | 30 | 1.37 ops/s | [1.35 ops/s, 1.39 ops/s] | 1.38 ops/s | skewed
array > polyfill .top > n=1000000 k=1000000 | 30 | 17.59 ops/s | [17.24 ops/s, 17.95 ops/s] | 17.80 ops/s | noisy, skewed
array > iter-tools __takeSorted + toArray > n=1000000 k=1000000 | 30 | 1.00 ops/s | [0.997 ops/s, 1.01 ops/s] | 1.01 ops/s | skewed
array > toSorted + slice > n=1000000 k=1000000 | 30 | 1.50 ops/s | [1.49 ops/s, 1.51 ops/s] | 1.50 ops/s |
iterable > polyfill .topStrict > n=1000000 k=1000000 | 30 | 1.31 ops/s | [1.30 ops/s, 1.31 ops/s] | 1.31 ops/s |
iterable > polyfill .top > n=1000000 k=1000000 | 30 | 11.44 ops/s | [11.06 ops/s, 11.81 ops/s] | 11.76 ops/s | noisy, skewed
iterable > iter-tools __takeSorted + toArray > n=1000000 k=1000000 | 30 | 0.969 ops/s | [0.964 ops/s, 0.974 ops/s] | 0.971 ops/s | skewed
iterable > toArray + sort + slice > n=1000000 k=1000000 | 30 | 1.42 ops/s | [1.42 ops/s, 1.42 ops/s] | 1.42 ops/s |
async iterable > polyfill .asyncTopStrict > n=1000000 k=1000000 | 30 | 0.997 ops/s | [0.982 ops/s, 1.01 ops/s] | 1.00 ops/s | skewed
async iterable > polyfill .asyncTop > n=1000000 k=1000000 | 30 | 3.92 ops/s | [3.82 ops/s, 4.02 ops/s] | 3.88 ops/s | noisy
async iterable > iter-tools __asyncTakeSorted + fromAsync > n=1000000 k=1000000 | 30 | 0.460 ops/s | [0.458 ops/s, 0.461 ops/s] | 0.460 ops/s |
async iterable > Array.fromAsync + sort + slice > n=1000000 k=1000000 | 30 | 0.831 ops/s | [0.794 ops/s, 0.868 ops/s] | 0.792 ops/s | noisy, skewed
typedarray > polyfill .topStrict > n=1000000 k=1000000 | 30 | 1.34 ops/s | [1.34 ops/s, 1.35 ops/s] | 1.35 ops/s |
typedarray > polyfill .top > n=1000000 k=1000000 | 30 | 15.25 ops/s | [14.68 ops/s, 15.82 ops/s] | 15.65 ops/s | noisy, skewed
typedarray > iter-tools __takeSorted + toArray > n=1000000 k=1000000 | 30 | 0.980 ops/s | [0.977 ops/s, 0.982 ops/s] | 0.982 ops/s |
typedarray > toSorted + slice > n=1000000 k=1000000 | 30 | 1.99 ops/s | [1.96 ops/s, 2.02 ops/s] | 1.99 ops/s | skewed

432 completed, 0 failed, 0 skipped
```

</details>

- 🟢 means polyfill is faster than native sort
- 🔴 means polyfill is slower than native sort
- 🟡 means polyfill is slower than native sort but `n === k` so partial sort wasn't required
- circles are used for strict implementations, squares for loose.

| Benchmark | Input | n | k | Mean rate | 95% CI | Median rate | Faster by X |
|---|---|---:|---:|---:|---|---:|---:|
| polyfill .topStrict | array | 10 | 1 | 225.32k ops/s | [212.45k ops/s, 238.20k ops/s] | 234.77k ops/s | 🟢 1.03x faster |
| polyfill .top | array | 10 | 1 | 217.81k ops/s | [213.08k ops/s, 222.55k ops/s] | 217.02k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 10 | 1 | 31.00k ops/s | [29.48k ops/s, 32.51k ops/s] | 32.27k ops/s | 7.03x slower |
| toSorted + slice | array | 10 | 1 | 188.01k ops/s | [186.55k ops/s, 189.47k ops/s] | 188.13k ops/s | **1.16x slower** |
| polyfill .topStrict | iterable | 10 | 1 | 162.22k ops/s | [146.08k ops/s, 178.37k ops/s] | 171.56k ops/s | 🔴 1.32x slower |
| polyfill .top | iterable | 10 | 1 | 214.64k ops/s | [204.61k ops/s, 224.68k ops/s] | 220.09k ops/s | 🟥 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 10 | 1 | 42.54k ops/s | [39.44k ops/s, 45.64k ops/s] | 47.38k ops/s | 5.05x slower |
| toArray + sort + slice | iterable | 10 | 1 | 215.47k ops/s | [212.49k ops/s, 218.45k ops/s] | 214.64k ops/s | **1.00x** |
| polyfill .asyncTopStrict | async iterable | 10 | 1 | 78.45k ops/s | [77.37k ops/s, 79.53k ops/s] | 78.02k ops/s | 🟢 1.90x faster |
| polyfill .asyncTop | async iterable | 10 | 1 | 41.19k ops/s | [39.86k ops/s, 42.51k ops/s] | 41.61k ops/s | 🟥 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 10 | 1 | 15.16k ops/s | [13.79k ops/s, 16.54k ops/s] | 13.93k ops/s | 2.72x slower |
| Array.fromAsync + sort + slice | async iterable | 10 | 1 | 63.29k ops/s | [61.06k ops/s, 65.52k ops/s] | 64.23k ops/s | **1.54x faster** |
| polyfill .topStrict | typedarray | 10 | 1 | 169.73k ops/s | [161.07k ops/s, 178.39k ops/s] | 176.41k ops/s | 🟢 1.06x faster |
| polyfill .top | typedarray | 10 | 1 | 160.20k ops/s | [154.95k ops/s, 165.45k ops/s] | 161.88k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 10 | 1 | 40.27k ops/s | [37.65k ops/s, 42.90k ops/s] | 43.43k ops/s | 3.98x slower |
| toSorted + slice | typedarray | 10 | 1 | 104.36k ops/s | [101.74k ops/s, 106.98k ops/s] | 103.77k ops/s | **1.54x slower** |
| polyfill .topStrict | array | 10 | 10 | 115.47k ops/s | [110.39k ops/s, 120.56k ops/s] | 116.76k ops/s | 🟡 1.20x slower |
| polyfill .top | array | 10 | 10 | 138.76k ops/s | [130.11k ops/s, 147.42k ops/s] | 142.19k ops/s | 🟨 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 10 | 10 | 29.26k ops/s | [27.02k ops/s, 31.50k ops/s] | 29.32k ops/s | 4.74x slower |
| toSorted + slice | array | 10 | 10 | 184.24k ops/s | [176.18k ops/s, 192.31k ops/s] | 188.04k ops/s | **1.33x faster** |
| polyfill .topStrict | iterable | 10 | 10 | 147.14k ops/s | [126.76k ops/s, 167.51k ops/s] | 143.64k ops/s | 🟡 1.41x slower |
| polyfill .top | iterable | 10 | 10 | 207.50k ops/s | [174.75k ops/s, 240.25k ops/s] | 162.76k ops/s | 🟨 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 10 | 10 | 33.75k ops/s | [30.70k ops/s, 36.80k ops/s] | 33.57k ops/s | 6.15x slower |
| toArray + sort + slice | iterable | 10 | 10 | 218.77k ops/s | [210.00k ops/s, 227.55k ops/s] | 215.43k ops/s | **1.05x faster** |
| polyfill .asyncTopStrict | async iterable | 10 | 10 | 67.42k ops/s | [66.98k ops/s, 67.85k ops/s] | 67.38k ops/s | 🟡 1.55x faster |
| polyfill .asyncTop | async iterable | 10 | 10 | 43.45k ops/s | [40.16k ops/s, 46.74k ops/s] | 46.01k ops/s | 🟨 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 10 | 10 | 16.06k ops/s | [14.86k ops/s, 17.27k ops/s] | 15.46k ops/s | 2.71x slower |
| Array.fromAsync + sort + slice | async iterable | 10 | 10 | 69.05k ops/s | [68.02k ops/s, 70.07k ops/s] | 69.60k ops/s | **1.59x faster** |
| polyfill .topStrict | typedarray | 10 | 10 | 137.84k ops/s | [133.44k ops/s, 142.25k ops/s] | 136.27k ops/s | 🟢 1.28x slower |
| polyfill .top | typedarray | 10 | 10 | 176.18k ops/s | [171.17k ops/s, 181.20k ops/s] | 175.76k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 10 | 10 | 28.07k ops/s | [26.19k ops/s, 29.94k ops/s] | 29.31k ops/s | 6.28x slower |
| toSorted + slice | typedarray | 10 | 10 | 83.02k ops/s | [81.24k ops/s, 84.79k ops/s] | 83.18k ops/s | **2.12x slower** |
| polyfill .topStrict | array | 100 | 1 | 158.72k ops/s | [147.83k ops/s, 169.61k ops/s] | 163.99k ops/s | 🟢 1.01x faster |
| polyfill .top | array | 100 | 1 | 157.79k ops/s | [147.49k ops/s, 168.10k ops/s] | 164.07k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 100 | 1 | 12.61k ops/s | [11.92k ops/s, 13.30k ops/s] | 13.18k ops/s | 12.51x slower |
| toSorted + slice | array | 100 | 1 | 33.37k ops/s | [31.99k ops/s, 34.74k ops/s] | 34.56k ops/s | **4.73x slower** |
| polyfill .topStrict | iterable | 100 | 1 | 69.42k ops/s | [66.68k ops/s, 72.16k ops/s] | 71.29k ops/s | 🟢 1.74x slower |
| polyfill .top | iterable | 100 | 1 | 121.02k ops/s | [116.22k ops/s, 125.83k ops/s] | 123.54k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 100 | 1 | 14.12k ops/s | [13.68k ops/s, 14.55k ops/s] | 14.59k ops/s | 8.57x slower |
| toArray + sort + slice | iterable | 100 | 1 | 35.18k ops/s | [33.98k ops/s, 36.37k ops/s] | 36.08k ops/s | **3.44x slower** |
| polyfill .asyncTopStrict | async iterable | 100 | 1 | 11.45k ops/s | [10.82k ops/s, 12.07k ops/s] | 11.52k ops/s | 🟢 2.48x slower |
| polyfill .asyncTop | async iterable | 100 | 1 | 28.43k ops/s | [26.05k ops/s, 30.81k ops/s] | 24.51k ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 100 | 1 | 5.24k ops/s | [4.25k ops/s, 6.23k ops/s] | 5.60k ops/s | 5.43x slower |
| Array.fromAsync + sort + slice | async iterable | 100 | 1 | 9.64k ops/s | [9.12k ops/s, 10.16k ops/s] | 9.82k ops/s | **2.95x slower** |
| polyfill .topStrict | typedarray | 100 | 1 | 135.74k ops/s | [134.02k ops/s, 137.46k ops/s] | 134.05k ops/s | 🟢 1.09x faster |
| polyfill .top | typedarray | 100 | 1 | 124.15k ops/s | [112.77k ops/s, 135.53k ops/s] | 135.24k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 100 | 1 | 22.07k ops/s | [20.38k ops/s, 23.77k ops/s] | 20.76k ops/s | 5.63x slower |
| toSorted + slice | typedarray | 100 | 1 | 28.99k ops/s | [28.52k ops/s, 29.45k ops/s] | 29.33k ops/s | **4.28x slower** |
| polyfill .topStrict | array | 100 | 10 | 60.79k ops/s | [53.37k ops/s, 68.21k ops/s] | 74.18k ops/s | 🟢 2.04x faster |
| polyfill .top | array | 100 | 10 | 29.81k ops/s | [27.10k ops/s, 32.51k ops/s] | 33.32k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 100 | 10 | 16.98k ops/s | [15.64k ops/s, 18.32k ops/s] | 17.63k ops/s | 1.76x slower |
| toSorted + slice | array | 100 | 10 | 24.80k ops/s | [24.32k ops/s, 25.28k ops/s] | 25.34k ops/s | **1.20x slower** |
| polyfill .topStrict | iterable | 100 | 10 | 62.66k ops/s | [60.22k ops/s, 65.09k ops/s] | 64.67k ops/s | 🟢 2.47x faster |
| polyfill .top | iterable | 100 | 10 | 25.35k ops/s | [24.60k ops/s, 26.09k ops/s] | 26.53k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 100 | 10 | 16.66k ops/s | [15.30k ops/s, 18.01k ops/s] | 15.97k ops/s | 1.52x slower |
| toArray + sort + slice | iterable | 100 | 10 | 20.87k ops/s | [19.16k ops/s, 22.57k ops/s] | 22.42k ops/s | **1.21x slower** |
| polyfill .asyncTopStrict | async iterable | 100 | 10 | 23.25k ops/s | [21.41k ops/s, 25.10k ops/s] | 23.57k ops/s | 🟢 2.28x faster |
| polyfill .asyncTop | async iterable | 100 | 10 | 10.21k ops/s | [9.43k ops/s, 10.98k ops/s] | 10.60k ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 100 | 10 | 7.33k ops/s | [7.02k ops/s, 7.63k ops/s] | 7.48k ops/s | 1.39x slower |
| Array.fromAsync + sort + slice | async iterable | 100 | 10 | 10.03k ops/s | [9.85k ops/s, 10.22k ops/s] | 9.94k ops/s | **1.02x slower** |
| polyfill .topStrict | typedarray | 100 | 10 | 39.89k ops/s | [34.01k ops/s, 45.78k ops/s] | 32.05k ops/s | 🟢 1.34x faster |
| polyfill .top | typedarray | 100 | 10 | 29.68k ops/s | [27.76k ops/s, 31.60k ops/s] | 32.33k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 100 | 10 | 19.34k ops/s | [18.12k ops/s, 20.56k ops/s] | 18.71k ops/s | 1.53x slower |
| toSorted + slice | typedarray | 100 | 10 | 27.92k ops/s | [25.87k ops/s, 29.96k ops/s] | 28.15k ops/s | **1.06x slower** |
| polyfill .topStrict | array | 100 | 100 | 12.54k ops/s | [11.85k ops/s, 13.23k ops/s] | 13.23k ops/s | 🟡 3.88x slower |
| polyfill .top | array | 100 | 100 | 48.60k ops/s | [38.95k ops/s, 58.26k ops/s] | 26.24k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 100 | 100 | 6.38k ops/s | [4.66k ops/s, 8.10k ops/s] | 4.74k ops/s | 7.62x slower |
| toSorted + slice | array | 100 | 100 | 25.08k ops/s | [24.57k ops/s, 25.59k ops/s] | 25.62k ops/s | **1.94x slower** |
| polyfill .topStrict | iterable | 100 | 100 | 24.50k ops/s | [21.95k ops/s, 27.05k ops/s] | 29.10k ops/s | 🟢 1.20x faster |
| polyfill .top | iterable | 100 | 100 | 20.42k ops/s | [19.20k ops/s, 21.65k ops/s] | 20.73k ops/s | 🟨 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 100 | 100 | 12.46k ops/s | [11.48k ops/s, 13.45k ops/s] | 14.01k ops/s | 1.64x slower |
| toArray + sort + slice | iterable | 100 | 100 | 21.53k ops/s | [21.06k ops/s, 22.00k ops/s] | 22.16k ops/s | **1.05x faster** |
| polyfill .asyncTopStrict | async iterable | 100 | 100 | 16.86k ops/s | [15.74k ops/s, 17.98k ops/s] | 18.50k ops/s | 🟢 1.70x faster |
| polyfill .asyncTop | async iterable | 100 | 100 | 9.93k ops/s | [9.74k ops/s, 10.13k ops/s] | 9.77k ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 100 | 100 | 5.42k ops/s | [5.34k ops/s, 5.51k ops/s] | 5.46k ops/s | 1.83x slower |
| Array.fromAsync + sort + slice | async iterable | 100 | 100 | 9.73k ops/s | [8.74k ops/s, 10.72k ops/s] | 10.61k ops/s | **1.02x slower** |
| polyfill .topStrict | typedarray | 100 | 100 | 23.43k ops/s | [20.75k ops/s, 26.10k ops/s] | 17.71k ops/s | 🟡 1.32x faster |
| polyfill .top | typedarray | 100 | 100 | 17.77k ops/s | [14.53k ops/s, 21.01k ops/s] | 21.21k ops/s | 🟨 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 100 | 100 | 13.84k ops/s | [12.70k ops/s, 14.97k ops/s] | 15.02k ops/s | 1.28x slower |
| toSorted + slice | typedarray | 100 | 100 | 23.78k ops/s | [23.23k ops/s, 24.34k ops/s] | 24.43k ops/s | **1.34x faster** |
| polyfill .topStrict | array | 1000 | 1 | 22.29k ops/s | [21.79k ops/s, 22.79k ops/s] | 22.91k ops/s | 🟢 1.31x slower |
| polyfill .top | array | 1000 | 1 | 29.31k ops/s | [27.47k ops/s, 31.16k ops/s] | 28.03k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 1000 | 1 | 5.59k ops/s | [5.39k ops/s, 5.79k ops/s] | 5.44k ops/s | 5.24x slower |
| toSorted + slice | array | 1000 | 1 | 2.69k ops/s | [2.54k ops/s, 2.85k ops/s] | 2.93k ops/s | **10.90x slower** |
| polyfill .topStrict | iterable | 1000 | 1 | 12.37k ops/s | [12.15k ops/s, 12.59k ops/s] | 12.25k ops/s | 🟢 1.52x slower |
| polyfill .top | iterable | 1000 | 1 | 18.79k ops/s | [18.49k ops/s, 19.09k ops/s] | 19.01k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 1000 | 1 | 4.15k ops/s | [3.57k ops/s, 4.74k ops/s] | 3.86k ops/s | 4.53x slower |
| toArray + sort + slice | iterable | 1000 | 1 | 2.64k ops/s | [2.42k ops/s, 2.85k ops/s] | 2.97k ops/s | **7.12x slower** |
| polyfill .asyncTopStrict | async iterable | 1000 | 1 | 3.67k ops/s | [3.19k ops/s, 4.16k ops/s] | 4.50k ops/s | 🟢 1.04x faster |
| polyfill .asyncTop | async iterable | 1000 | 1 | 3.52k ops/s | [3.00k ops/s, 4.04k ops/s] | 4.49k ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 1000 | 1 | 1.31k ops/s | [1.24k ops/s, 1.38k ops/s] | 1.37k ops/s | 2.69x slower |
| Array.fromAsync + sort + slice | async iterable | 1000 | 1 | 2.02k ops/s | [1.96k ops/s, 2.08k ops/s] | 2.09k ops/s | **1.74x slower** |
| polyfill .topStrict | typedarray | 1000 | 1 | 27.30k ops/s | [26.80k ops/s, 27.79k ops/s] | 27.63k ops/s | 🟢 1.02x slower |
| polyfill .top | typedarray | 1000 | 1 | 27.81k ops/s | [27.39k ops/s, 28.22k ops/s] | 28.05k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 1000 | 1 | 6.10k ops/s | [6.05k ops/s, 6.16k ops/s] | 6.16k ops/s | 4.56x slower |
| toSorted + slice | typedarray | 1000 | 1 | 4.73k ops/s | [4.70k ops/s, 4.76k ops/s] | 4.77k ops/s | **5.88x slower** |
| polyfill .topStrict | array | 1000 | 10 | 15.89k ops/s | [14.40k ops/s, 17.38k ops/s] | 17.00k ops/s | 🟢 1.92x slower |
| polyfill .top | array | 1000 | 10 | 30.49k ops/s | [29.68k ops/s, 31.30k ops/s] | 31.18k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 1000 | 10 | 3.77k ops/s | [3.68k ops/s, 3.85k ops/s] | 3.80k ops/s | 8.09x slower |
| toSorted + slice | array | 1000 | 10 | 2.69k ops/s | [2.54k ops/s, 2.85k ops/s] | 2.95k ops/s | **11.33x slower** |
| polyfill .topStrict | iterable | 1000 | 10 | 16.63k ops/s | [16.42k ops/s, 16.84k ops/s] | 16.90k ops/s | 🟢 1.46x faster |
| polyfill .top | iterable | 1000 | 10 | 11.38k ops/s | [10.67k ops/s, 12.09k ops/s] | 11.68k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 1000 | 10 | 3.81k ops/s | [3.77k ops/s, 3.85k ops/s] | 3.86k ops/s | 2.99x slower |
| toArray + sort + slice | iterable | 1000 | 10 | 2.71k ops/s | [2.51k ops/s, 2.91k ops/s] | 3.00k ops/s | **4.20x slower** |
| polyfill .asyncTopStrict | async iterable | 1000 | 10 | 3.67k ops/s | [3.08k ops/s, 4.26k ops/s] | 4.77k ops/s | 🟢 1.08x slower |
| polyfill .asyncTop | async iterable | 1000 | 10 | 3.96k ops/s | [3.41k ops/s, 4.52k ops/s] | 4.95k ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 1000 | 10 | 1.17k ops/s | [1.12k ops/s, 1.23k ops/s] | 1.22k ops/s | 3.38x slower |
| Array.fromAsync + sort + slice | async iterable | 1000 | 10 | 2.03k ops/s | [1.97k ops/s, 2.09k ops/s] | 2.09k ops/s | **1.95x slower** |
| polyfill .topStrict | typedarray | 1000 | 10 | 23.68k ops/s | [23.50k ops/s, 23.87k ops/s] | 23.84k ops/s | 🟢 1.10x slower |
| polyfill .top | typedarray | 1000 | 10 | 26.03k ops/s | [25.70k ops/s, 26.37k ops/s] | 26.39k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 1000 | 10 | 4.06k ops/s | [4.03k ops/s, 4.09k ops/s] | 4.10k ops/s | 6.41x slower |
| toSorted + slice | typedarray | 1000 | 10 | 4.73k ops/s | [4.70k ops/s, 4.75k ops/s] | 4.76k ops/s | **5.50x slower** |
| polyfill .topStrict | array | 1000 | 100 | 6.42k ops/s | [5.20k ops/s, 7.64k ops/s] | 4.13k ops/s | 🟢 2.76x slower |
| polyfill .top | array | 1000 | 100 | 17.73k ops/s | [17.45k ops/s, 18.02k ops/s] | 18.00k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 1000 | 100 | 2.68k ops/s | [2.67k ops/s, 2.69k ops/s] | 2.69k ops/s | 6.62x slower |
| toSorted + slice | array | 1000 | 100 | 2.94k ops/s | [2.93k ops/s, 2.96k ops/s] | 2.96k ops/s | **6.03x slower** |
| polyfill .topStrict | iterable | 1000 | 100 | 8.64k ops/s | [8.54k ops/s, 8.74k ops/s] | 8.73k ops/s | 🟢 1.00x |
| polyfill .top | iterable | 1000 | 100 | 8.61k ops/s | [8.18k ops/s, 9.03k ops/s] | 8.87k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 1000 | 100 | 2.57k ops/s | [2.55k ops/s, 2.58k ops/s] | 2.58k ops/s | 3.35x slower |
| toArray + sort + slice | iterable | 1000 | 100 | 2.35k ops/s | [2.11k ops/s, 2.60k ops/s] | 1.86k ops/s | **3.66x slower** |
| polyfill .asyncTopStrict | async iterable | 1000 | 100 | 3.21k ops/s | [2.84k ops/s, 3.58k ops/s] | 3.73k ops/s | 🟢 1.08x slower |
| polyfill .asyncTop | async iterable | 1000 | 100 | 3.48k ops/s | [3.01k ops/s, 3.95k ops/s] | 4.27k ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 1000 | 100 | 998.25 ops/s | [972.61 ops/s, 1.02k ops/s] | 988.70 ops/s | 3.49x slower |
| Array.fromAsync + sort + slice | async iterable | 1000 | 100 | 2.10k ops/s | [2.10k ops/s, 2.11k ops/s] | 2.10k ops/s | **1.66x slower** |
| polyfill .topStrict | typedarray | 1000 | 100 | 10.20k ops/s | [10.10k ops/s, 10.31k ops/s] | 10.17k ops/s | 🟢 1.56x slower |
| polyfill .top | typedarray | 1000 | 100 | 15.93k ops/s | [15.72k ops/s, 16.14k ops/s] | 16.05k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 1000 | 100 | 2.66k ops/s | [2.65k ops/s, 2.68k ops/s] | 2.67k ops/s | 5.99x slower |
| toSorted + slice | typedarray | 1000 | 100 | 4.61k ops/s | [4.58k ops/s, 4.64k ops/s] | 4.64k ops/s | **3.46x slower** |
| polyfill .topStrict | array | 1000 | 1000 | 3.14k ops/s | [3.13k ops/s, 3.15k ops/s] | 3.16k ops/s | 🟢 5.84x slower |
| polyfill .top | array | 1000 | 1000 | 18.33k ops/s | [18.05k ops/s, 18.60k ops/s] | 18.53k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 1000 | 1000 | 1.75k ops/s | [1.73k ops/s, 1.76k ops/s] | 1.75k ops/s | 10.47x slower |
| toSorted + slice | array | 1000 | 1000 | 2.94k ops/s | [2.93k ops/s, 2.95k ops/s] | 2.96k ops/s | **6.23x slower** |
| polyfill .topStrict | iterable | 1000 | 1000 | 2.51k ops/s | [2.31k ops/s, 2.72k ops/s] | 2.85k ops/s | 🟡 5.00x slower |
| polyfill .top | iterable | 1000 | 1000 | 12.55k ops/s | [12.34k ops/s, 12.76k ops/s] | 12.77k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 1000 | 1000 | 1.67k ops/s | [1.66k ops/s, 1.68k ops/s] | 1.67k ops/s | 7.51x slower |
| toArray + sort + slice | iterable | 1000 | 1000 | 2.74k ops/s | [2.55k ops/s, 2.93k ops/s] | 3.01k ops/s | **4.58x slower** |
| polyfill .asyncTopStrict | async iterable | 1000 | 1000 | 1.90k ops/s | [1.78k ops/s, 2.01k ops/s] | 2.02k ops/s | 🟡 1.57x slower |
| polyfill .asyncTop | async iterable | 1000 | 1000 | 2.99k ops/s | [2.48k ops/s, 3.51k ops/s] | 1.86k ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 1000 | 1000 | 661.36 ops/s | [645.32 ops/s, 677.39 ops/s] | 668.67 ops/s | 4.52x slower |
| Array.fromAsync + sort + slice | async iterable | 1000 | 1000 | 2.10k ops/s | [2.09k ops/s, 2.11k ops/s] | 2.10k ops/s | **1.42x slower** |
| polyfill .topStrict | typedarray | 1000 | 1000 | 3.09k ops/s | [3.07k ops/s, 3.10k ops/s] | 3.09k ops/s | 🟡 5.28x slower |
| polyfill .top | typedarray | 1000 | 1000 | 16.30k ops/s | [15.98k ops/s, 16.63k ops/s] | 16.62k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 1000 | 1000 | 1.73k ops/s | [1.71k ops/s, 1.74k ops/s] | 1.73k ops/s | 9.42x slower |
| toSorted + slice | typedarray | 1000 | 1000 | 3.81k ops/s | [3.79k ops/s, 3.83k ops/s] | 3.84k ops/s | **4.28x slower** |
| polyfill .topStrict | array | 10000 | 1 | 3.38k ops/s | [3.36k ops/s, 3.39k ops/s] | 3.40k ops/s | 🟢 1.08x slower |
| polyfill .top | array | 10000 | 1 | 3.66k ops/s | [3.64k ops/s, 3.68k ops/s] | 3.68k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 10000 | 1 | 760.71 ops/s | [758.30 ops/s, 763.11 ops/s] | 761.36 ops/s | 4.81x slower |
| toSorted + slice | array | 10000 | 1 | 246.67 ops/s | [246.59 ops/s, 246.74 ops/s] | 246.72 ops/s | **14.84x slower** |
| polyfill .topStrict | iterable | 10000 | 1 | 1.96k ops/s | [1.96k ops/s, 1.97k ops/s] | 1.97k ops/s | 🟢 1.01x slower |
| polyfill .top | iterable | 10000 | 1 | 1.97k ops/s | [1.96k ops/s, 1.98k ops/s] | 1.97k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 10000 | 1 | 742.09 ops/s | [740.59 ops/s, 743.60 ops/s] | 743.52 ops/s | 2.65x slower |
| toArray + sort + slice | iterable | 10000 | 1 | 259.65 ops/s | [254.30 ops/s, 264.99 ops/s] | 250.44 ops/s | **7.59x slower** |
| polyfill .asyncTopStrict | async iterable | 10000 | 1 | 544.07 ops/s | [541.65 ops/s, 546.49 ops/s] | 544.79 ops/s | 🟢 1.00x |
| polyfill .asyncTop | async iterable | 10000 | 1 | 541.45 ops/s | [539.59 ops/s, 543.32 ops/s] | 542.75 ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 10000 | 1 | 155.16 ops/s | [154.83 ops/s, 155.50 ops/s] | 154.93 ops/s | 3.49x slower |
| Array.fromAsync + sort + slice | async iterable | 10000 | 1 | 188.55 ops/s | [188.37 ops/s, 188.73 ops/s] | 188.55 ops/s | **2.87x slower** |
| polyfill .topStrict | typedarray | 10000 | 1 | 2.97k ops/s | [2.96k ops/s, 2.99k ops/s] | 3.00k ops/s | 🟢 1.00x |
| polyfill .top | typedarray | 10000 | 1 | 2.98k ops/s | [2.96k ops/s, 3.01k ops/s] | 3.01k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 10000 | 1 | 726.07 ops/s | [725.00 ops/s, 727.14 ops/s] | 726.49 ops/s | 4.10x slower |
| toSorted + slice | typedarray | 10000 | 1 | 394.75 ops/s | [394.41 ops/s, 395.08 ops/s] | 394.83 ops/s | **7.55x slower** |
| polyfill .topStrict | array | 10000 | 10 | 3.28k ops/s | [3.26k ops/s, 3.29k ops/s] | 3.30k ops/s | 🟢 1.10x slower |
| polyfill .top | array | 10000 | 10 | 3.60k ops/s | [3.57k ops/s, 3.63k ops/s] | 3.64k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 10000 | 10 | 475.46 ops/s | [474.52 ops/s, 476.40 ops/s] | 475.56 ops/s | 7.57x slower |
| toSorted + slice | array | 10000 | 10 | 246.58 ops/s | [246.52 ops/s, 246.65 ops/s] | 246.58 ops/s | **14.60x slower** |
| polyfill .topStrict | iterable | 10000 | 10 | 1.94k ops/s | [1.93k ops/s, 1.94k ops/s] | 1.94k ops/s | 🟢 1.01x faster |
| polyfill .top | iterable | 10000 | 10 | 1.92k ops/s | [1.87k ops/s, 1.97k ops/s] | 1.96k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 10000 | 10 | 434.02 ops/s | [433.66 ops/s, 434.38 ops/s] | 434.16 ops/s | 4.42x slower |
| toArray + sort + slice | iterable | 10000 | 10 | 249.91 ops/s | [249.73 ops/s, 250.09 ops/s] | 249.93 ops/s | **7.68x slower** |
| polyfill .asyncTopStrict | async iterable | 10000 | 10 | 608.40 ops/s | [606.32 ops/s, 610.49 ops/s] | 609.21 ops/s | 🟢 1.00x |
| polyfill .asyncTop | async iterable | 10000 | 10 | 606.04 ops/s | [603.97 ops/s, 608.12 ops/s] | 606.31 ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 10000 | 10 | 156.08 ops/s | [155.77 ops/s, 156.39 ops/s] | 156.08 ops/s | 3.88x slower |
| Array.fromAsync + sort + slice | async iterable | 10000 | 10 | 211.95 ops/s | [211.65 ops/s, 212.25 ops/s] | 212.14 ops/s | **2.86x slower** |
| polyfill .topStrict | typedarray | 10000 | 10 | 3.26k ops/s | [3.23k ops/s, 3.28k ops/s] | 3.27k ops/s | 🟢 1.01x slower |
| polyfill .top | typedarray | 10000 | 10 | 3.30k ops/s | [3.27k ops/s, 3.33k ops/s] | 3.32k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 10000 | 10 | 520.87 ops/s | [518.44 ops/s, 523.30 ops/s] | 522.38 ops/s | 6.34x slower |
| toSorted + slice | typedarray | 10000 | 10 | 445.67 ops/s | [445.38 ops/s, 445.95 ops/s] | 445.60 ops/s | **7.40x slower** |
| polyfill .topStrict | array | 10000 | 100 | 2.81k ops/s | [2.79k ops/s, 2.83k ops/s] | 2.84k ops/s | 🟢 1.22x slower |
| polyfill .top | array | 10000 | 100 | 3.43k ops/s | [3.39k ops/s, 3.48k ops/s] | 3.48k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 10000 | 100 | 308.36 ops/s | [307.74 ops/s, 308.98 ops/s] | 308.69 ops/s | 11.12x slower |
| toSorted + slice | array | 10000 | 100 | 246.61 ops/s | [246.50 ops/s, 246.72 ops/s] | 246.65 ops/s | **13.91x slower** |
| polyfill .topStrict | iterable | 10000 | 100 | 1.64k ops/s | [1.63k ops/s, 1.64k ops/s] | 1.63k ops/s | 🟢 1.10x slower |
| polyfill .top | iterable | 10000 | 100 | 1.80k ops/s | [1.80k ops/s, 1.81k ops/s] | 1.81k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 10000 | 100 | 290.25 ops/s | [289.86 ops/s, 290.64 ops/s] | 290.55 ops/s | 6.20x slower |
| toArray + sort + slice | iterable | 10000 | 100 | 249.62 ops/s | [249.14 ops/s, 250.10 ops/s] | 249.68 ops/s | **7.21x slower** |
| polyfill .asyncTopStrict | async iterable | 10000 | 100 | 513.87 ops/s | [512.12 ops/s, 515.61 ops/s] | 514.48 ops/s | 🟢 1.02x slower |
| polyfill .asyncTop | async iterable | 10000 | 100 | 523.15 ops/s | [520.25 ops/s, 526.06 ops/s] | 524.62 ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 10000 | 100 | 121.38 ops/s | [121.22 ops/s, 121.54 ops/s] | 121.38 ops/s | 4.31x slower |
| Array.fromAsync + sort + slice | async iterable | 10000 | 100 | 187.99 ops/s | [187.80 ops/s, 188.19 ops/s] | 187.99 ops/s | **2.78x slower** |
| polyfill .topStrict | typedarray | 10000 | 100 | 2.30k ops/s | [2.29k ops/s, 2.31k ops/s] | 2.31k ops/s | 🟢 1.26x slower |
| polyfill .top | typedarray | 10000 | 100 | 2.89k ops/s | [2.87k ops/s, 2.92k ops/s] | 2.93k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 10000 | 100 | 341.76 ops/s | [341.08 ops/s, 342.44 ops/s] | 342.20 ops/s | 8.46x slower |
| toSorted + slice | typedarray | 10000 | 100 | 443.61 ops/s | [443.12 ops/s, 444.10 ops/s] | 443.93 ops/s | **6.51x slower** |
| polyfill .topStrict | array | 10000 | 1000 | 900.69 ops/s | [897.62 ops/s, 903.77 ops/s] | 902.12 ops/s | 🟢 1.90x slower |
| polyfill .top | array | 10000 | 1000 | 1.71k ops/s | [1.69k ops/s, 1.73k ops/s] | 1.73k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 10000 | 1000 | 246.12 ops/s | [245.90 ops/s, 246.33 ops/s] | 246.15 ops/s | 6.95x slower |
| toSorted + slice | array | 10000 | 1000 | 278.96 ops/s | [278.55 ops/s, 279.38 ops/s] | 278.75 ops/s | **6.13x slower** |
| polyfill .topStrict | iterable | 10000 | 1000 | 766.55 ops/s | [763.75 ops/s, 769.35 ops/s] | 768.50 ops/s | 🟢 1.68x slower |
| polyfill .top | iterable | 10000 | 1000 | 1.29k ops/s | [1.28k ops/s, 1.29k ops/s] | 1.29k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 10000 | 1000 | 233.68 ops/s | [233.30 ops/s, 234.07 ops/s] | 233.43 ops/s | 5.52x slower |
| toArray + sort + slice | iterable | 10000 | 1000 | 280.84 ops/s | [280.40 ops/s, 281.27 ops/s] | 280.96 ops/s | **4.59x slower** |
| polyfill .asyncTopStrict | async iterable | 10000 | 1000 | 365.98 ops/s | [353.89 ops/s, 378.07 ops/s] | 375.14 ops/s | 🟢 1.33x slower |
| polyfill .asyncTop | async iterable | 10000 | 1000 | 485.74 ops/s | [483.58 ops/s, 487.91 ops/s] | 486.86 ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 10000 | 1000 | 113.01 ops/s | [112.31 ops/s, 113.71 ops/s] | 114.03 ops/s | 4.30x slower |
| Array.fromAsync + sort + slice | async iterable | 10000 | 1000 | 212.28 ops/s | [211.14 ops/s, 213.41 ops/s] | 212.67 ops/s | **2.29x slower** |
| polyfill .topStrict | typedarray | 10000 | 1000 | 873.32 ops/s | [870.17 ops/s, 876.48 ops/s] | 874.97 ops/s | 🟢 1.79x slower |
| polyfill .top | typedarray | 10000 | 1000 | 1.56k ops/s | [1.55k ops/s, 1.58k ops/s] | 1.57k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 10000 | 1000 | 242.92 ops/s | [242.76 ops/s, 243.08 ops/s] | 242.99 ops/s | 6.42x slower |
| toSorted + slice | typedarray | 10000 | 1000 | 435.20 ops/s | [434.48 ops/s, 435.92 ops/s] | 435.34 ops/s | **3.58x slower** |
| polyfill .topStrict | array | 10000 | 10000 | 281.29 ops/s | [280.98 ops/s, 281.61 ops/s] | 281.52 ops/s | 🟢 7.36x slower |
| polyfill .top | array | 10000 | 10000 | 2.07k ops/s | [2.05k ops/s, 2.09k ops/s] | 2.08k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 10000 | 10000 | 166.67 ops/s | [166.44 ops/s, 166.90 ops/s] | 166.45 ops/s | 12.42x slower |
| toSorted + slice | array | 10000 | 10000 | 279.76 ops/s | [279.50 ops/s, 280.01 ops/s] | 279.93 ops/s | **7.40x slower** |
| polyfill .topStrict | iterable | 10000 | 10000 | 261.39 ops/s | [260.43 ops/s, 262.34 ops/s] | 261.76 ops/s | 🟡 5.85x slower |
| polyfill .top | iterable | 10000 | 10000 | 1.53k ops/s | [1.52k ops/s, 1.54k ops/s] | 1.53k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 10000 | 10000 | 161.24 ops/s | [160.78 ops/s, 161.69 ops/s] | 161.69 ops/s | 9.49x slower |
| toArray + sort + slice | iterable | 10000 | 10000 | 280.79 ops/s | [280.60 ops/s, 280.98 ops/s] | 280.81 ops/s | **5.45x slower** |
| polyfill .asyncTopStrict | async iterable | 10000 | 10000 | 195.81 ops/s | [195.59 ops/s, 196.03 ops/s] | 195.99 ops/s | 🟡 2.69x slower |
| polyfill .asyncTop | async iterable | 10000 | 10000 | 525.80 ops/s | [523.85 ops/s, 527.75 ops/s] | 526.23 ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 10000 | 10000 | 72.54 ops/s | [72.18 ops/s, 72.89 ops/s] | 73.02 ops/s | 7.25x slower |
| Array.fromAsync + sort + slice | async iterable | 10000 | 10000 | 213.52 ops/s | [213.27 ops/s, 213.76 ops/s] | 213.64 ops/s | **2.46x slower** |
| polyfill .topStrict | typedarray | 10000 | 10000 | 242.80 ops/s | [242.68 ops/s, 242.92 ops/s] | 242.76 ops/s | 🟡 7.13x slower |
| polyfill .top | typedarray | 10000 | 10000 | 1.73k ops/s | [1.72k ops/s, 1.74k ops/s] | 1.73k ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 10000 | 10000 | 146.27 ops/s | [146.12 ops/s, 146.41 ops/s] | 146.35 ops/s | 11.83x slower |
| toSorted + slice | typedarray | 10000 | 10000 | 333.05 ops/s | [332.71 ops/s, 333.38 ops/s] | 333.29 ops/s | **5.19x slower** |
| polyfill .topStrict | array | 100000 | 1 | 297.77 ops/s | [297.39 ops/s, 298.15 ops/s] | 298.06 ops/s | 🟢 1.02x slower |
| polyfill .top | array | 100000 | 1 | 304.33 ops/s | [303.94 ops/s, 304.72 ops/s] | 304.55 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 100000 | 1 | 76.24 ops/s | [76.13 ops/s, 76.34 ops/s] | 76.22 ops/s | 3.99x slower |
| toSorted + slice | array | 100000 | 1 | 22.03 ops/s | [21.68 ops/s, 22.38 ops/s] | 22.39 ops/s | **13.81x slower** |
| polyfill .topStrict | iterable | 100000 | 1 | 199.20 ops/s | [198.43 ops/s, 199.97 ops/s] | 199.58 ops/s | 🟢 1.00x |
| polyfill .top | iterable | 100000 | 1 | 199.99 ops/s | [199.54 ops/s, 200.44 ops/s] | 199.91 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 100000 | 1 | 66.68 ops/s | [66.56 ops/s, 66.80 ops/s] | 66.71 ops/s | 3.00x slower |
| toArray + sort + slice | iterable | 100000 | 1 | 19.89 ops/s | [19.88 ops/s, 19.90 ops/s] | 19.90 ops/s | **10.05x slower** |
| polyfill .asyncTopStrict | async iterable | 100000 | 1 | 57.86 ops/s | [56.62 ops/s, 59.10 ops/s] | 59.95 ops/s | 🟢 1.05x slower |
| polyfill .asyncTop | async iterable | 100000 | 1 | 60.81 ops/s | [60.62 ops/s, 61.00 ops/s] | 60.69 ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 100000 | 1 | 16.39 ops/s | [16.34 ops/s, 16.44 ops/s] | 16.40 ops/s | 3.71x slower |
| Array.fromAsync + sort + slice | async iterable | 100000 | 1 | 15.01 ops/s | [14.53 ops/s, 15.49 ops/s] | 15.49 ops/s | **4.05x slower** |
| polyfill .topStrict | typedarray | 100000 | 1 | 303.71 ops/s | [303.04 ops/s, 304.37 ops/s] | 304.19 ops/s | 🟢 1.09x faster |
| polyfill .top | typedarray | 100000 | 1 | 278.96 ops/s | [277.83 ops/s, 280.08 ops/s] | 279.56 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 100000 | 1 | 73.66 ops/s | [73.59 ops/s, 73.72 ops/s] | 73.60 ops/s | 3.79x slower |
| toSorted + slice | typedarray | 100000 | 1 | 33.15 ops/s | [32.26 ops/s, 34.04 ops/s] | 31.72 ops/s | **8.42x slower** |
| polyfill .topStrict | array | 100000 | 10 | 295.08 ops/s | [292.82 ops/s, 297.34 ops/s] | 296.69 ops/s | 🟢 1.03x slower |
| polyfill .top | array | 100000 | 10 | 302.69 ops/s | [301.81 ops/s, 303.56 ops/s] | 303.63 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 100000 | 10 | 47.73 ops/s | [47.69 ops/s, 47.77 ops/s] | 47.72 ops/s | 6.34x slower |
| toSorted + slice | array | 100000 | 10 | 21.19 ops/s | [20.72 ops/s, 21.66 ops/s] | 21.32 ops/s | **14.28x slower** |
| polyfill .topStrict | iterable | 100000 | 10 | 198.42 ops/s | [197.43 ops/s, 199.42 ops/s] | 199.48 ops/s | 🟢 1.00x |
| polyfill .top | iterable | 100000 | 10 | 199.40 ops/s | [198.61 ops/s, 200.20 ops/s] | 199.93 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 100000 | 10 | 45.63 ops/s | [44.62 ops/s, 46.64 ops/s] | 43.75 ops/s | 4.37x slower |
| toArray + sort + slice | iterable | 100000 | 10 | 22.30 ops/s | [22.29 ops/s, 22.31 ops/s] | 22.30 ops/s | **8.94x slower** |
| polyfill .asyncTopStrict | async iterable | 100000 | 10 | 60.75 ops/s | [60.50 ops/s, 61.01 ops/s] | 60.72 ops/s | 🟢 1.01x faster |
| polyfill .asyncTop | async iterable | 100000 | 10 | 60.42 ops/s | [60.09 ops/s, 60.74 ops/s] | 60.44 ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 100000 | 10 | 14.84 ops/s | [14.80 ops/s, 14.88 ops/s] | 14.85 ops/s | 4.07x slower |
| Array.fromAsync + sort + slice | async iterable | 100000 | 10 | 15.02 ops/s | [14.53 ops/s, 15.50 ops/s] | 15.49 ops/s | **4.02x slower** |
| polyfill .topStrict | typedarray | 100000 | 10 | 303.56 ops/s | [303.17 ops/s, 303.94 ops/s] | 303.65 ops/s | 🟢 1.09x faster |
| polyfill .top | typedarray | 100000 | 10 | 278.86 ops/s | [278.54 ops/s, 279.18 ops/s] | 279.07 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 100000 | 10 | 46.59 ops/s | [46.52 ops/s, 46.66 ops/s] | 46.61 ops/s | 5.99x slower |
| toSorted + slice | typedarray | 100000 | 10 | 35.28 ops/s | [34.87 ops/s, 35.69 ops/s] | 35.61 ops/s | **7.90x slower** |
| polyfill .topStrict | array | 100000 | 100 | 283.99 ops/s | [283.45 ops/s, 284.54 ops/s] | 284.31 ops/s | 🟢 1.04x slower |
| polyfill .top | array | 100000 | 100 | 296.40 ops/s | [296.01 ops/s, 296.79 ops/s] | 296.69 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 100000 | 100 | 31.09 ops/s | [31.02 ops/s, 31.15 ops/s] | 31.13 ops/s | 9.53x slower |
| toSorted + slice | array | 100000 | 100 | 21.54 ops/s | [21.08 ops/s, 22.00 ops/s] | 22.40 ops/s | **13.76x slower** |
| polyfill .topStrict | iterable | 100000 | 100 | 194.05 ops/s | [193.04 ops/s, 195.05 ops/s] | 194.84 ops/s | 🟢 1.02x slower |
| polyfill .top | iterable | 100000 | 100 | 197.49 ops/s | [197.33 ops/s, 197.65 ops/s] | 197.49 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 100000 | 100 | 31.82 ops/s | [31.15 ops/s, 32.50 ops/s] | 33.09 ops/s | 6.21x slower |
| toArray + sort + slice | iterable | 100000 | 100 | 22.30 ops/s | [22.28 ops/s, 22.32 ops/s] | 22.31 ops/s | **8.86x slower** |
| polyfill .asyncTopStrict | async iterable | 100000 | 100 | 60.38 ops/s | [60.12 ops/s, 60.64 ops/s] | 60.40 ops/s | 🟢 1.00x |
| polyfill .asyncTop | async iterable | 100000 | 100 | 60.35 ops/s | [60.20 ops/s, 60.51 ops/s] | 60.42 ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 100000 | 100 | 13.05 ops/s | [13.02 ops/s, 13.08 ops/s] | 13.06 ops/s | 4.62x slower |
| Array.fromAsync + sort + slice | async iterable | 100000 | 100 | 15.01 ops/s | [14.52 ops/s, 15.50 ops/s] | 15.48 ops/s | **4.02x slower** |
| polyfill .topStrict | typedarray | 100000 | 100 | 292.09 ops/s | [291.67 ops/s, 292.51 ops/s] | 292.00 ops/s | 🟢 1.07x faster |
| polyfill .top | typedarray | 100000 | 100 | 273.91 ops/s | [273.58 ops/s, 274.23 ops/s] | 273.96 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 100000 | 100 | 30.76 ops/s | [30.52 ops/s, 30.99 ops/s] | 30.65 ops/s | 8.90x slower |
| toSorted + slice | typedarray | 100000 | 100 | 32.65 ops/s | [31.87 ops/s, 33.43 ops/s] | 31.66 ops/s | **8.39x slower** |
| polyfill .topStrict | array | 100000 | 1000 | 196.01 ops/s | [195.84 ops/s, 196.18 ops/s] | 196.04 ops/s | 🟢 1.24x slower |
| polyfill .top | array | 100000 | 1000 | 243.81 ops/s | [243.65 ops/s, 243.97 ops/s] | 243.89 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 100000 | 1000 | 23.20 ops/s | [22.73 ops/s, 23.67 ops/s] | 22.53 ops/s | 10.51x slower |
| toSorted + slice | array | 100000 | 1000 | 22.53 ops/s | [22.44 ops/s, 22.62 ops/s] | 22.70 ops/s | **10.82x slower** |
| polyfill .topStrict | iterable | 100000 | 1000 | 164.34 ops/s | [163.33 ops/s, 165.34 ops/s] | 165.44 ops/s | 🟢 1.19x slower |
| polyfill .top | iterable | 100000 | 1000 | 195.76 ops/s | [192.97 ops/s, 198.56 ops/s] | 198.10 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 100000 | 1000 | 24.02 ops/s | [23.97 ops/s, 24.08 ops/s] | 24.00 ops/s | 8.15x slower |
| toArray + sort + slice | iterable | 100000 | 1000 | 22.22 ops/s | [22.17 ops/s, 22.27 ops/s] | 22.29 ops/s | **8.81x slower** |
| polyfill .asyncTopStrict | async iterable | 100000 | 1000 | 53.92 ops/s | [53.73 ops/s, 54.11 ops/s] | 53.86 ops/s | 🟢 1.07x slower |
| polyfill .asyncTop | async iterable | 100000 | 1000 | 57.75 ops/s | [57.48 ops/s, 58.03 ops/s] | 57.76 ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 100000 | 1000 | 10.56 ops/s | [10.36 ops/s, 10.76 ops/s] | 10.25 ops/s | 5.47x slower |
| Array.fromAsync + sort + slice | async iterable | 100000 | 1000 | 14.99 ops/s | [14.52 ops/s, 15.47 ops/s] | 15.42 ops/s | **3.85x slower** |
| polyfill .topStrict | typedarray | 100000 | 1000 | 200.45 ops/s | [200.24 ops/s, 200.65 ops/s] | 200.46 ops/s | 🟢 1.16x slower |
| polyfill .top | typedarray | 100000 | 1000 | 232.54 ops/s | [231.91 ops/s, 233.17 ops/s] | 232.99 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 100000 | 1000 | 23.68 ops/s | [23.14 ops/s, 24.23 ops/s] | 23.49 ops/s | 9.82x slower |
| toSorted + slice | typedarray | 100000 | 1000 | 34.33 ops/s | [33.51 ops/s, 35.14 ops/s] | 35.17 ops/s | **6.77x slower** |
| polyfill .topStrict | array | 100000 | 10000 | 53.67 ops/s | [53.58 ops/s, 53.76 ops/s] | 53.79 ops/s | 🟢 2.06x slower |
| polyfill .top | array | 100000 | 10000 | 110.57 ops/s | [109.91 ops/s, 111.22 ops/s] | 111.26 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 100000 | 10000 | 17.34 ops/s | [16.95 ops/s, 17.73 ops/s] | 16.89 ops/s | 6.38x slower |
| toSorted + slice | array | 100000 | 10000 | 21.62 ops/s | [21.16 ops/s, 22.07 ops/s] | 22.42 ops/s | **5.11x slower** |
| polyfill .topStrict | iterable | 100000 | 10000 | 49.52 ops/s | [49.44 ops/s, 49.60 ops/s] | 49.64 ops/s | 🟢 2.08x slower |
| polyfill .top | iterable | 100000 | 10000 | 102.86 ops/s | [101.88 ops/s, 103.84 ops/s] | 102.22 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 100000 | 10000 | 17.91 ops/s | [17.87 ops/s, 17.95 ops/s] | 17.93 ops/s | 5.74x slower |
| toArray + sort + slice | iterable | 100000 | 10000 | 22.28 ops/s | [22.27 ops/s, 22.29 ops/s] | 22.28 ops/s | **4.62x slower** |
| polyfill .asyncTopStrict | async iterable | 100000 | 10000 | 29.69 ops/s | [29.66 ops/s, 29.72 ops/s] | 29.70 ops/s | 🟢 1.39x slower |
| polyfill .asyncTop | async iterable | 100000 | 10000 | 41.20 ops/s | [41.18 ops/s, 41.22 ops/s] | 41.21 ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 100000 | 10000 | 8.25 ops/s | [8.05 ops/s, 8.46 ops/s] | 8.45 ops/s | 4.99x slower |
| Array.fromAsync + sort + slice | async iterable | 100000 | 10000 | 15.34 ops/s | [15.00 ops/s, 15.67 ops/s] | 15.51 ops/s | **2.69x slower** |
| polyfill .topStrict | typedarray | 100000 | 10000 | 54.03 ops/s | [53.94 ops/s, 54.12 ops/s] | 54.11 ops/s | 🟢 2.17x slower |
| polyfill .top | typedarray | 100000 | 10000 | 117.22 ops/s | [117.11 ops/s, 117.33 ops/s] | 117.17 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 100000 | 10000 | 17.26 ops/s | [16.87 ops/s, 17.66 ops/s] | 17.39 ops/s | 6.79x slower |
| toSorted + slice | typedarray | 100000 | 10000 | 35.06 ops/s | [34.99 ops/s, 35.13 ops/s] | 35.16 ops/s | **3.34x slower** |
| polyfill .topStrict | array | 100000 | 100000 | 21.58 ops/s | [21.57 ops/s, 21.59 ops/s] | 21.58 ops/s | 🟡 8.99x slower |
| polyfill .top | array | 100000 | 100000 | 193.95 ops/s | [193.10 ops/s, 194.80 ops/s] | 194.49 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 100000 | 100000 | 13.88 ops/s | [13.87 ops/s, 13.90 ops/s] | 13.88 ops/s | 13.97x slower |
| toSorted + slice | array | 100000 | 100000 | 22.38 ops/s | [22.25 ops/s, 22.50 ops/s] | 22.35 ops/s | **8.67x slower** |
| polyfill .topStrict | iterable | 100000 | 100000 | 18.19 ops/s | [18.12 ops/s, 18.26 ops/s] | 18.26 ops/s | 🟡 7.43x slower |
| polyfill .top | iterable | 100000 | 100000 | 135.09 ops/s | [134.30 ops/s, 135.88 ops/s] | 135.97 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 100000 | 100000 | 12.32 ops/s | [12.10 ops/s, 12.53 ops/s] | 12.10 ops/s | 10.97x slower |
| toArray + sort + slice | iterable | 100000 | 100000 | 22.34 ops/s | [22.33 ops/s, 22.35 ops/s] | 22.35 ops/s | **6.05x slower** |
| polyfill .asyncTopStrict | async iterable | 100000 | 100000 | 14.36 ops/s | [14.09 ops/s, 14.63 ops/s] | 13.94 ops/s | 🟡 3.24x slower |
| polyfill .asyncTop | async iterable | 100000 | 100000 | 46.57 ops/s | [46.32 ops/s, 46.81 ops/s] | 46.73 ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 100000 | 100000 | 5.23 ops/s | [5.18 ops/s, 5.28 ops/s] | 5.26 ops/s | 8.90x slower |
| Array.fromAsync + sort + slice | async iterable | 100000 | 100000 | 15.54 ops/s | [15.52 ops/s, 15.57 ops/s] | 15.56 ops/s | **3.00x slower** |
| polyfill .topStrict | typedarray | 100000 | 100000 | 18.83 ops/s | [18.76 ops/s, 18.91 ops/s] | 18.90 ops/s | 🟡 9.09x slower |
| polyfill .top | typedarray | 100000 | 100000 | 171.09 ops/s | [170.90 ops/s, 171.28 ops/s] | 171.10 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 100000 | 100000 | 12.98 ops/s | [12.70 ops/s, 13.27 ops/s] | 12.86 ops/s | 13.18x slower |
| toSorted + slice | typedarray | 100000 | 100000 | 30.92 ops/s | [30.91 ops/s, 30.92 ops/s] | 30.92 ops/s | **5.53x slower** |
| polyfill .topStrict | array | 1000000 | 1 | 36.95 ops/s | [36.91 ops/s, 36.99 ops/s] | 36.99 ops/s | 🟢 1.04x faster |
| polyfill .top | array | 1000000 | 1 | 35.43 ops/s | [35.39 ops/s, 35.47 ops/s] | 35.45 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 1000000 | 1 | 8.41 ops/s | [8.39 ops/s, 8.42 ops/s] | 8.42 ops/s | 4.21x slower |
| toSorted + slice | array | 1000000 | 1 | 1.55 ops/s | [1.53 ops/s, 1.58 ops/s] | 1.55 ops/s | **22.86x slower** |
| polyfill .topStrict | iterable | 1000000 | 1 | 19.64 ops/s | [19.58 ops/s, 19.69 ops/s] | 19.57 ops/s | 🟢 1.01x slower |
| polyfill .top | iterable | 1000000 | 1 | 19.93 ops/s | [19.66 ops/s, 20.21 ops/s] | 19.82 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 1000000 | 1 | 7.16 ops/s | [7.00 ops/s, 7.32 ops/s] | 7.51 ops/s | 2.78x slower |
| toArray + sort + slice | iterable | 1000000 | 1 | 1.48 ops/s | [1.47 ops/s, 1.49 ops/s] | 1.50 ops/s | **13.47x slower** |
| polyfill .asyncTopStrict | async iterable | 1000000 | 1 | 5.15 ops/s | [5.06 ops/s, 5.24 ops/s] | 5.27 ops/s | 🟢 1.02x slower |
| polyfill .asyncTop | async iterable | 1000000 | 1 | 5.25 ops/s | [5.22 ops/s, 5.28 ops/s] | 5.24 ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 1000000 | 1 | 1.51 ops/s | [1.50 ops/s, 1.53 ops/s] | 1.53 ops/s | 3.48x slower |
| Array.fromAsync + sort + slice | async iterable | 1000000 | 1 | 0.804 ops/s | [0.772 ops/s, 0.836 ops/s] | 0.770 ops/s | **6.53x slower** |
| polyfill .topStrict | typedarray | 1000000 | 1 | 30.95 ops/s | [30.32 ops/s, 31.58 ops/s] | 29.90 ops/s | 🟢 1.04x faster |
| polyfill .top | typedarray | 1000000 | 1 | 29.66 ops/s | [29.11 ops/s, 30.21 ops/s] | 30.43 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 1000000 | 1 | 8.12 ops/s | [8.03 ops/s, 8.21 ops/s] | 8.18 ops/s | 3.65x slower |
| toSorted + slice | typedarray | 1000000 | 1 | 2.63 ops/s | [2.59 ops/s, 2.67 ops/s] | 2.68 ops/s | **11.28x slower** |
| polyfill .topStrict | array | 1000000 | 10 | 32.94 ops/s | [32.89 ops/s, 32.99 ops/s] | 32.99 ops/s | 🟢 1.01x faster |
| polyfill .top | array | 1000000 | 10 | 32.75 ops/s | [32.08 ops/s, 33.41 ops/s] | 31.63 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 1000000 | 10 | 5.36 ops/s | [5.35 ops/s, 5.37 ops/s] | 5.36 ops/s | 6.11x slower |
| toSorted + slice | array | 1000000 | 10 | 1.55 ops/s | [1.52 ops/s, 1.57 ops/s] | 1.55 ops/s | **21.13x slower** |
| polyfill .topStrict | iterable | 1000000 | 10 | 19.62 ops/s | [19.52 ops/s, 19.73 ops/s] | 19.71 ops/s | 🟢 1.00x |
| polyfill .top | iterable | 1000000 | 10 | 19.67 ops/s | [19.61 ops/s, 19.74 ops/s] | 19.76 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 1000000 | 10 | 4.93 ops/s | [4.92 ops/s, 4.93 ops/s] | 4.92 ops/s | 3.99x slower |
| toArray + sort + slice | iterable | 1000000 | 10 | 1.48 ops/s | [1.46 ops/s, 1.49 ops/s] | 1.49 ops/s | **13.29x slower** |
| polyfill .asyncTopStrict | async iterable | 1000000 | 10 | 5.25 ops/s | [5.20 ops/s, 5.31 ops/s] | 5.29 ops/s | 🟢 1.01x faster |
| polyfill .asyncTop | async iterable | 1000000 | 10 | 5.22 ops/s | [5.20 ops/s, 5.25 ops/s] | 5.25 ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 1000000 | 10 | 1.32 ops/s | [1.29 ops/s, 1.34 ops/s] | 1.36 ops/s | 3.95x slower |
| Array.fromAsync + sort + slice | async iterable | 1000000 | 10 | 0.817 ops/s | [0.780 ops/s, 0.855 ops/s] | 0.767 ops/s | **6.39x slower** |
| polyfill .topStrict | typedarray | 1000000 | 10 | 29.77 ops/s | [29.73 ops/s, 29.81 ops/s] | 29.80 ops/s | 🟢 1.01x slower |
| polyfill .top | typedarray | 1000000 | 10 | 30.04 ops/s | [29.55 ops/s, 30.52 ops/s] | 30.67 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 1000000 | 10 | 5.20 ops/s | [5.20 ops/s, 5.21 ops/s] | 5.21 ops/s | 5.78x slower |
| toSorted + slice | typedarray | 1000000 | 10 | 2.66 ops/s | [2.63 ops/s, 2.69 ops/s] | 2.68 ops/s | **11.29x slower** |
| polyfill .topStrict | array | 1000000 | 100 | 32.64 ops/s | [32.55 ops/s, 32.74 ops/s] | 32.70 ops/s | 🟢 1.04x faster |
| polyfill .top | array | 1000000 | 100 | 31.48 ops/s | [31.46 ops/s, 31.50 ops/s] | 31.50 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 1000000 | 100 | 3.50 ops/s | [3.50 ops/s, 3.50 ops/s] | 3.50 ops/s | 8.99x slower |
| toSorted + slice | array | 1000000 | 100 | 1.56 ops/s | [1.53 ops/s, 1.59 ops/s] | 1.55 ops/s | **20.18x slower** |
| polyfill .topStrict | iterable | 1000000 | 100 | 19.54 ops/s | [19.49 ops/s, 19.59 ops/s] | 19.60 ops/s | 🟢 1.13x slower |
| polyfill .top | iterable | 1000000 | 100 | 22.03 ops/s | [21.97 ops/s, 22.09 ops/s] | 22.10 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 1000000 | 100 | 3.28 ops/s | [3.28 ops/s, 3.28 ops/s] | 3.28 ops/s | 6.72x slower |
| toArray + sort + slice | iterable | 1000000 | 100 | 1.49 ops/s | [1.49 ops/s, 1.50 ops/s] | 1.49 ops/s | **14.79x slower** |
| polyfill .asyncTopStrict | async iterable | 1000000 | 100 | 5.00 ops/s | [4.90 ops/s, 5.11 ops/s] | 5.12 ops/s | 🟢 1.04x slower |
| polyfill .asyncTop | async iterable | 1000000 | 100 | 5.19 ops/s | [5.16 ops/s, 5.22 ops/s] | 5.17 ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 1000000 | 100 | 1.19 ops/s | [1.17 ops/s, 1.21 ops/s] | 1.23 ops/s | 4.36x slower |
| Array.fromAsync + sort + slice | async iterable | 1000000 | 100 | 0.801 ops/s | [0.768 ops/s, 0.833 ops/s] | 0.769 ops/s | **6.48x slower** |
| polyfill .topStrict | typedarray | 1000000 | 100 | 29.63 ops/s | [29.60 ops/s, 29.66 ops/s] | 29.63 ops/s | 🟢 1.00x |
| polyfill .top | typedarray | 1000000 | 100 | 29.59 ops/s | [29.02 ops/s, 30.16 ops/s] | 30.57 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 1000000 | 100 | 3.40 ops/s | [3.40 ops/s, 3.41 ops/s] | 3.41 ops/s | 8.70x slower |
| toSorted + slice | typedarray | 1000000 | 100 | 2.64 ops/s | [2.60 ops/s, 2.68 ops/s] | 2.68 ops/s | **11.21x slower** |
| polyfill .topStrict | array | 1000000 | 1000 | 30.08 ops/s | [30.04 ops/s, 30.12 ops/s] | 30.11 ops/s | 🟢 1.01x slower |
| polyfill .top | array | 1000000 | 1000 | 30.52 ops/s | [30.46 ops/s, 30.58 ops/s] | 30.59 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 1000000 | 1000 | 2.54 ops/s | [2.54 ops/s, 2.55 ops/s] | 2.54 ops/s | 12.02x slower |
| toSorted + slice | array | 1000000 | 1000 | 1.56 ops/s | [1.53 ops/s, 1.59 ops/s] | 1.55 ops/s | **19.56x slower** |
| polyfill .topStrict | iterable | 1000000 | 1000 | 18.61 ops/s | [18.55 ops/s, 18.67 ops/s] | 18.62 ops/s | 🟢 1.04x slower |
| polyfill .top | iterable | 1000000 | 1000 | 19.33 ops/s | [19.27 ops/s, 19.38 ops/s] | 19.43 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 1000000 | 1000 | 2.41 ops/s | [2.38 ops/s, 2.45 ops/s] | 2.45 ops/s | 8.02x slower |
| toArray + sort + slice | iterable | 1000000 | 1000 | 1.45 ops/s | [1.44 ops/s, 1.47 ops/s] | 1.43 ops/s | **13.33x slower** |
| polyfill .asyncTopStrict | async iterable | 1000000 | 1000 | 4.60 ops/s | [4.52 ops/s, 4.68 ops/s] | 4.54 ops/s | 🟢 1.12x slower |
| polyfill .asyncTop | async iterable | 1000000 | 1000 | 5.13 ops/s | [5.08 ops/s, 5.19 ops/s] | 5.17 ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 1000000 | 1000 | 1.12 ops/s | [1.11 ops/s, 1.12 ops/s] | 1.12 ops/s | 4.58x slower |
| Array.fromAsync + sort + slice | async iterable | 1000000 | 1000 | 0.806 ops/s | [0.772 ops/s, 0.840 ops/s] | 0.763 ops/s | **6.36x slower** |
| polyfill .topStrict | typedarray | 1000000 | 1000 | 27.29 ops/s | [27.22 ops/s, 27.35 ops/s] | 27.23 ops/s | 🟢 1.03x faster |
| polyfill .top | typedarray | 1000000 | 1000 | 26.54 ops/s | [26.49 ops/s, 26.59 ops/s] | 26.63 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 1000000 | 1000 | 2.43 ops/s | [2.38 ops/s, 2.48 ops/s] | 2.52 ops/s | 10.92x slower |
| toSorted + slice | typedarray | 1000000 | 1000 | 2.61 ops/s | [2.56 ops/s, 2.66 ops/s] | 2.68 ops/s | **10.17x slower** |
| polyfill .topStrict | array | 1000000 | 10000 | 16.12 ops/s | [16.02 ops/s, 16.22 ops/s] | 16.14 ops/s | 🟢 1.56x slower |
| polyfill .top | array | 1000000 | 10000 | 25.09 ops/s | [24.63 ops/s, 25.56 ops/s] | 24.98 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 1000000 | 10000 | 1.83 ops/s | [1.83 ops/s, 1.83 ops/s] | 1.83 ops/s | 13.71x slower |
| toSorted + slice | array | 1000000 | 10000 | 1.53 ops/s | [1.51 ops/s, 1.56 ops/s] | 1.52 ops/s | **16.40x slower** |
| polyfill .topStrict | iterable | 1000000 | 10000 | 12.06 ops/s | [12.01 ops/s, 12.12 ops/s] | 12.07 ops/s | 🟢 1.39x slower |
| polyfill .top | iterable | 1000000 | 10000 | 16.78 ops/s | [16.78 ops/s, 16.79 ops/s] | 16.78 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 1000000 | 10000 | 1.78 ops/s | [1.78 ops/s, 1.78 ops/s] | 1.78 ops/s | 9.43x slower |
| toArray + sort + slice | iterable | 1000000 | 10000 | 1.49 ops/s | [1.48 ops/s, 1.49 ops/s] | 1.49 ops/s | **11.26x slower** |
| polyfill .asyncTopStrict | async iterable | 1000000 | 10000 | 3.76 ops/s | [3.73 ops/s, 3.79 ops/s] | 3.77 ops/s | 🟢 1.15x slower |
| polyfill .asyncTop | async iterable | 1000000 | 10000 | 4.33 ops/s | [4.26 ops/s, 4.39 ops/s] | 4.29 ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 1000000 | 10000 | 0.844 ops/s | [0.843 ops/s, 0.845 ops/s] | 0.845 ops/s | 5.13x slower |
| Array.fromAsync + sort + slice | async iterable | 1000000 | 10000 | 0.812 ops/s | [0.778 ops/s, 0.846 ops/s] | 0.790 ops/s | **5.33x slower** |
| polyfill .topStrict | typedarray | 1000000 | 10000 | 14.81 ops/s | [14.74 ops/s, 14.87 ops/s] | 14.79 ops/s | 🟢 1.56x slower |
| polyfill .top | typedarray | 1000000 | 10000 | 23.06 ops/s | [23.05 ops/s, 23.07 ops/s] | 23.06 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 1000000 | 10000 | 1.75 ops/s | [1.72 ops/s, 1.78 ops/s] | 1.80 ops/s | 13.18x slower |
| toSorted + slice | typedarray | 1000000 | 10000 | 2.64 ops/s | [2.60 ops/s, 2.68 ops/s] | 2.68 ops/s | **8.73x slower** |
| polyfill .topStrict | array | 1000000 | 100000 | 2.86 ops/s | [2.85 ops/s, 2.87 ops/s] | 2.85 ops/s | 🟢 3.28x slower |
| polyfill .top | array | 1000000 | 100000 | 9.39 ops/s | [9.29 ops/s, 9.49 ops/s] | 9.44 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 1000000 | 100000 | 1.40 ops/s | [1.37 ops/s, 1.43 ops/s] | 1.35 ops/s | 6.71x slower |
| toSorted + slice | array | 1000000 | 100000 | 1.53 ops/s | [1.51 ops/s, 1.55 ops/s] | 1.52 ops/s | **6.14x slower** |
| polyfill .topStrict | iterable | 1000000 | 100000 | 2.64 ops/s | [2.63 ops/s, 2.65 ops/s] | 2.64 ops/s | 🟢 2.98x slower |
| polyfill .top | iterable | 1000000 | 100000 | 7.86 ops/s | [7.73 ops/s, 7.99 ops/s] | 7.62 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 1000000 | 100000 | 1.31 ops/s | [1.30 ops/s, 1.32 ops/s] | 1.31 ops/s | 6.00x slower |
| toArray + sort + slice | iterable | 1000000 | 100000 | 1.46 ops/s | [1.46 ops/s, 1.47 ops/s] | 1.47 ops/s | **5.38x slower** |
| polyfill .asyncTopStrict | async iterable | 1000000 | 100000 | 1.65 ops/s | [1.65 ops/s, 1.66 ops/s] | 1.66 ops/s | 🟢 2.02x slower |
| polyfill .asyncTop | async iterable | 1000000 | 100000 | 3.33 ops/s | [3.31 ops/s, 3.36 ops/s] | 3.33 ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 1000000 | 100000 | 0.723 ops/s | [0.718 ops/s, 0.729 ops/s] | 0.721 ops/s | 4.61x slower |
| Array.fromAsync + sort + slice | async iterable | 1000000 | 100000 | 0.771 ops/s | [0.753 ops/s, 0.789 ops/s] | 0.739 ops/s | **4.32x slower** |
| polyfill .topStrict | typedarray | 1000000 | 100000 | 2.82 ops/s | [2.81 ops/s, 2.82 ops/s] | 2.81 ops/s | 🟢 3.11x slower |
| polyfill .top | typedarray | 1000000 | 100000 | 8.77 ops/s | [8.76 ops/s, 8.77 ops/s] | 8.76 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 1000000 | 100000 | 1.33 ops/s | [1.31 ops/s, 1.35 ops/s] | 1.31 ops/s | 6.59x slower |
| toSorted + slice | typedarray | 1000000 | 100000 | 2.22 ops/s | [2.14 ops/s, 2.29 ops/s] | 2.36 ops/s | **3.95x slower** |
| polyfill .topStrict | array | 1000000 | 1000000 | 1.37 ops/s | [1.35 ops/s, 1.39 ops/s] | 1.38 ops/s | 🟡 12.84x slower |
| polyfill .top | array | 1000000 | 1000000 | 17.59 ops/s | [17.24 ops/s, 17.95 ops/s] | 17.80 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | array | 1000000 | 1000000 | 1.00 ops/s | [0.997 ops/s, 1.01 ops/s] | 1.01 ops/s | 17.59x slower |
| toSorted + slice | array | 1000000 | 1000000 | 1.50 ops/s | [1.49 ops/s, 1.51 ops/s] | 1.50 ops/s | **11.73x slower** |
| polyfill .topStrict | iterable | 1000000 | 1000000 | 1.31 ops/s | [1.30 ops/s, 1.31 ops/s] | 1.31 ops/s | 🟡 8.73x slower |
| polyfill .top | iterable | 1000000 | 1000000 | 11.44 ops/s | [11.06 ops/s, 11.81 ops/s] | 11.76 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | iterable | 1000000 | 1000000 | 0.969 ops/s | [0.964 ops/s, 0.974 ops/s] | 0.971 ops/s | 11.81x slower |
| toArray + sort + slice | iterable | 1000000 | 1000000 | 1.42 ops/s | [1.42 ops/s, 1.42 ops/s] | 1.42 ops/s | **8.06x slower** |
| polyfill .asyncTopStrict | async iterable | 1000000 | 1000000 | 0.997 ops/s | [0.982 ops/s, 1.01 ops/s] | 1.00 ops/s | 🟢 3.93x slower |
| polyfill .asyncTop | async iterable | 1000000 | 1000000 | 3.92 ops/s | [3.82 ops/s, 4.02 ops/s] | 3.88 ops/s | 🟩 1.00x (baseline) |
| iter-tools __asyncTakeSorted + fromAsync | async iterable | 1000000 | 1000000 | 0.460 ops/s | [0.458 ops/s, 0.461 ops/s] | 0.460 ops/s | 8.52x slower |
| Array.fromAsync + sort + slice | async iterable | 1000000 | 1000000 | 0.831 ops/s | [0.794 ops/s, 0.868 ops/s] | 0.792 ops/s | **4.72x slower** |
| polyfill .topStrict | typedarray | 1000000 | 1000000 | 1.34 ops/s | [1.34 ops/s, 1.35 ops/s] | 1.35 ops/s | 🟡 11.38x slower |
| polyfill .top | typedarray | 1000000 | 1000000 | 15.25 ops/s | [14.68 ops/s, 15.82 ops/s] | 15.65 ops/s | 🟩 1.00x (baseline) |
| iter-tools __takeSorted + toArray | typedarray | 1000000 | 1000000 | 0.980 ops/s | [0.977 ops/s, 0.982 ops/s] | 0.982 ops/s | 15.56x slower |
| toSorted + slice | typedarray | 1000000 | 1000000 | 1.99 ops/s | [1.96 ops/s, 2.02 ops/s] | 1.99 ops/s | **7.66x slower** |
