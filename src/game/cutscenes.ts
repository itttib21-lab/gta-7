import * as THREE from 'three';
import { LANDMARKS } from './constants';
import { CharacterAppearance, CharacterRig, createCharacterMesh } from './models';
import { CharacterId, CutsceneDef, CutsceneShot } from './types';
import { CityWorld } from './world';

export interface CutsceneHudSnapshot {
  active: boolean;
  chapterLabel: string;
  shotIndex: number;
  totalShots: number;
  titleCard: string;
  titleSub: string;
  speaker?: CharacterId;
  speakerName: string;
  speakerRole: string;
  subtitle: string;
  progress: number;
}

function mapCharToAppearance(id: CharacterId): CharacterAppearance {
  if (id === 'mateo' || id === 'max') return 'mateo';
  if (id === 'viki') return 'viki';
  if (id === 'danny') return 'danny';
  if (id === 'dima') return 'dima';
  if (id === 'elena') return 'elena';
  if (id === 'gromov') return 'gromov';
  if (id === 'krass') return 'boss';
  return 'police';
}

export const CUTSCENES: Record<string, CutsceneDef> = {
  intro_opening: {
    id: 'intro_opening',
    chapterLabel: 'ПРОЛОГ • САНТА-ВЕРА',
    actors: [
      { id: 'mateo', x: -58, z: 85, yaw: Math.PI * 0.85 },
      { id: 'dima', x: -55.8, z: 83.2, yaw: -Math.PI * 0.25 },
    ],
    shots: [
      {
        duration: 5.5,
        timeOfDay: 7.4,
        weather: 'clear',
        camStart: [405, 36, -65],
        camEnd: [325, 22, 24],
        lookStart: [315, 6, 0],
        lookEnd: [250, 12, 0],
        fov: 54,
        titleCard: 'VERA NOIR: САНТА-ВЕРА',
        titleSub: '«Всё продаётся. Даже твоя тень»',
        subtitle: 'Санта-Вера. Солнечный океан, золотые пляжи и миллионы в офшорных башнях — если смотреть издалека.',
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Голос за кадром',
      },
      {
        duration: 5.2,
        camStart: [115, 58, -110],
        camEnd: [52, 76, -32],
        lookStart: [0, 56, -70],
        lookEnd: [0, 68, -70],
        fov: 52,
        subtitle: 'Над городом возвышается Torre Veritas. Корпорация OmniVeritas перевела все деньги в сеть VERA-ID и купила мэрию.',
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Голос за кадром',
      },
      {
        duration: 5.2,
        camStart: [-215, 42, 130],
        camEnd: [-100, 18, 108],
        lookStart: [-275, 16, 80],
        lookEnd: [-62, 4, 82],
        fov: 56,
        titleCard: 'АКТ I: ПЫЛЬ МОРРО-СОЛ',
        titleSub: 'Утро • Гараж и фавелы',
        subtitle: 'А внизу, на склонах Морро-Сол, люди всё ещё живут на старых долгах, бензине и честном слове.',
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Голос за кадром',
      },
      {
        duration: 5.2,
        camStart: [-54.0, 2.3, 88.2],
        camEnd: [-55.2, 2.1, 86.5],
        lookStart: [-56.9, 1.45, 84.1],
        lookEnd: [-56.4, 1.45, 83.8],
        fov: 46,
        speaker: 'dima',
        speakerName: 'Дима «Гаечный»',
        speakerRole: 'Механик • Гараж Морро-Сол',
        subtitle: 'Кофе остыл, Матео. Не торопись лезть на рожон — сперва просто втянись в ритм города. На пляже в «Тропикане» нас ждёт посылка.',
      },
      {
        duration: 4.8,
        camStart: [-60.5, 2.1, 87.2],
        camEnd: [-59.0, 2.4, 88.8],
        lookStart: [-57.8, 1.5, 84.8],
        lookEnd: [-56.6, 1.4, 84.0],
        fov: 48,
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Морро-Сол',
        subtitle: 'Хорошо, Дима. Прокачусь вдоль Сол-Бич, загляну в «Вера-Март» и вернусь. Без стрельбы и без шума — пока что.',
      },
    ],
  },

  m2_intro: {
    id: 'm2_intro',
    chapterLabel: 'АКТ I • МИССИЯ 2',
    actors: [
      { id: 'mateo', x: -58, z: 85, yaw: 0.4 },
      { id: 'danny', x: -56.4, z: 87.1, yaw: -2.6 },
    ],
    shots: [
      {
        duration: 5.0,
        camStart: [-53.5, 2.5, 90.0],
        camEnd: [-55.0, 2.1, 88.8],
        lookStart: [-56.8, 1.45, 86.4],
        lookEnd: [-57.2, 1.45, 85.8],
        fov: 46,
        titleCard: 'РАБОТА НА СОЛ-БИЧ',
        titleSub: 'Встреча с Дэнни «Кэшем»',
        speaker: 'danny',
        speakerName: 'Дэнни «Кэш» Ковач',
        speakerRole: 'Экс-детектив • Теневой брокер',
        subtitle: 'Матео Дуарте, верно? Меня зовут Дэнни. Мне нужен тихий водитель — забрать купе из салона «Люкс-Моторс» и подать его к Казино Палас.',
      },
      {
        duration: 5.0,
        camStart: [165, 16, 112],
        camEnd: [148, 9, 102],
        lookStart: [140, 4, 80],
        lookEnd: [140, 3, 86],
        fov: 52,
        speaker: 'danny',
        speakerName: 'Дэнни «Кэш» Ковач',
        speakerRole: 'Теневой брокер',
        subtitle: 'Работа чистая, оплата наличными мимо VERA-ID. Правда, у клиента натянутые отношения с ребятами «Красного Прилива»...',
      },
      {
        duration: 4.5,
        camStart: [-60.5, 2.0, 86.2],
        camEnd: [-59.6, 2.2, 87.5],
        lookStart: [-57.5, 1.45, 85.5],
        lookEnd: [-56.5, 1.45, 86.9],
        fov: 46,
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Морро-Сол',
        subtitle: 'Мне нужны деньги для квартала, Дэнни. Давай ключи от заказа — с остальным разберусь на месте.',
      },
    ],
  },

  m3_intro: {
    id: 'm3_intro',
    chapterLabel: 'АКТ I • МИССИЯ 3',
    actors: [
      { id: 'viki', x: 70, z: -48, yaw: 0.1 },
      { id: 'elena', x: 72.1, z: -47.2, yaw: -1.3 },
      { id: 'mateo', x: 69.2, z: -45.5, yaw: 2.9 },
    ],
    shots: [
      {
        duration: 5.2,
        timeOfDay: 19.3,
        camStart: [88, 16, -24],
        camEnd: [74, 5.5, -39],
        lookStart: [70, 8, -72],
        lookEnd: [70, 2.2, -48],
        fov: 52,
        titleCard: 'ЦИФРОВОЙ ПРИЗРАК',
        titleSub: 'Клуб «Мираж» • Неон-Драйв',
        speaker: 'elena',
        speakerName: 'Елена Вега',
        speakerRole: 'Владелица клуба «Мираж»',
        subtitle: 'Знакомься, Матео — это Виктория Лоренц. Ещё полгода назад она проектировала ядро VERA-ID в башне OmniVeritas.',
      },
      {
        duration: 5.4,
        camStart: [72.6, 2.2, -44.2],
        camEnd: [71.2, 2.0, -45.4],
        lookStart: [70.0, 1.5, -48.0],
        lookEnd: [70.0, 1.5, -48.0],
        fov: 44,
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        speakerRole: 'Экс-архитектор OmniVeritas',
        subtitle: 'Они стёрли мой профиль и отобрали дочь, когда я нашла переводы картеля на счетах корпорации. Чтобы доказать это, мне нужен тихий скан трёх узлов связи.',
      },
      {
        duration: 4.8,
        camStart: [67.2, 2.0, -44.8],
        camEnd: [68.2, 2.3, -43.5],
        lookStart: [70.2, 1.5, -47.6],
        lookEnd: [70.5, 1.5, -47.2],
        fov: 46,
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        speakerRole: 'Хакер',
        subtitle: 'Я поеду сама — перехватывать сигнал лучше мне. Никакой пальбы: подъезжаем, ждём 5 секунд на перехват и уходим в тень.',
      },
    ],
  },

  m4_intro: {
    id: 'm4_intro',
    chapterLabel: 'АКТ II • ТЕНЬ КОРПОРАЦИИ',
    actors: [
      { id: 'mateo', x: -140, z: 158, yaw: 0.2 },
      { id: 'danny', x: -137.8, z: 159.4, yaw: -2.4 },
    ],
    shots: [
      {
        duration: 5.2,
        weather: 'rain',
        camStart: [-156, 15, 178],
        camEnd: [-143, 3.6, 164],
        lookStart: [-140, 6, 140],
        lookEnd: [-139, 1.5, 158.5],
        fov: 52,
        titleCard: 'АКТ II: ТЕНЬ КОРПОРАЦИИ',
        titleSub: 'Долг перед кварталом',
        speaker: 'danny',
        speakerName: 'Дэнни «Кэш» Ковач',
        speakerRole: 'Решала',
        subtitle: 'Спокойные дни кончились, Матео. После истории у казино картель обложил данью все лавки вокруг твоего дома.',
      },
      {
        duration: 5.0,
        camStart: [-136.5, 2.1, 161.6],
        camEnd: [-138.0, 2.0, 160.8],
        lookStart: [-140.0, 1.5, 158.0],
        lookEnd: [-139.6, 1.5, 158.2],
        fov: 45,
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Морро-Сол',
        subtitle: 'Я обещал Диме держаться тихо, но свой квартал я не сдам. Забираю ствол — вернём людям их деньги.',
      },
    ],
  },

  m5_intro: {
    id: 'm5_intro',
    chapterLabel: 'АКТ II • МИССИЯ 5',
    actors: [
      { id: 'elena', x: 70, z: -48, yaw: 0.0 },
      { id: 'mateo', x: 70.6, z: -45.6, yaw: Math.PI },
    ],
    shots: [
      {
        duration: 5.0,
        timeOfDay: 22.0,
        weather: 'clear',
        camStart: [285, 24, 20],
        camEnd: [255, 12, -35],
        lookStart: [245, 4, 50],
        lookEnd: [220, 6, -40],
        fov: 55,
        titleCard: 'НОЧНОЙ ЗАЕЗД НЕОН-ДРАЙВ',
        titleSub: 'Стрит-рейсинг за пропуска в порт',
        speaker: 'elena',
        speakerName: 'Елена Вега',
        speakerRole: 'Клуб «Мираж»',
        subtitle: 'Ночью на Сол-Бич собираются контрабандисты порта. Выиграешь их большой круг по городу — получишь коды доступа и уважение улиц.',
      },
      {
        duration: 4.5,
        camStart: [73.4, 2.2, -45.0],
        camEnd: [72.2, 2.1, -46.5],
        lookStart: [70.2, 1.45, -47.0],
        lookEnd: [70.2, 1.45, -47.0],
        fov: 46,
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Водитель',
        subtitle: 'Ночной асфальт и полные баллоны нитро — это моя стихия. Заводи мотор!',
      },
    ],
  },

  m6_intro: {
    id: 'm6_intro',
    chapterLabel: 'АКТ II • МИССИЯ 6',
    actors: [
      { id: 'viki', x: -58, z: 85, yaw: -0.4 },
      { id: 'dima', x: -56.2, z: 83.6, yaw: 2.5 },
    ],
    shots: [
      {
        duration: 5.2,
        camStart: [-95, 22, 38],
        camEnd: [-70, 9, 28],
        lookStart: [-70, 4, 8],
        lookEnd: [-70, 2, 12],
        fov: 52,
        titleCard: 'АРХИВ «ЦЕНТУРИОНА»',
        titleSub: 'Штрафстоянка ДПС • Валлор-Айленд',
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        speakerRole: 'Хакер',
        subtitle: 'Продажный командор Громов арестовал мобильный сервер с логами VERA-ID. Фургон «Гром» держат на штрафстоянке в центре.',
      },
      {
        duration: 4.8,
        camStart: [-54.2, 2.2, 86.8],
        camEnd: [-55.5, 2.1, 86.2],
        lookStart: [-57.8, 1.5, 84.8],
        lookEnd: [-57.4, 1.5, 84.5],
        fov: 45,
        speaker: 'dima',
        speakerName: 'Дима «Гаечный»',
        speakerRole: 'Гараж',
        subtitle: 'Как только вырвешь фургон — лети сразу в мою «Перекраску» рядом с гаражом! Сбросим им трекер и затрём номера.',
      },
    ],
  },

  m7_intro: {
    id: 'm7_intro',
    chapterLabel: 'АКТ II • КУЛЬМИНАЦИЯ',
    actors: [
      { id: 'danny', x: -70, z: -120, yaw: 0.0 },
      { id: 'mateo', x: -72.0, z: -119.0, yaw: 0.6 },
      { id: 'viki', x: -68.0, z: -119.0, yaw: -0.6 },
    ],
    shots: [
      {
        duration: 5.5,
        timeOfDay: 20.6,
        camStart: [-98, 22, -96],
        camEnd: [-70, 9, -102],
        lookStart: [-70, 10, -148],
        lookEnd: [-70, 7, -142],
        fov: 52,
        titleCard: 'ОГРАБЛЕНИЕ БАНКА',
        titleSub: '«Санта-Вера Федерал» • Ключ Гелиос',
        speaker: 'danny',
        speakerName: 'Дэнни «Кэш» Ковач',
        speakerRole: 'Организатор',
        subtitle: 'Внутри ячейки №01 лежит «Ключ Гелиос» — главный реестр счетов мэрии, картеля и OmniVeritas. После этой ночи назад пути не будет.',
      },
      {
        duration: 5.0,
        camStart: [-73.5, 2.2, -115.6],
        camEnd: [-66.5, 2.2, -115.6],
        lookStart: [-70, 1.5, -119.6],
        lookEnd: [-70, 1.5, -119.6],
        fov: 46,
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        speakerRole: 'Хакер',
        subtitle: 'Мне нужно ровно 25 секунд у терминала колоннады, чтобы вскрыть квантовый замок. Прикройте меня — «Центурион» прибудет мгновенно!',
      },
    ],
  },

  m8_intro: {
    id: 'm8_intro',
    chapterLabel: 'АКТ III • УРАГАН «КАССАНДРА»',
    actors: [
      { id: 'mateo', x: -58, z: 85, yaw: 0.4 },
      { id: 'dima', x: -56.2, z: 84.0, yaw: -0.6 },
      { id: 'danny', x: -59.5, z: 87.2, yaw: -2.4 },
    ],
    shots: [
      {
        duration: 5.4,
        timeOfDay: 22.8,
        weather: 'rain',
        camStart: [-48, 9, 98],
        camEnd: [-54, 2.6, 89],
        lookStart: [-58, 2, 85],
        lookEnd: [-58, 1.5, 85.5],
        fov: 50,
        titleCard: 'АКТ III: ЦЕНА ПРЕДАТЕЛЬСТВА',
        titleSub: 'Облава в Морро-Сол',
        speaker: 'danny',
        speakerName: 'Дэнни «Кэш» Ковач',
        speakerRole: 'Признание',
        subtitle: 'Прости, Матео... Люди Красса и Вэнса нашли мой старый долг и вышли на мой след. Я пытался выиграть нам время, но конвой уже едет сюда!',
      },
      {
        duration: 4.8,
        camStart: [-61.5, 2.2, 85.5],
        camEnd: [-60.2, 2.1, 86.8],
        lookStart: [-57.6, 1.5, 85.0],
        lookEnd: [-57.0, 1.5, 84.4],
        fov: 46,
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Морро-Сол',
        subtitle: 'Разберёмся с тобой позже, Дэнни! Слышишь сирены и моторы? Они окружают гараж Димы — держим оборону!',
      },
    ],
  },

  m9_intro: {
    id: 'm9_intro',
    chapterLabel: 'АКТ III • МИССИЯ 9',
    actors: [
      { id: 'viki', x: 70, z: -48, yaw: 0.1 },
      { id: 'elena', x: 72.0, z: -47.0, yaw: -1.4 },
    ],
    shots: [
      {
        duration: 5.5,
        timeOfDay: 19.6,
        weather: 'rain',
        camStart: [-30, 34, 240],
        camEnd: [65, 22, 265],
        lookStart: [10, 6, 295],
        lookEnd: [45, 8, 295],
        fov: 54,
        titleCard: 'ПЛАМЯ ПОРТА САН-ЛАЗАРО',
        titleSub: 'Перед приходом урагана «Кассандра»',
        speaker: 'elena',
        speakerName: 'Елена Вега',
        speakerRole: 'Клуб «Мираж»',
        subtitle: 'Синоптики объявили штормовое предупреждение: на город идёт супер-ураган «Кассандра». Красс спешно вывозит золото и серверы через Порт Сан-Лазаро.',
      },
      {
        duration: 4.8,
        camStart: [72.6, 2.2, -44.2],
        camEnd: [71.2, 2.1, -45.4],
        lookStart: [70.2, 1.5, -47.8],
        lookEnd: [70.2, 1.5, -47.8],
        fov: 45,
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        speakerRole: 'Хакер',
        subtitle: 'Если мы сожжём их терминал сейчас, пока спутники слепнут от шторма, Крассу некуда будет бежать. Берём АК-77 и гранаты!',
      },
    ],
  },

  m10_intro: {
    id: 'm10_intro',
    chapterLabel: 'АКТ III • ГРАНД-ФИНАЛ',
    actors: [
      { id: 'mateo', x: -58, z: 85, yaw: 0.2 },
      { id: 'viki', x: -56.0, z: 85.4, yaw: -0.4 },
      { id: 'danny', x: -60.0, z: 85.4, yaw: 0.6 },
    ],
    shots: [
      {
        duration: 5.5,
        timeOfDay: 23.4,
        weather: 'storm',
        camStart: [85, 88, -10],
        camEnd: [35, 52, -30],
        lookStart: [0, 62, -70],
        lookEnd: [0, 40, -70],
        fov: 56,
        titleCard: 'УРАГАН «КАССАНДРА»',
        titleSub: 'Финальная битва за Санта-Веру',
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        speakerRole: 'Штаб',
        subtitle: 'Шторм накрыл башню Torre Veritas! Все дроны «Центуриона» ослепли, а ключ Гелиос уже уходит в открытую сеть.',
      },
      {
        duration: 5.2,
        camStart: [120, 18, 265],
        camEnd: [108, 9, 282],
        lookStart: [LANDMARKS.docksHelipad.x, 3, LANDMARKS.docksHelipad.z],
        lookEnd: [LANDMARKS.docksHelipad.x, 3, LANDMARKS.docksHelipad.z],
        fov: 50,
        speaker: 'krass',
        speakerName: 'Виктор Красс',
        speakerRole: 'Глава Синдиката',
        subtitle: 'Думали, буря спасёт вас?! Мой броневик «Цербер V12» уже идёт к вертолёту в порту. Попробуйте остановить меня!',
      },
      {
        duration: 4.8,
        camStart: [-58, 2.3, 90.2],
        camEnd: [-58, 2.1, 88.2],
        lookStart: [-58, 1.5, 85.2],
        lookEnd: [-58, 1.5, 85.2],
        fov: 46,
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Троица Санта-Веры',
        subtitle: 'Втроём мы начали это дело, втроём и закончим. Пора вернуть городу рассвет!',
      },
    ],
  },

  epilogue_sunrise: {
    id: 'epilogue_sunrise',
    chapterLabel: 'ЭПИЛОГ • НОВАЯ САНТА-ВЕРА',
    actors: [
      { id: 'mateo', x: 306, z: 0, yaw: Math.PI / 2 },
      { id: 'viki', x: 306, z: -2.2, yaw: Math.PI / 2 },
      { id: 'danny', x: 306, z: 2.2, yaw: Math.PI / 2 },
    ],
    shots: [
      {
        duration: 5.8,
        timeOfDay: 6.4,
        weather: 'clear',
        camStart: [315, 2.5, 8],
        camEnd: [318, 4.5, -10],
        lookStart: [306, 1.5, 0],
        lookEnd: [365, 6, 0],
        fov: 50,
        titleCard: 'РАССВЕТ НАД САНТА-ВЕРОЙ',
        titleSub: 'Империя VERA-ID и Синдикат пали',
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        speakerRole: 'Эпилог',
        subtitle: 'Ураган ушёл в океан. Данные ключа Гелиос опубликованы — мэр арестован, а цифровой ошейник VERA-ID отключён.',
      },
      {
        duration: 5.8,
        timeOfDay: 7.2,
        camStart: [365, 22, 28],
        camEnd: [410, 48, -50],
        lookStart: [300, 8, 0],
        lookEnd: [120, 26, -30],
        fov: 55,
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Эпилог',
        subtitle: 'Морро-Сол выстоял. Перед нами целый город, океан и свободная жизнь — теперь правила в Санта-Вере пишем мы сами.',
      },
    ],
  },
};

