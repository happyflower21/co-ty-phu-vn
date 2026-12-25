import { QrCode, X } from 'lucide-react'
import { useState } from 'react'

/** The invite link for the camera of somebody who is sitting next to this screen. */
export default function QrButton({ link, roomCode }: { link: string; roomCode: string }) {
  const [code, setCode] = useState<{ size: number; path: string } | null>(null)
  const draw = async () => {
    // Only a few ever need it, so it is not part of the first download.
    const { encode } = await import('uqr')
    const { size, data } = encode(link, { ecc: 'M', border: 2 })
    const path = data.flatMap((row, y) => row.map((isDark, x) => (isDark ? `M${x} ${y}h1v1h-1z` : ''))).join('')
    setCode({ size, path })
  }
  return (
    <>
      <button type="button" popoverTarget="qr" className="btn flex-none px-3.5" onClick={() => draw().catch(() => setCode(null))}>
        <QrCode aria-hidden size={20} />
        Mã QR
      </button>
      <div
        id="qr"
        popover="auto"
        role="dialog"
        aria-label="Mã QR mời bạn"
        className="sheet fixed inset-0 m-auto h-fit w-[min(21rem,calc(100vw-1.5rem))] justify-items-center gap-3 px-6 py-6 text-center text-ink open:grid"
      >
        <button type="button" popoverTarget="qr" popoverTargetAction="hide" aria-label="Đóng" className="btn btn-switch justify-self-end">
          <X aria-hidden size={20} />
        </button>
        {code ? (
          <svg viewBox={`0 0 ${code.size} ${code.size}`} role="img" aria-label={`Mã QR vào phòng ${roomCode}`} className="w-full rounded-md bg-[#fffefb]" shapeRendering="crispEdges">
            <path d={code.path} fill="#2f2018" />
          </svg>
        ) : (
          <p>Chưa vẽ được mã QR. Bạn gửi mã phòng hoặc link mời nhé.</p>
        )}
        <p className="leading-snug">
          Quét bằng camera điện thoại để vào phòng <b className="font-extrabold tracking-widest">{roomCode}</b>
        </p>
      </div>
    </>
  )
}
