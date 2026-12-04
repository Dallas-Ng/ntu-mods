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
  })()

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
  const shown = loadToast().then((toast) => {
    if (!toast) return Promise.reject(new Error("No document to toast in"))
    return toast.promise(promise, data)
  })

  return { unwrap: () => shown.then((result) => result.unwrap()) }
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