export class CutsceneManager {
  public active = false;
  private current: CutsceneDef | null = null;
  private shotIdx = 0;
  private shotElapsed = 0;
  private stagedRigs: CharacterRig[] = [];
  private onCompleteCb: (() => void) | null = null;

  constructor(private scene: THREE.Scene) {}

  public play(id: string, world: CityWorld, onComplete: () => void): boolean {
    const def = CUTSCENES[id];
    if (!def || def.shots.length === 0) {
      onComplete();
      return false;
    }

    this.cleanupActors();
    this.current = def;
    this.shotIdx = 0;
    this.shotElapsed = 0;
    this.active = true;
    this.onCompleteCb = onComplete;

    // Stage 3D actors for close-up storytelling
    if (def.actors) {
      for (let i = 0; i < def.actors.length; i++) {
        const a = def.actors[i];
        const rig = createCharacterMesh(mapCharToAppearance(a.id), i + 5);
        rig.root.position.set(a.x, 0, a.z);
        rig.root.rotation.y = a.yaw;
        this.scene.add(rig.root);
        this.stagedRigs.push(rig);
      }
    }

    this.applyShotAtmosphere(def.shots[0], world);
    return true;
  }

  private applyShotAtmosphere(shot: CutsceneShot, world: CityWorld): void {
    if (shot.timeOfDay !== undefined) {
      world.setTimeOfDay(shot.timeOfDay);
    }
    if (shot.weather !== undefined) {
      world.setWeather(shot.weather);
    }
  }

