import type { ExternalToast } from "sonner"

type Sonner = typeof import("sonner")
type ToastMessage = Parameters<Sonner["toast"]["success"]>[0]
type ToastId = string | number
type PromiseInput<T> = Promise<T> | (() => Promise<T>)
type PromiseOptions = NonNullable<Parameters<Sonner["toast"]["promise"]>[1]>

// sonner plus its React Toaster are only fetched the first time something
// raises a toast, so pages that never use one never download them.
let loaded: Promise<Sonner["toast"] | null> | null = null

const loadToast = () => {
  loaded ??= (async () => {
    if (typeof window === "undefined") return null

    const { mountToaster } = await import("@/lib/toast-mount")

    return mountToaster()
  })().catch(() => {
    // A failed chunk load (offline, or a deploy since the page loaded) skips
    // this toast and lets the next one try again.
    loaded = null
    return null
  })

  return loaded
}

const show = (
  type: "success" | "info" | "error",
  message: ToastMessage,
  data?: ExternalToast
): ToastId => {
  void loadToast().then((toast) => toast?.[type](message, data))

  // sonner's toast id only exists once the chunk has loaded, and no caller
  // reads it, so this is only a placeholder with sonner's return type.
  return ""
}

const promise = <T>(
  promise: PromiseInput<T>,
  data?: PromiseOptions
): { unwrap: () => Promise<T> } => {
  // Start the work now and settle with it alone, so whether the toast
  // library loads never changes what the caller sees.
  const work = typeof promise === "function" ? promise() : promise
  void loadToast().then((toast) => toast?.promise(work, data))

  return { unwrap: () => work }
}

const toast = {
  success: (message: ToastMessage, data?: ExternalToast) =>
    show("success", message, data),
  info: (message: ToastMessage, data?: ExternalToast) =>
    show("info", message, data),
  error: (message: ToastMessage, data?: ExternalToast) =>
    show("error", message, data),
  promise
}

export { toast }
