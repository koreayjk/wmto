// 사진 모음: public/images/photos/NN.jpg(1800px)와 NN-sm.jpg(720px). 번호만 바꿔 쓰면 됩니다.
const ALT: Record<number, [string, string]> = {
  1: ["회의 테이블에서 서류를 놓고 상담하는 사업가들", "Business people consulting around a meeting table"],
  2: ["소파에 둘러앉아 이야기를 나누는 사업가들", "Business owners talking together in a circle"],
  3: ["모임에서 앞에 서서 이야기하는 여성", "A woman speaking to the group at a gathering"],
  4: ["밝은 얼굴로 박수 치는 참석자들", "Attendees applauding with bright faces"],
  5: ["함께 박수 치며 환영하는 참석자들", "Attendees clapping together"],
  6: ["성경을 펴 놓고 손을 모아 십자가를 함께 잡은 사람들", "Hands joined around a wooden cross over open Bibles"],
  7: ["둥글게 앉아 모임을 이끄는 여성", "A woman leading a circle gathering"],
  8: ["위에서 본 회의 테이블과 악수하는 사업가들", "Aerial view of a meeting table and a handshake"],
  9: ["성경을 펴 놓고 대화하는 손", "Hands in conversation over an open Bible"],
  10: ["성경과 촛불을 놓고 둘러앉아 기도하는 사람들", "People praying around a table with Bibles"],
  11: ["둘러앉아 손을 맞잡고 기도하는 모임", "A prayer circle seen from above"],
  12: ["테이블 위에서 손을 모아 기도하는 사람들", "Hands clasped in prayer on a table"],
  13: ["성경을 앞에 두고 손을 잡고 기도하는 모임", "Praying hand in hand with Bibles on the table"],
  14: ["함께 성경을 읽는 사람들", "People reading together"],
  15: ["모임에서 발표하는 여성", "A woman presenting at a gathering"],
  16: ["책을 펴 놓고 웃으며 이야기하는 모임", "A group chatting warmly over open books"],
  17: ["큰 테이블에 둘러앉은 모임을 위에서 본 모습", "Aerial view of a large group around a table"],
  18: ["카페 테이블에 둘러앉아 웃으며 이야기하는 사업가들", "Business owners laughing around a cafe table"],
  19: ["성경 위에서 손을 맞잡고 기도하는 모습", "Praying with joined hands over a Bible"],
  20: ["둥근 테이블에서 함께 상담하는 사업가들", "Business owners consulting at a round table"],
  21: ["교류 시간에 서서 이야기를 나누는 참석자들", "Attendees networking during a reception"],
  22: ["자료를 보며 발표하는 남성", "A man presenting data to colleagues"],
  23: ["테이블에 둘러앉아 의논하는 사업가들", "Business people discussing at a table"],
  24: ["차트를 보여 주며 발표하는 사업가", "A businessman presenting charts"],
  25: ["사무실 테이블에서 함께 회의하는 팀", "A team meeting at an office table"],
  26: ["모임에서 함께 박수 치는 사람들", "People applauding at a meeting"],
  27: ["발표하는 여성과 귀 기울이는 참석자들", "A woman presenting to attentive attendees"],
  28: ["커피를 들고 함께 자료를 보는 사람들", "People looking at notes together over coffee"],
  29: ["동료들 앞에서 이야기를 나누는 사업가", "A business owner sharing with colleagues"],
  30: ["긴 테이블에 둘러앉아 회의하는 사업가들", "Business owners meeting at a long table"],
  31: ["위에서 본 긴 테이블 회의", "Aerial view of a long meeting table"],
  32: ["웃으며 박수 치는 참석자들", "Smiling attendees applauding"],
  33: ["테이블에 둘러앉아 의견을 나누는 모임", "A group sharing ideas around a table"],
  34: ["발표를 듣고 박수 치는 참석자들", "Attendees applauding a presentation"],
  35: ["커피를 마시며 이야기하는 사업가들", "Business owners chatting over coffee"],
  36: ["바닥에 둘러앉아 의견을 나누는 사람들", "People sharing ideas sitting in a circle"],
  37: ["발표하는 여성", "A woman giving a presentation"],
  38: ["발표 후 박수 치는 참석자들", "Attendees applauding after a talk"],
  39: ["강연을 듣는 참석자들", "Attendees listening to a talk"],
  40: ["웃으며 대화하는 사업가", "A smiling business owner in conversation"],
  41: ["모임에서 환하게 박수 치는 사람들", "People clapping brightly at a gathering"],
  42: ["모임에서 웃으며 박수 치는 사람들", "People smiling and clapping at a gathering"],
  43: ["밝은 곳에서 박수 치는 참석자들", "Attendees applauding in a bright room"],
  44: ["환하게 웃으며 박수 치는 사업가들", "Business owners smiling and applauding"],
};
const pad = (n: number) => String(n).padStart(2, "0");

export type Pic = { src: string; sm: string; alt: string };
/** 번호로 사진 정보를 가져옵니다. en 이면 영어 설명. */
export function pic(n: number, en = false): Pic {
  const a = ALT[n] ?? ["", ""];
  return { src: `/images/photos/${pad(n)}.jpg`, sm: `/images/photos/${pad(n)}-sm.jpg`, alt: en ? a[1] : a[0] };
}