  public advanceShot(world: CityWorld): void {
    if (!this.active || !this.current) return;
    this.shotIdx++;
    this.shotElapsed = 0;
    if (this.shotIdx >= this.current.shots.length) {
      this.finish();
    } else {
      this.applyShotAtmosphere(this.current.shots[this.shotIdx], world);
    }
  }

  public skip(): void {
    if (!this.active) return;
    this.finish();
  }

  private finish(): void {
    this.active = false;
    this.current = null;
    this.cleanupActors();
    const cb = this.onCompleteCb;
    this.onCompleteCb = null;
    cb?.();
  }

  private cleanupActors(): void {
    for (const r of this.stagedRigs) {
      this.scene.remove(r.root);
    }
    this.stagedRigs = [];
  }

  public update(dt: number, elapsed: number, camera: THREE.PerspectiveCamera, world: CityWorld): CutsceneHudSnapshot {
    if (!this.active || !this.current) {
      return {
        active: false,
        chapterLabel: '',
        shotIndex: 0,
        totalShots: 0,
        titleCard: '',
        titleSub: '',
        speakerName: '',
        speakerRole: '',
        subtitle: '',
        progress: 0,
      };
    }

    const shot = this.current.shots[this.shotIdx];
    this.shotElapsed += dt;

    if (this.shotElapsed >= shot.duration) {
      this.advanceShot(world);
      if (!this.active || !this.current) {
        return {
          active: false,
          chapterLabel: '',
          shotIndex: 0,
          totalShots: 0,
          titleCard: '',
          titleSub: '',
          speakerName: '',
          speakerRole: '',
          subtitle: '',
          progress: 1,
        };
      }
    }

    const activeShot = this.current.shots[this.shotIdx];
    const t = THREE.MathUtils.clamp(this.shotElapsed / Math.max(0.1, activeShot.duration), 0, 1);
    const smoothT = t * t * (3 - 2 * t);

    const cx = THREE.MathUtils.lerp(activeShot.camStart[0], activeShot.camEnd[0], smoothT);
    const cy = THREE.MathUtils.lerp(activeShot.camStart[1], activeShot.camEnd[1], smoothT);
    const cz = THREE.MathUtils.lerp(activeShot.camStart[2], activeShot.camEnd[2], smoothT);

    const lx = THREE.MathUtils.lerp(activeShot.lookStart[0], activeShot.lookEnd[0], smoothT);
    const ly = THREE.MathUtils.lerp(activeShot.lookStart[1], activeShot.lookEnd[1], smoothT);
    const lz = THREE.MathUtils.lerp(activeShot.lookStart[2], activeShot.lookEnd[2], smoothT);

    camera.position.set(cx, cy, cz);
    camera.lookAt(lx, ly, lz);
    const targetFov = activeShot.fov ?? 52;
    if (Math.abs(camera.fov - targetFov) > 0.1) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 5));
      camera.updateProjectionMatrix();
    }

    // Gentle life-like gesturing on staged 3D cutscene actors
    for (let i = 0; i < this.stagedRigs.length; i++) {
      const r = this.stagedRigs[i];
      r.head.rotation.y = Math.sin(elapsed * 1.4 + i * 2.1) * 0.14;
      r.rightArm.rotation.x = -0.15 + Math.sin(elapsed * 2.2 + i) * 0.12;
      r.leftArm.rotation.x = Math.cos(elapsed * 1.8 + i) * 0.08;
    }

    world.update(dt, elapsed, lx, lz);

    return {
      active: true,
      chapterLabel: this.current.chapterLabel ?? '',
      shotIndex: this.shotIdx + 1,
      totalShots: this.current.shots.length,
      titleCard: activeShot.titleCard ?? '',
      titleSub: activeShot.titleSub ?? '',
      speaker: activeShot.speaker,
      speakerName: activeShot.speakerName ?? '',
      speakerRole: activeShot.speakerRole ?? '',
      subtitle: activeShot.subtitle ?? '',
      progress: t,
    };
  }
}
