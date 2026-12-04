import { useRegisterSW } from 'virtual:pwa-register/react'

/** Shows a bar when a new version of the app is ready, so users reload on their own terms. */
export function PwaUpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW()

  if (!needRefresh) return null

  return (
    <div className="fixed inset-x-3 bottom-3 z-50 flex items-center justify-between gap-3 rounded-xl bg-navy px-4 py-3 text-white shadow-lg">
      <span className="text-sm">يوجد إصدار جديد من التطبيق</span>
      <div className="flex gap-2">
        <button
          className="rounded-lg bg-brand-red px-3 py-1.5 text-sm font-medium"
          onClick={() => updateServiceWorker(true)}
        >
          تحديث
        </button>
        <button className="rounded-lg px-3 py-1.5 text-sm text-navy-100" onClick={() => setNeedRefresh(false)}>
          لاحقاً
        </button>
      </div>
    </div>
  )
}
