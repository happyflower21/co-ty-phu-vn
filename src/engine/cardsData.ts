import type { Card, CardEffect, DeckKind } from './types'

const deck = (kind: DeckKind, cards: [text: string, effect: CardEffect][]): Card[] =>
  cards.map(([text, effect], i) => ({ id: `${kind}-${i + 1}`, deck: kind, text, effect }))

export const CARDS: readonly Card[] = [
  ...deck('CHANCE', [
    [
      'Ăn Tết xong, hết sạch tiền lì xì, xách ba lô lên phố làm lại từ đầu. Đi tới ô Xuất Phát.',
      { kind: 'MOVE_TO', tile: 0 },
    ],
    [
      'Sếp hứng lên bao cả phòng đi ngắm thành phố từ trên cao. Đi tới Landmark 81.',
      { kind: 'MOVE_TO', tile: 39 },
    ],
    [
      'Săn được vé máy bay 0 đồng, thuế phí tính sau. Bay thẳng tới Phú Quốc.',
      { kind: 'MOVE_TO', tile: 24 },
    ],
    [
      'Hội bạn thân hẹn đi Đà Lạt suốt ba năm, hôm nay đi thật. Đi tới Đà Lạt.',
      { kind: 'MOVE_TO', tile: 19 },
    ],
    [
      'Mẹ gọi về ăn giỗ mà quên đặt vé. Phóng ngay tới ga hoặc sân bay gần nhất.',
      { kind: 'MOVE_NEAREST', tileKind: 'STATION' },
    ],
    [
      'Hoá đơn tháng này cao gấp ba tháng trước. Tới ngay công ty điện nước gần nhất hỏi cho ra lẽ.',
      { kind: 'MOVE_NEAREST', tileKind: 'UTILITY' },
    ],
    [
      'Chị Google bảo rẽ phải, trước mặt là cái ao. Quay xe, lùi 3 ô.',
      { kind: 'MOVE_BY', steps: -3 },
    ],
    [
      'Livestream chốt đơn ầm ầm mà quên khai thuế. Vào tù ngay, không được nhận tiền qua ô Xuất Phát.',
      { kind: 'GO_TO_JAIL' },
    ],
    [
      'Ông cậu họ xa hoá ra là luật sư có tiếng. Giữ thẻ này để ra tù miễn phí một lần.',
      { kind: 'JAIL_FREE' },
    ],
    [
      'Lễ Hội! Phường mở phố đi bộ ngay trước cửa nhà bạn. Chọn 1 ô đất của mình: tiền thuê x2 trong 3 vòng.',
      { kind: 'FESTIVAL' },
    ],
    [
      'Cúp Điện! Trời 40 độ mà cả khu mất điện. Chọn 1 ô đất của đối thủ: không thu được tiền thuê trong 1 vòng.',
      { kind: 'BLACKOUT' },
    ],
    [
      'Mấy chỉ vàng cưới cất đáy tủ giờ lên giá chóng mặt. Bán chốt lời, nhận 200k.',
      { kind: 'MONEY', amount: 200 },
    ],
    [
      'Clip bạn ngã xe tự nhiên lên xu hướng, nhãn hàng dầu gió tìm tới tận nhà. Nhận 100k.',
      { kind: 'MONEY', amount: 100 },
    ],
    [
      'Tấp vào mua ly trà đá, quay ra thấy biên bản đỗ xe sai chỗ. Nộp phạt 50k.',
      { kind: 'MONEY', amount: -50 },
    ],
    [
      'Lỡ miệng hô "hôm nay tôi bao". Trả tiền nhậu cho mỗi người chơi 50k.',
      { kind: 'MONEY_EACH', amount: -50 },
    ],
    [
      'Mùa mưa tới, nhà nào cũng dột. Chống thấm hết 30k mỗi căn nhà, 100k mỗi khách sạn.',
      { kind: 'REPAIR', perHouse: 30, perHotel: 100 },
    ],
  ]),
  ...deck('FORTUNE', [
    [
      'Bà nội trúng số, chia cho đứa cháu hay gọi điện hỏi thăm nhất. Nhận 300k.',
      { kind: 'MONEY', amount: 300 },
    ],
    [
      'Lương tháng 13 về tài khoản, tạm quên hết chuyện nghỉ việc. Nhận 200k.',
      { kind: 'MONEY', amount: 200 },
    ],
    [
      'Chơi hụi 12 tháng, chủ hụi vẫn còn ở nhà. Nhận 150k.',
      { kind: 'MONEY', amount: 150 },
    ],
    [
      'Dọn nhà đón Tết, bán được cả đống ve chai với cái tủ lạnh cũ. Nhận 100k.',
      { kind: 'MONEY', amount: 100 },
    ],
    [
      'Giặt quần jean, vớt được tờ tiền còn nguyên trong túi. Nhận 50k.',
      { kind: 'MONEY', amount: 50 },
    ],
    [
      'Hôm nay sinh nhật bạn, ai cũng phải có phong bì. Mỗi người chơi tặng bạn 50k.',
      { kind: 'MONEY_EACH', amount: 50 },
    ],
    [
      'Mùa cưới, một tuần nhận bốn tấm thiệp hồng. Mừng mỗi người chơi 50k.',
      { kind: 'MONEY_EACH', amount: -50 },
    ],
    [
      'Răng khôn mọc đúng mùng Một, nha sĩ tính giá ngày Tết. Trả 150k.',
      { kind: 'MONEY', amount: -150 },
    ],
    [
      'Họp phụ huynh đầu năm, về nhà với ba tờ danh sách khoản thu. Đóng 100k.',
      { kind: 'MONEY', amount: -100 },
    ],
    [
      'Triều cường ngập tới yên, xe chết máy giữa đường. Trả tiền sửa xe 50k.',
      { kind: 'MONEY', amount: -50 },
    ],
    [
      'Phường nhắc sơn lại mặt tiền cho kịp đón đoàn kiểm tra. Trả 30k mỗi căn nhà, 100k mỗi khách sạn.',
      { kind: 'REPAIR', perHouse: 30, perHotel: 100 },
    ],
    [
      'Hát karaoke tới 2 giờ sáng, cả xóm cùng ký đơn. Vào tù ngay, không được nhận tiền qua ô Xuất Phát.',
      { kind: 'GO_TO_JAIL' },
    ],
    [
      'Cả xóm viết giấy xác nhận bạn hiền như cục đất. Giữ thẻ này để ra tù miễn phí một lần.',
      { kind: 'JAIL_FREE' },
    ],
    [
      'Lễ Hội! Đoàn làm phim chọn khu nhà bạn quay cảnh Tết, khách kéo tới nườm nượp. Chọn 1 ô đất của mình: tiền thuê x2 trong 3 vòng.',
      { kind: 'FESTIVAL' },
    ],
    [
      'Cúp Điện! Xe cẩu quẹt trúng cột điện đầu hẻm. Chọn 1 ô đất của đối thủ: không thu được tiền thuê trong 1 vòng.',
      { kind: 'BLACKOUT' },
    ],
    [
      'Thầy bói phán năm nay hợp khởi nghiệp, xem quẻ miễn phí. Đi tới ô Xuất Phát.',
      { kind: 'MOVE_TO', tile: 0 },
    ],
  ]),
]

export const cardById = (id: string): Card => CARDS.find((card) => card.id === id)!
