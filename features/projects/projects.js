// Dữ liệu mẫu và bảng màu biên tập cho Lưu Kỷ Niệm (Bản thân · Cặp đôi · Gia đình · Bạn thân).

export const CATEGORY_MAP = {
  all: 'Tất cả',
  solo: 'Bản thân',
  couple: 'Cặp đôi',
  family: 'Gia đình',
  friends: 'Bạn bè',
  pets: 'Thú cưng',
}

export const SHARED_SCOPES = ['couple', 'family', 'friends', 'pets']

export const PALETTES = [
  { id: 'terracotta', name: 'Cam gạch', surface: '#ff5b36', color: '#14110f' },
  { id: 'cobalt', name: 'Xanh cobalt', surface: '#1039a5', color: '#e6ff7a' },
  { id: 'saffron', name: 'Vàng nắng', surface: '#ffda36', color: '#14110f' },
  { id: 'paper', name: 'Giấy ấm', surface: '#f6f3eb', color: '#161614' },
  { id: 'blush', name: 'Hồng phấn', surface: '#ffd2e2', color: '#7d112a' },
  { id: 'forest', name: 'Xanh rừng', surface: '#114b3c', color: '#fff0a3' },
  { id: 'slate', name: 'Xanh đêm', surface: '#1b4965', color: '#fff2a9' },
]

export const IMAGES = {
  p1: './pic/1.webp',
  p2: './pic/2.webp',
  p3: './pic/3.webp',
  p4: './pic/4.webp',
  p5: './pic/5.webp',
  p6: './pic/6.webp',
  p7: './pic/7.webp',
  p8: './pic/8.webp',
  p9: './pic/9.webp',
  p10: './pic/10.webp',
  p11: './pic/11.webp',
  p12: './pic/12.webp',
  p13: './pic/13.webp',
  p14: './pic/14.webp',
  p15: './pic/15.webp',
  p16: './pic/16.webp',
  p17: './pic/17.webp',
  p18: './pic/18.webp',
  p19: './pic/19.webp',
  p20: './pic/20.webp',
  p21: './pic/21.webp',
  p22: './pic/22.webp',
  p23: './pic/23.webp',
  p24: './pic/24.webp',
  p25: './pic/25.webp',
}

export const SHARE_MODES = {
  private: 'Riêng tư',
  linked: 'Người liên kết trong ngăn',
  selected: 'Chọn người trong ngăn',
}

export const seedMembers = [
  { id: 'member-a', code: 'MA', name: 'Minh Anh', role: 'Chủ trang mẫu', accent: '#ff5b36' },
  { id: 'member-b', code: 'HN', name: 'Hoàng Nam', role: 'Người yêu', accent: '#ffd2e2' },
  { id: 'member-c', code: 'GĐ', name: 'Mẹ & Gia đình', role: 'Gia đình', accent: '#114b3c' },
  { id: 'member-d', code: 'ĐH', name: 'Hội bạn Đại học', role: 'Bạn thân', accent: '#1039a5' },
]

// Liên kết mẫu hai chiều độc lập theo từng ngăn (chỉ nạp tạm trong chế độ Xem trang mẫu):
// - Minh Anh ↔ Hoàng Nam: CHỈ liên kết trong ngăn Cặp đôi
// - Minh Anh ↔ Mẹ & Gia đình: CHỈ liên kết trong ngăn Gia đình
// - Minh Anh ↔ Hội bạn Đại học: CHỈ liên kết trong ngăn Bạn thân
// Ngăn Bản thân (solo) luôn riêng tư tuyệt đối, không bao giờ liên kết.
export const seedLinks = [
  {
    id: 'link-couple-member-a__member-b',
    scope: 'couple',
    a: 'member-a',
    b: 'member-b',
    status: 'accepted',
    requestedBy: 'member-a',
  },
  {
    id: 'link-family-member-a__member-c',
    scope: 'family',
    a: 'member-a',
    b: 'member-c',
    status: 'accepted',
    requestedBy: 'member-a',
  },
  {
    id: 'link-friends-member-a__member-d',
    scope: 'friends',
    a: 'member-a',
    b: 'member-d',
    status: 'accepted',
    requestedBy: 'member-a',
  },
]

