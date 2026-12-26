import { BookOpen, X } from 'lucide-react'
import type { ReactNode } from 'react'

const CHAPTERS: [title: string, text: ReactNode][] = [
  ['Mục tiêu', <>Là người cuối cùng chưa phá sản thì thắng. Ván có giờ (không phải <b>Sinh tồn</b>) còn thắng ngay khi gom trọn <b>3 nhóm màu</b> không có ô thế chấp, hoặc hết giờ mà nhiều tài sản nhất.</>],
  ['Tới lượt bạn', <>Đổ xúc xắc rồi đi. Đổ đôi được đổ thêm, nhưng <b>3 lần đôi liên tiếp là vào tù</b>. Đi qua Xuất Phát nhận 300k.</>],
  ['Mua đất', <>Dừng ở ô chưa có chủ thì mua được ngay, kèm nhà nhỏ hoặc biệt thự nếu đủ tiền. Không mua thì ô đó được <b>đấu giá</b>.</>],
  ['Thu tiền thuê', <>Người khác dừng ở đất của bạn phải trả tiền thuê. <b>Trọn nhóm màu</b> thì tiền thuê gấp đôi và xây được Khách sạn.</>],
  ['Mua lại', <>Dừng ở đất chưa thế chấp của người khác (trừ ga và công ty), trả tiền thuê xong mà còn đủ tiền thì mua lại được, trả <b>gấp rưỡi</b> giá đất và chi phí xây gốc. Ô đã có Khách sạn thì không ai mua lại được.</>],
  ['Giao dịch', <>Trong lượt của mình, bấm <b>Giao dịch</b> để đổi đất, tiền hoặc Giấy Thoát Tù. Mỗi lượt được ra giá tối đa 5 lần.</>],
  ['Thiếu tiền', <>Bán nhà hoặc thế chấp đất để trả nợ. Bán hết vẫn không đủ thì phá sản.</>],
  ['Trong tù', <>Đổ được đôi, nộp 100k hoặc dùng Giấy Thoát Tù để ra. Tới lượt thứ 3 thì phải nộp phạt.</>],
]

/** The rules in a minute. */
export default function GuideButton() {
  return (
    <>
      <button type="button" popoverTarget="guide" className="btn px-1 whitespace-nowrap tight:text-[15px]">
        <BookOpen aria-hidden size={20} className="flex-none tight:hidden" />
        Hướng dẫn chơi
      </button>
      <div
        id="guide"
        popover="auto"
        role="dialog"
        aria-label="Hướng dẫn chơi"
        className="sheet fixed inset-0 m-auto max-h-[calc(100dvh-1.5rem)] w-[min(38rem,calc(100vw-1.5rem))] gap-3 overflow-y-auto px-6 pt-5 pb-7 text-left text-ink open:grid sm:px-8"
      >
        <div className="flex items-center gap-3">
          <h2 className="flex-1 text-2xl font-extrabold text-brick">Hướng dẫn chơi</h2>
          <button type="button" popoverTarget="guide" popoverTargetAction="hide" aria-label="Đóng" className="btn btn-switch">
            <X aria-hidden size={20} />
          </button>
        </div>
        <dl className="grid gap-x-7 gap-y-3 sm:grid-cols-2">
          {CHAPTERS.map(([title, text]) => (
            <div key={title}>
              <dt className="font-extrabold">{title}</dt>
              <dd className="text-[15px] leading-snug">{text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </>
  )
}
