// One line per general for the reveal announcement (src/game/announce.ts), from 三國演義 (毛宗崗本, public domain).
// ko: our own Korean translation (not taken from any published Korean translation); han: the short classical
// original when the line is a quote; src: chapter / scene. Lines without han are written from a scene the novel
// tells. docs/generals-quotes.md lists the same lines (test/announce.test.ts checks they match).

export interface GeneralQuote {
  ko: string;
  han?: string;
  src: string;
}

export const GENERAL_QUOTES: Record<string, GeneralQuote> = {
  // ancient
  caocao: { ko: '내가 천하를 저버릴지언정, 천하가 나를 저버리게 두지는 않으리라.', han: '寧教我負天下人，休教天下人負我', src: '제4회, 여백사의 집을 떠나며' },
  guanyu: { ko: '술은 따라 두시오. 곧 다녀오리다.', han: '酒且斟下，某去便來', src: '제5회, 화웅을 베러 나가며' },
  lubu: { ko: '내 화살이 저 화극의 작은 가지를 맞히면, 두 집안은 군사를 거두시오.', han: '若一箭射中戟小枝，你兩家罷兵', src: '제16회, 원문에서 화극을 쏘다' },
  zhouyu: { ko: '하늘은 주유를 낳고서, 어찌 또 제갈량을 낳았단 말인가!', han: '既生瑜，何生亮', src: '제57회, 숨을 거두며' },
  yisunsin: { ko: '신에게는 아직 열두 척의 배가 남아 있사옵니다.', han: '今臣戰船 尙有十二', src: '1597년 이순신의 장계 (명량 해전 앞, 『삼국연의』 밖)' },
  zhugeliang: { ko: '몸을 굽혀 온 힘을 다하고, 죽은 뒤에야 그치리라.', han: '鞠躬盡瘁，死而後已', src: '제97회, 후출사표' },
  // legend
  liubei: { ko: '악이 작다고 행하지 말고, 선이 작다고 하지 않는 일이 없게 하라.', han: '勿以惡小而為之，勿以善小而不為', src: '제85회, 백제성에서 남긴 유조' },
  zhangliao: { ko: '팔백 기로 십만 대군의 한복판을 뚫으리라!', src: '제67회, 소요진에서 손권의 군을 휩쓸다' },
  zhangfei: { ko: '연나라 사람 장익덕이 여기 있다! 누가 나와 죽기로 싸우겠느냐!', han: '燕人張翼德在此！誰敢來決死戰', src: '제42회, 장판교에서 호통치다' },
  sunce: { ko: '강동의 무리를 이끌고 천하와 다투는 일이라면, 그대는 나만 못하다.', han: '與天下爭衡，卿不如我', src: '제29회, 손권에게 강동을 맡기며' },
  zhaoyun: { ko: '자룡은 온몸이 담덩어리로구나!', han: '子龍一身都是膽也', src: '제71회, 한수에서 조조군을 물리치자 유비가 감탄하며' },
  machao: { ko: '마씨 아이가 죽지 않으면, 나는 묻힐 땅도 없겠구나!', han: '馬兒不死，吾無葬地矣', src: '제58회, 동관에서 조조가 탄식하며' },
  simayi: { ko: '나는 그가 살아 있을 때는 헤아려도, 죽은 뒤는 헤아리지 못하는구나.', han: '吾能料其生，不能料其死也', src: '제104회, 죽은 제갈량에게 쫓겨 달아난 뒤' },
  luxun: { ko: '바람이 일었다. 불을 놓아 칠백 리 영채를 모조리 태우라!', src: '제84회, 이릉에서 촉의 영채를 불사르다' },
  // rare
  xiahoudun: { ko: '아버지의 정기와 어머니의 피이니, 버릴 수 없다!', han: '父精母血，不可棄也', src: '제18회, 화살 박힌 눈알을 삼키며' },
  xuchu: { ko: '갑옷을 벗어 던져라. 맨몸으로 마초와 겨루리라!', src: '제59회, 웃통을 벗고 마초와 싸우다' },
  weiyan: { ko: '누가 감히 나를 죽이겠느냐!', han: '誰敢殺我', src: '제105회, 남정 성 아래에서 외치다' },
  ganning: { ko: '기병 백 명이면 족하다. 조조의 영채를 휘젓고 오리라!', src: '제68회, 백 기로 위의 영채를 기습하다' },
  dianwei: { ko: '내가 이 문을 지키는 한, 한 놈도 지나가지 못한다!', src: '제16회, 완성에서 영채 문을 홀로 지키다' },
  zhanghe: { ko: '적이 물러난다. 끝까지 쫓아라!', src: '제101회, 목문도에서 촉군을 쫓다' },
  xuhuang: { ko: '오늘은 나랏일이니, 사사로운 정으로 공을 버릴 수 없소.', han: '今日乃國家之事，某不敢以私廢公', src: '제76회, 번성에서 관우와 마주하여' },
  xiahouyuan: { ko: '정군산은 내가 지킨다. 활과 화살이면 족하다!', src: '제70~71회, 정군산을 지키다' },
  huangzhong: { ko: '내 비록 늙었으나, 두 팔은 아직 세 섬 활을 당긴다!', han: '吾雖老，兩臂尚開三石之弓', src: '제70회, 늙었다고 업신여기자' },
  taishici: { ko: '대장부가 난세에 났으면, 석 자 칼을 차고 세상에 없는 공을 세워야 하리라!', han: '大丈夫生於亂世，當帶三尺劍立不世之功', src: '제53회, 숨을 거두며' },
  yanliang: { ko: '하북의 명장 안량이 여기 있다! 누가 나를 막겠느냐!', src: '제25회, 백마에서 조조군을 꺾다' },
  gongsunzan: { ko: '백마의 기병들아, 내 뒤를 따르라!', src: '제7회, 백마 기병을 이끌고 반하에서 싸우다' },
  sunjian: { ko: '강동의 범이 앞장서 사수관으로 나아간다!', src: '제5회, 선봉이 되어 사수관을 치다' },
  lumeng: { ko: '흰 옷을 입고 장사꾼처럼 강을 건너, 형주를 취하리라.', src: '제75회, 흰 옷으로 강을 건너다' },
  lusu: { ko: '강동에 솥발처럼 버티고 서서, 천하의 틈을 기다리소서.', src: '제29회, 손권에게 계책을 올리며' },
  guojia: { ko: '원소에게는 질 까닭이 열, 공께는 이길 까닭이 열입니다.', han: '紹有十敗，公有十勝', src: '제18회, 조조에게 십승십패를 말하다' },
};
