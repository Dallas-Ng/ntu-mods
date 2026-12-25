/**
 * Pdf.js calls Promise.withResolvers, and its legacy build does not polyfill
 * it. Chrome before 119 and Safari before 17.4 lack it (issue #512). Import
 * this before pdf.js, on the page and in its worker, which has its own
 * globals.
 */
interface Resolvers<T> {
  promise: Promise<T>
  resolve: (value: T | PromiseLike<T>) => void
  reject: (reason?: unknown) => void
}

// TypeScript's lib does not declare it yet.
const target = Promise as { withResolvers?: <T>() => Resolvers<T> }

target.withResolvers ??= <T>() => {
  let resolve!: Resolvers<T>["resolve"]
  let reject!: Resolvers<T>["reject"]
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

export {}
