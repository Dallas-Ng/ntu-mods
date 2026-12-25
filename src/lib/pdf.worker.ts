// The polyfill must run before pdf.js, so keep this import order.
import "@/lib/promise-with-resolvers"
import "pdfjs-dist/legacy/build/pdf.worker.min.mjs"