export const seedAlbums = [
  {
    id: 'thanh-xuan',
    storyNo: 1,
    ownerId: 'member-a',
    shareMode: 'private',
    allowedMembers: [],
    allowPhotoReuse: false,
    title: 'Chuyến Đi',
    category: 'solo',
    categoryLabel: 'Bản thân',
    year: 2026,
    date: '2026-02-18',
    location: 'Hồ núi & Rừng thông sương mù',
    people: 'Minh Anh (MA)',
    mood: 'Tự do, trong trẻo',
    surface: '#114b3c',
    color: '#fff0a3',
    particleType: 'snow',
    audioMedia: {
      url: 'preset://acoustic-breeze',
      name: 'Acoustic dịu nhẹ',
      mimeType: 'audio/preset',
    },
    cover: IMAGES.p1,
    alt: 'Người lữ hành đeo balo đứng bên vách đá ngắm mặt hồ xanh ngọc và dãy núi trùng điệp.',
    lead: 'Khoác balo lên vai khi lòng cần một bầu trời rộng hơn và những con dốc phủ đầy sương sớm.',
    story:
      'Có những năm tháng mà tài sản quý nhất không nằm trên kệ sách, mà nằm trong đôi giày dính bụi đường và những buổi sáng thở ra khói trắng giữa lưng chừng núi. Mỗi lần đứng trước mặt hồ xanh ngọc hay biển mây hồng đào, mọi ồn ào trong thành phố bỗng lùi xa thật chậm.',
    detail:
      'Gom lại năm khung hình mình yêu nhất trên hành trình đi qua rừng thông mưa, tuyết trắng tĩnh lặng và chiếc xe cũ in bóng hàng cây — để nhắc bản thân đừng bao giờ ngừng tò mò với thế giới.',
    quote: 'Đi xa không phải để trốn khỏi cuộc sống, mà để nhận ra lòng mình thật ra rộng lớn đến nhường nào.',
    notes: [
      [
        'Cung đường',
        'Từ mặt hồ xanh ngọc đến sống núi đón bình minh.',
        'Nhịp thở',
        'Gió lạnh chạm vào gò má, phía trước là tầng mây nhuộm hồng cam trải dài tận chân trời.',
        'Hành trang',
        'Chỉ chiếc balo gọn nhẹ, áo khoác chống mưa và vài giai điệu acoustic êm dịu.',
      ],
      [
        'Thời tiết',
        'Sương giăng đặc giữa rừng thông rồi tuyết rơi trắng xóa.',
        'Im lặng',
        'Có những đoạn đường cả giờ đồng hồ chỉ nghe tiếng lá xào xạc và bước chân mình trên tuyết.',
        'Sắc màu',
        'Xanh rừng thẫm hòa cùng trắng sương và nắng sớm vàng nhạt.',
      ],
      [
        'Dấu vết',
        'Màu sơn xanh bạc trên chiếc xe cũ ven rừng.',
        'Ký ức',
        'Nhìn hàng thông phản chiếu qua lớp kính phủ bụi thời gian, chợt hiểu thanh xuân cũng trôi êm như thế.',
        'Gửi mình',
        'Mỗi năm hãy tự tặng cho bản thân ít nhất một chuyến đi thật xa.',
      ],
    ],
    gallery: [
      {
        src: IMAGES.p1,
        caption: '08:15 / Đứng bên vách đá ngắm mặt hồ xanh ngọc giữa núi non',
        alt: 'Người lữ hành đeo balo đứng trên mỏm đá nhìn xuống hồ núi và rặng núi xa.',
      },
      {
        src: IMAGES.p2,
        caption: '11:40 / Một mình giữa rừng thông tối đặc sương mù',
        alt: 'Người mặc áo khoác đen có mũ đứng lặng giữa rừng thông mờ sương.',
      },
      {
        src: IMAGES.p3,
        caption: '05:50 / Biển mây hồng đào trải dài trên sống núi đón bình minh',
        alt: 'Những người leo núi trên đỉnh cao nhìn ra biển mây nhuộm sắc hồng cam.',
      },
      {
        src: IMAGES.p5,
        caption: 'Chiều muộn / Đứng lặng trước cánh rừng phủ kín tuyết trắng',
        alt: 'Bóng lưng người đứng ngắm rừng thông mùa đông đầy tuyết.',
      },
      {
        src: IMAGES.p12,
        caption: 'Trên đường về / Hàng thông phản chiếu trên kính chiếc xe cổ',
        alt: 'Kính chắn gió bám bụi của chiếc xe cổ màu xanh phản chiếu trời và rừng thông.',
      },
    ],
  },
  {
    id: 'hoang-hon',
    storyNo: 2,
    ownerId: 'member-b',
    shareMode: 'linked',
    allowedMembers: [],
    allowPhotoReuse: true,
    title: 'Chuyện Tình',
    category: 'couple',
    categoryLabel: 'Cặp đôi',
    year: 2026,
    date: '2026-03-08',
    location: 'Bờ biển vàng & Phố nắng cuối chiều',
    people: 'Minh Anh (MA) & Hoàng Nam (HN)',
    mood: 'Ấm áp, dịu dàng',
    surface: '#ffd2e2',
    color: '#7d112a',
    particleType: 'petals',
    audioMedia: {
      url: 'preset://piano-morning',
      name: 'Piano buổi sáng',
      mimeType: 'audio/preset',
    },
    cover: IMAGES.p4,
    alt: 'Đôi bạn cầm ván lướt sóng sải bước cạnh nhau trên bãi cát vàng dưới ánh nắng xiên cuối ngày.',
    lead: 'Từ những bước chân trần trên bãi cát vàng đến chiều ngồi cạnh nhau lật giở từng trang tạp chí cũ.',
    story:
      'Người ta hay nhớ về những dịp kỷ niệm thật lớn, còn tụi mình lại thương nhất những buổi chiều rất đỗi bình thường: cùng ôm ván bước ra biển khi nắng nghiêng xuống vách đá, lạc vào con ngõ đá vàng rực nắng hay cười rạng rỡ bên bờ vịnh lúc thành phố vừa lên đèn.',
    detail:
      'Mỗi khi mở lại năm tấm ảnh này, vẫn ngửi thấy rõ vị mặn của gió biển, mùi cà phê thơm bên cuốn tạp chí mở dở và cái nắm tay ấm sực lúc hoàng hôn tan dần.',
    quote: 'Hoàng hôn đẹp nhất không phải lúc trời rực rỡ nhất, mà là khi có người cùng ngồi ngắm cho tới khi tắt nắng.',
    notes: [
      [
        'Biển chiều',
        'Hai bóng người in dài trên bãi cát vàng rực.',
        'Ánh sáng',
        'Tia nắng cuối ngày xuyên qua màn sương biển mỏng, nhuộm vàng cả vách đá phía xa.',
        'Cảm xúc',
        'Không cần nói quá nhiều, chỉ cần sóng vỗ đều và bước chân sóng đôi.',
      ],
      [
        'Chuyến đi',
        'Những bậc thang đá vàng và bờ vịnh lên đèn.',
        'Dừng chân',
        'Chiếc váy vàng lướt nhanh qua góc phố đá, rồi buổi tối hai đứa cười tươi bên cầu Helix lấp lánh.',
        'Lưu giữ',
        'Mỗi thành phố từng đi qua đều trở nên thân thương hơn vì có dấu chân chung.',
      ],
      [
        'Chậm lại',
        'Ly cà phê mang đi và chiếc xe đạp dựng bên sóng.',
        'Thói quen',
        'Cuối tuần ngồi cạnh nhau chia nhau đọc một cuốn tạp chí ảnh rồi dạo biển đến tận khi trời ngả tím.',
        'Hẹn ước',
        'Dù đi bao xa, mong hai đứa vẫn luôn nhẹ nhàng với nhau như chiều hôm ấy.',
      ],
    ],
    gallery: [
      {
        src: IMAGES.p4,
        caption: '16:45 / Hai đứa cùng sải bước ra biển khi nắng chiều nhuộm vàng vách đá',
        alt: 'Cặp đôi cầm ván lướt sóng đi bộ trên bãi cát vàng hướng ra biển.',
      },
      {
        src: IMAGES.p14,
        caption: '14:10 / Bậc thang đá ấm nắng và bóng dáng lướt qua con ngõ cổ',
        alt: 'Con phố đá ngập nắng với hàng cọ và người lái xe váy vàng chuyển động nhẹ.',
      },
      {
        src: IMAGES.p18,
        caption: '18:20 / Nụ cười rạng rỡ bên bờ vịnh lúc thành phố bắt đầu lên đèn',
        alt: 'Cặp đôi tươi cười chụp ảnh trước tòa nhà Marina Bay Sands và cầu Helix.',
      },
      {
        src: IMAGES.p19,
        caption: 'Chiều cà phê / Trang tạp chí mở dở và ánh nắng dịu xuyên qua tán cây',
        alt: 'Đôi tay cầm ly cà phê mang đi và cuốn tạp chí ảnh dưới nắng ấm.',
      },
      {
        src: IMAGES.p25,
        caption: '17:55 / Chiếc xe đạp dựng yên trên cát chờ mặt trời chìm xuống biển',
        alt: 'Xe đạp màu xám đậu trên bãi biển lúc hoàng hôn màu pastel êm dịu.',
      },
    ],
  },
  {
    id: 'to-am',
    storyNo: 3,
    ownerId: 'member-c',
    shareMode: 'linked',
    allowedMembers: [],
    allowPhotoReuse: true,
    title: 'Khoảnh Khắc',
    category: 'family',
    categoryLabel: 'Gia đình',
    year: 2025,
    date: '2025-11-22',
    location: 'Nhà mình & Những buổi sớm dịu dàng',
    people: 'Minh Anh & Mẹ & Gia đình',
    mood: 'Ấm cúng, hiền hòa',
    surface: '#f6f3eb',
    color: '#161614',
    particleType: 'dust',
    audioMedia: {
      url: 'preset://musicbox-dream',
      name: 'Hộp nhạc giấc mơ',
      mimeType: 'audio/preset',
    },
    cover: IMAGES.p9,
    alt: 'Người cha cười rạng rỡ công kênh đứa con nhỏ trên vai giữa khoảnh khắc sum vầy vui vẻ.',
    lead: 'Nơi có tiếng cười giòn tan trên vai cha, đôi bàn tay tần tảo và những bình yên chẳng cần gọi tên.',
    story:
      'Tổ ấm không chỉ là bốn bức tường, mà là ánh mắt hiền lành của chú chó nhỏ đợi trên triền núi, là cái vung tay reo hò khi cha cõng con lên thật cao, là đôi bàn tay sạm nắng vẫn cẩn thận gỡ từng mắt lưới mỗi sớm mai.',
    detail:
      'Cất giữ từng mảnh ghép nhỏ xíu ấy vào trang giấy ấm — từ chiếc gương vòm treo sao giấy thủ công đến bóng lá trúc dịu êm — để đi đâu xa cũng luôn nhớ mình có một nơi để quay về.',
    quote: 'Bình yên thật ra rất gần, nằm ngay trong vòng tay những người thương ta không điều kiện.',
    notes: [
      [
        'Tiếng cười',
        'Đứa nhỏ ngồi cao trên vai cha giữa đám đông.',
        'Khoảnh khắc',
        'Cả thế giới của con thu nhỏ lại thành cái nắm tay thật chặt và nụ cười rạng rỡ nhất.',
        'Trân quý',
        'Con lớn nhanh lắm, nên từng phút vui đùa thế này đều đáng giữ lại mãi.',
      ],
      [
        'Tần tảo',
        'Đôi tay rám nắng bên tấm lưới cá buổi sớm.',
        'Mộc mạc',
        'Vẻ đẹp bình dị của những người thân cả đời lặng lẽ chăm lo chẳng hề than vãn.',
        'Biết ơn',
        'Nhìn bàn tay ấy để hiểu mọi êm ấm hôm nay đều được đổi bằng biết bao yêu thương.',
      ],
      [
        'Góc nhà',
        'Ngôi sao giấy bên gương vòm và chú chó nhỏ.',
        'Chi tiết',
        'Mỗi món đồ nhỏ tự tay treo lên hay buổi dạo núi cùng bạn bốn chân đều mang hơi ấm của nhà.',
        'Lời chúc',
        'Mong cả gia đình luôn bình an, khỏe mạnh và giữ mãi sự dịu dàng này.',
      ],
    ],
    gallery: [
      {
        src: IMAGES.p9,
        caption: 'Khoảnh khắc vàng / Được cha công kênh trên vai là cao nhất thế giới',
        alt: 'Người cha hạnh phúc cõng đứa trẻ nhỏ trên vai giữa buổi hội đông vui.',
      },
      {
        src: IMAGES.p7,
        caption: 'Trên triền núi / Ánh mắt hiền lành của bạn nhỏ bốn chân luôn chờ cả nhà',
        alt: 'Chú chó golden retriever ngồi yên trên lối mòn núi mờ sương.',
      },
      {
        src: IMAGES.p15,
        caption: 'Sáng ven biển / Đôi bàn tay tần tảo gỡ từng mắt lưới còn đẫm vị mặn',
        alt: 'Cận cảnh bàn tay sạm nắng cầm tấm lưới đánh cá bên mặt biển lặng sương.',
      },
      {
        src: IMAGES.p16,
        caption: 'Góc gương nhỏ / Những ngôi sao giấy tự gấp làm căn phòng thêm ấm',
        alt: 'Bóng người cầm máy ảnh phản chiếu trong gương vòm treo sao giấy và vòng hoa.',
      },
      {
        src: IMAGES.p23,
        caption: 'Chiều vườn nhà / Chút dịu dàng xanh mát bên khóm trúc sau hiên',
        alt: 'Chân dung cô gái trẻ nhẹ nhàng nâng chiếc lá trúc trước nền trúc xanh thẫm.',
      },
    ],
  },
  {
    id: 'hoai-niem',
    storyNo: 4,
    ownerId: 'member-a',
    shareMode: 'private',
    allowedMembers: [],
    allowPhotoReuse: false,
    title: 'Hoài Niệm',
    category: 'solo',
    categoryLabel: 'Bản thân',
    year: 2025,
    date: '2025-10-14',
    location: 'Phòng ảnh cũ & Quán đèn vàng',
    people: 'Minh Anh (MA)',
    mood: 'Hoài cổ, lắng đọng',
    surface: '#ff5b36',
    color: '#14110f',
    particleType: 'leaves',
    audioMedia: {
      url: 'preset://lofi-rain',
      name: 'Lofi chiều mưa',
      mimeType: 'audio/preset',
    },
    cover: IMAGES.p10,
    alt: 'Đôi tay nâng niu chiếc máy ảnh phim bạc cổ điển bọc bao da nâu giữa ánh nắng ấm.',
    lead: 'Giữ lại tiếng màn trập khô giòn, sắc đỏ son trên mái ngói cũ và những ánh đèn chưa từng tắt.',
    story:
      'Có những buổi chiều mưa chỉ muốn bỏ điện thoại sang một bên, cầm chiếc máy ảnh phim cũ bọc bao da nâu, gọi một ly trà nóng trên bàn gỗ rồi để mặc ký ức dẫn đường. Mọi thứ xưa cũ đều mang một vẻ đẹp chậm rãi mà thời đại vội vã chẳng sao bắt chước được.',
    detail:
      'Từ bàn bi-a đỏ trong quán gỗ miền viễn tây, chiếc điện thoại bàn đỏ bên lịch giấy, góc mái chùa son đỏ giữa trời xanh đến hàng đèn tròn vàng ấm quầy pha chế — tất cả như năm thước phim 35mm vừa tráng xong.',
    quote: 'Kỷ niệm đẹp giống như một cuộn phim cũ: càng chậm rãi nhìn lại, màu sắc càng trở nên sâu đậm.',
    notes: [
      [
        'Máy phim',
        'Chiếc máy bạc nhỏ trong lớp bao da nâu sờn.',
        'Nhịp điệu',
        'Mỗi cuộn chỉ có ba mươi sáu kiểu ảnh, nên trước khi bấm máy lúc nào cũng học cách quan sát kỹ hơn.',
        'Cảm giác',
        'Tiếng lên phim lách cách mang lại sự bình tĩnh đến kỳ lạ.',
      ],
      [
        'Đồ vật cũ',
        'Điện thoại bàn đỏ và góc quán gỗ trầm.',
        'Hoài niệm',
        'Ly trà hổ phách, tờ lịch treo tường và ánh đèn rọi xuống mặt bàn bi-a đỏ gợi nhớ bao câu chuyện thập niên trước.',
        'Bảng màu',
        'Đỏ gạch, nâu gỗ ấm và vàng hổ phách hòa quyện đầy chất điện ảnh.',
      ],
      [
        'Đêm lắng',
        'Mái chùa son đỏ và hàng đèn tròn vàng rực.',
        'Đối lập',
        'Ban ngày ngẩng nhìn từng đường chạm trổ dưới trời xanh thẳm, tối về ngồi ngắm ánh đèn tròn phản chiếu lấp lánh.',
        'Ý nghĩa',
        'Lưu giữ những điều không ồn ào nhưng bền bỉ đi qua năm tháng.',
      ],
    ],
    gallery: [
      {
        src: IMAGES.p10,
        caption: 'Cuộn phim 35mm / Đôi tay nâng niu chiếc máy ảnh bạc gắn bao da nâu',
        alt: 'Bàn tay cầm chiếc máy ảnh phim cổ điển dưới ánh nắng dịu.',
      },
      {
        src: IMAGES.p6,
        caption: 'Tối quán gỗ / Bàn bi-a đỏ sẫm và dáng người đội mũ cao bồi trầm tư',
        alt: 'Bên trong quán bar phong cách cổ điển với bàn bi-a đỏ và ánh đèn ấm.',
      },
      {
        src: IMAGES.p11,
        caption: 'Góc bàn cũ / Điện thoại bàn đỏ, ly trà hổ phách và tờ lịch năm mới',
        alt: 'Tĩnh vật trên bàn gồm điện thoại bàn đỏ, lịch treo tường 2027 và cốc trà.',
      },
      {
        src: IMAGES.p13,
        caption: 'Ngẩng nhìn / Góc mái chùa đỏ son viền vàng nổi bật trên nền trời xanh',
        alt: 'Mái ngói chùa truyền thống màu đỏ son và vàng hướng lên bầu trời xanh.',
      },
      {
        src: IMAGES.p22,
        caption: 'Khuya muộn / Hàng đèn tròn vàng ấm bên quầy pha chế lấp lánh',
        alt: 'Người pha chế đứng dưới dãy đèn tròn sáng ấm và kệ chai ánh đồng.',
      },
    ],
  },
  {
    id: 'dem-nhac',
    storyNo: 5,
    ownerId: 'member-d',
    shareMode: 'linked',
    allowedMembers: [],
    allowPhotoReuse: true,
    title: 'Rực Rỡ',
    category: 'friends',
    categoryLabel: 'Bạn thân',
    year: 2026,
    date: '2026-03-21',
    location: 'Sân khấu đêm & Sân thượng thành phố',
    people: 'Minh Anh & Hội bạn Đại học',
    mood: 'Sôi nổi, rực rỡ',
    surface: '#1039a5',
    color: '#e6ff7a',
    particleType: 'fireflies',
    audioMedia: {
      url: 'preset://ambient-warm',
      name: 'Hòa âm ấm áp',
      mimeType: 'audio/preset',
    },
    cover: IMAGES.p8,
    alt: 'Đám đông khán giả giơ cao tay và điện thoại hướng về sân khấu rực ánh đèn trắng mờ khói.',
    lead: 'Giơ cao tay giữa biển ánh sáng đêm nhạc, cười hết cỡ trên sân thượng và nhớ mãi những đứa bạn đi cùng mình suốt tuổi trẻ.',
    story:
      'Có những buổi tối mà nhịp tim hòa cùng tiếng trống sân khấu, ai nấy đều hát lạc giọng rồi nhìn nhau cười ngặt nghẽo. Sau ánh đèn rực rỡ ấy là những tấm selfie dán đầy sticker lấp lánh, buổi chiều đứng trên sân thượng nhìn thành phố tan tầm và cả những giờ đeo tai nghe ngồi học bên nhau.',
    detail:
      'Tình bạn đẹp nhất là khi cùng nhau ồn ào được giữa đêm nhạc đông người, mà cũng yên tĩnh được cạnh nhau trong một góc quán nắng chiều chẳng cần mở lời.',
    quote: 'Tuổi trẻ rồi sẽ trôi qua, nhưng những giai điệu ta từng hát cùng bạn thân sẽ còn vang mãi.',
    notes: [
      [
        'Đêm nhạc',
        'Rừng cánh tay giơ cao dưới luồng sáng trắng.',
        'Khoảnh khắc',
        'Khi khúc điệp khúc quen thuộc vang lên, cả nghìn người bỗng trở thành một gia đình lớn.',
        'Dư âm',
        'Về tới nhà tai vẫn còn ngân vang giai điệu và tiếng cười khàn giọng của cả nhóm.',
      ],
      [
        'Gần gũi',
        'Hai khuôn mặt dán đầy sao màu và nụ cười giòn tan.',
        'Tinh nghịch',
        'Chẳng cần chỉnh sửa cầu kỳ, chỉ cần ngồi sát lại gần ống kính là đã thấy trọn năng lượng tuổi đôi mươi.',
        'Đời thường',
        'Đi qua góc phố chợ tấp nập hay đứng đón hoàng hôn trên sân thượng đều có câu chuyện riêng để kể.',
      ],
      [
        'Đồng hành',
        'Chiếc tai nghe đỏ giữa góc quán yên nắng.',
        'Cân bằng',
        'Không chỉ lúc vui mới gọi tên nhau — những chiều chạy deadline yên lặng cạnh nhau cũng ấm áp chẳng kém.',
        'Hẹn tiếp',
        'Lưu giữ riêng trong ngăn Bạn thân để cuối năm mở lại cười cùng nhau.',
      ],
    ],
    gallery: [
      {
        src: IMAGES.p8,
        caption: '21:15 / Cả biển tay giơ cao hòa theo ánh đèn và tiếng hát trên sân khấu',
        alt: 'Khán giả đêm nhạc giơ tay trước ánh đèn sân khấu trắng rực và làn khói.',
      },
      {
        src: IMAGES.p17,
        caption: '17:35 / Đứng trên sân thượng đón nắng vàng rực buông khắp mái nhà phố',
        alt: 'Bóng lưng người bạn trẻ đứng ngắm hoàng hôn thành phố từ sân thượng.',
      },
      {
        src: IMAGES.p20,
        caption: '22:05 / Tấm selfie dán đầy sticker ngôi sao và nụ cười không thể giấu',
        alt: 'Hai cô bạn thân cười tít mắt với sticker lấp lánh trên khuôn mặt.',
      },
      {
        src: IMAGES.p21,
        caption: 'Góc phố / Sắc màu rực rỡ và nhịp sống đầy năng lượng trên chuyến dạo chợ',
        alt: 'Chân dung người thợ phố chợ có bộ râu cam nổi bật đẩy xe hàng màu xanh.',
      },
      {
        src: IMAGES.p24,
        caption: 'Chiều yên / Đeo tai nghe đỏ nghe lại danh sách nhạc đêm qua bên góc bàn gỗ',
        alt: 'Bóng lưng người bạn đeo tai nghe đỏ ngồi học tại bàn gỗ ngập nắng.',
      },
    ],
  },
]

export const seedGuestbook = [
  {
    id: 'gb-1',
    sender: 'Mẹ & Gia đình',
    relation: 'Gia đình',
    message:
      'Nhìn lại tấm ảnh cha công kênh con và đôi bàn tay ven biển thấy ấm lòng quá. Mong cả nhà mình lúc nào cũng giữ mãi sự bình yên này.',
    stamp: 1,
    dateLabel: '14/02/2026',
    createdAt: Date.now() - 86400000 * 12,
  },
  {
    id: 'gb-2',
    sender: 'Hoàng Nam',
    relation: 'Người thương',
    message:
      'Cảm ơn Minh Anh đã gom đủ nắng chiều biển và những chuyến đi của hai đứa vào cuốn tạp chí thật đẹp. Hẹn hoàng hôn tiếp theo nhé!',
    stamp: 0,
    dateLabel: '25/01/2026',
    createdAt: Date.now() - 86400000 * 24,
  },
  {
    id: 'gb-3',
    sender: 'Hội bạn Đại học',
    relation: 'Bạn thân',
    message:
      'Đêm nhạc hôm đó đúng là cháy hết mình! Hẹn cuối năm cả nhóm lại kiếm thêm một concert nữa rồi dán đầy sticker lên mặt nhé.',
    stamp: 2,
    dateLabel: '12/01/2026',
    createdAt: Date.now() - 86400000 * 31,
  },
  {
    id: 'gb-4',
    sender: 'Minh Anh',
    relation: 'Gửi tương lai',
    message:
      'Dù năm tháng có trôi nhanh tới đâu, đừng quên xách balo đi ngắm mây, chụp phim chậm rãi và luôn quay về với tổ ấm.',
    stamp: 3,
    dateLabel: '01/01/2026',
    createdAt: Date.now() - 86400000 * 40,
  },
]

// Các tấm ảnh nhanh cho xấp ảnh "Khoảnh khắc nhỏ" trên trang chủ.
export const quickCards = [
  [IMAGES.p3, 'Biển mây bình minh', 'Đứng trên sống núi lặng ngắm tầng mây nhuộm sắc hồng cam đầu ngày.'],
  [IMAGES.p18, 'Hoàng hôn bên vịnh', 'Nụ cười rạng rỡ cùng người thương khi thành phố vừa kịp lên đèn.'],
  [IMAGES.p9, 'Vai cha rộng lớn', 'Khoảnh khắc giòn tan tiếng cười đáng trân quý nhất của cả tổ ấm.'],
  [IMAGES.p20, 'Tình bạn rực rỡ', 'Những tấm ảnh không cần tạo dáng, chỉ cần đầy ắp sao màu và niềm vui.'],
]

export function init(context) {
  if (context?.storage?.configureSeeds) {
    context.storage.configureSeeds({
      members: [],
      links: [],
      albums: seedAlbums,
      guestbook: seedGuestbook,
      sharedScopes: SHARED_SCOPES,
    })
  }
  return { CATEGORY_MAP, SHARED_SCOPES, PALETTES, IMAGES, SHARE_MODES, seedMembers, seedLinks, seedAlbums, seedGuestbook, quickCards }
}
