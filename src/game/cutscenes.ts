import * as THREE from 'three';
import { LANDMARKS } from './constants';
import {
  CharacterAppearance,
  CharacterRig,
  createCharacterMesh,
  createVehicleMesh,
  IdlePose,
  VehicleRig,
} from './models';
import { CharacterId, CutsceneActorCue, CutsceneDef, CutsceneShot } from './types';
import { normalizeAngle } from './vehicles';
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
      { id: 'mateo', x: -58.8, z: 86.2, yaw: Math.PI * 0.72, defaultPose: 'lean_cool' },
      { id: 'dima', x: -55.8, z: 83.4, yaw: -Math.PI * 0.25, defaultPose: 'cross_arms' },
    ],
    cars: [
      { type: 'sports', color: 0xff2a6d, startX: -53.8, startZ: 80.5, yaw: 0.35, headlights: true },
      { type: 'sedan', color: 0x3b82f6, startX: -48, startZ: 93, endX: -24, endZ: 93, yaw: Math.PI / 2, headlights: true },
    ],
    shots: [
      {
        duration: 6.4,
        timeOfDay: 7.4,
        weather: 'clear',
        camStart: [405, 34, -60],
        camEnd: [322, 20, 22],
        lookStart: [315, 6, 0],
        lookEnd: [250, 10, 0],
        fov: 54,
        titleCard: 'VERA NOIR: САНТА-ВЕРА',
        titleSub: '«Спокойный океан. Шумные улицы»',
        subtitle: 'Санта-Вера просыпается рано. Золотой пляж Сол-Бич, пальмы, тёплый бриз — со стороны кажется, что здесь нет ни одной заботы.',
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Голос за кадром',
      },
      {
        duration: 6.0,
        camStart: [112, 46, -108],
        camEnd: [52, 58, -34],
        lookStart: [0, 40, -70],
        lookEnd: [0, 48, -70],
        fov: 52,
        subtitle: 'Но у города две стороны. Вверху — стеклянные офисы, дорогие курорты и мэрия, где всё давно поделено между большими семьями.',
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Голос за кадром',
      },
      {
        duration: 6.0,
        camStart: [-198, 36, 128],
        camEnd: [-92, 14, 106],
        lookStart: [-240, 14, 80],
        lookEnd: [-58, 3, 84],
        fov: 56,
        titleCard: 'АКТ I: ПЫЛЬ МОРРО-СОЛ',
        titleSub: 'Обычное утро • Старый гараж',
        subtitle: 'А здесь, в Морро-Сол, живут простые механики, водители и лавочники. Каждый держится за свой угол и пытается не влезть в долги.',
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Голос за кадром',
        actorCues: {
          mateo: { walkTo: [-57.6, 85.0], pose: 'idle' },
          dima: { pose: 'wave', lookAt: 'mateo' },
        },
      },
      {
        duration: 6.2,
        camStart: [-53.4, 2.2, 87.8],
        camEnd: [-54.8, 2.0, 86.2],
        lookStart: [-56.2, 1.48, 83.8],
        lookEnd: [-56.0, 1.48, 83.6],
        fov: 44,
        speaker: 'dima',
        speakerName: 'Дима «Гаечный»',
        speakerRole: 'Механик • Гараж Морро-Сол',
        subtitle: 'Утро доброе, Матео. Не спеши рваться в большие дела — сначала втянись в ритм. Прокатись спокойно к пляжу, забери деталь у «Тропиканы».',
        actorCues: {
          dima: { pose: 'talk_emphatic', lookAt: 'mateo' },
          mateo: { walkTo: [-57.5, 84.8], pose: 'cross_arms', lookAt: 'dima' },
        },
      },
      {
        duration: 5.8,
        camStart: [-60.4, 2.05, 86.6],
        camEnd: [-59.0, 2.25, 88.2],
        lookStart: [-57.5, 1.5, 84.8],
        lookEnd: [-56.3, 1.45, 83.8],
        fov: 46,
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Морро-Сол',
        subtitle: 'Договорились, Дима. Прокачусь вдоль Сол-Бич, заскочу в «Вера-Март» и вернусь в мастерскую. Без стрельбы и без спешки.',
        actorCues: {
          mateo: { pose: 'nod_agree', lookAt: 'dima' },
          dima: { pose: 'point', lookAt: 'mateo' },
        },
      },
    ],
  },

  m2_intro: {
    id: 'm2_intro',
    chapterLabel: 'АКТ I • МИССИЯ 2',
    actors: [
      { id: 'mateo', x: -58.2, z: 85.0, yaw: 0.4, defaultPose: 'lean_cool' },
      { id: 'danny', x: -55.4, z: 88.6, yaw: -2.6, defaultPose: 'phone_call' },
    ],
    cars: [
      { type: 'sports', color: 0x05d9e8, startX: 140, startZ: 80, yaw: 0, headlights: true },
      { type: 'sedan', color: 0x1e293b, startX: -54.5, startZ: 89.8, yaw: -Math.PI / 2, headlights: false },
    ],
    shots: [
      {
        duration: 6.0,
        camStart: [-52.8, 2.4, 90.4],
        camEnd: [-54.8, 2.05, 88.6],
        lookStart: [-56.5, 1.48, 86.6],
        lookEnd: [-57.0, 1.48, 85.8],
        fov: 45,
        titleCard: 'РАБОТА НА СОЛ-БИЧ',
        titleSub: 'Встреча с Дэнни «Кэшем»',
        speaker: 'danny',
        speakerName: 'Дэнни «Кэш» Ковач',
        speakerRole: 'Бывший детектив • Брокер',
        subtitle: 'Матео Дуарте? Дима сказал, ты умеешь водить без лишней суеты. Есть простой и честный заказ — перегнать купе из «Люкс-Моторс» к казино.',
        actorCues: {
          danny: { walkTo: [-56.4, 87.0], pose: 'talk_emphatic', lookAt: 'mateo' },
          mateo: { pose: 'cross_arms', lookAt: 'danny' },
        },
      },
      {
        duration: 5.8,
        camStart: [162, 13, 108],
        camEnd: [146, 6.5, 96],
        lookStart: [140, 2.5, 80],
        lookEnd: [140, 1.8, 80],
        fov: 50,
        speaker: 'danny',
        speakerName: 'Дэнни «Кэш» Ковач',
        speakerRole: 'Брокер Сол-Бич',
        subtitle: 'Машина уже ждёт на стоянке салона. Оплата наличными — хватит закрыть аренду гаража. Единственное: на заказчика точат зуб коллекторы.',
        actorCues: {
          danny: { pose: 'point', lookAt: 'mateo' },
          mateo: { pose: 'nod_agree', lookAt: 'danny' },
        },
      },
      {
        duration: 5.2,
        camStart: [-60.5, 2.0, 86.2],
        camEnd: [-59.4, 2.2, 87.6],
        lookStart: [-57.6, 1.48, 85.5],
        lookEnd: [-56.6, 1.48, 86.8],
        fov: 45,
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Морро-Сол',
        subtitle: 'Спокойно доставлю в целости и сохранности. А если кто-то захочет помешать — решим вопрос на месте.',
        actorCues: {
          mateo: { pose: 'talk_emphatic', lookAt: 'danny' },
          danny: { pose: 'nod_agree', lookAt: 'mateo' },
        },
      },
    ],
  },

  m3_intro: {
    id: 'm3_intro',
    chapterLabel: 'АКТ I • МИССИЯ 3',
    actors: [
      { id: 'viki', x: 70.0, z: -48.2, yaw: 0.1, defaultPose: 'cross_arms' },
      { id: 'elena', x: 72.1, z: -47.2, yaw: -1.3, defaultPose: 'lean_cool' },
      { id: 'mateo', x: 68.4, z: -44.2, yaw: 2.9, defaultPose: 'idle' },
    ],
    cars: [
      { type: 'sedan', color: 0x6366f1, startX: 70.0, startZ: -38.5, yaw: -Math.PI / 2, headlights: true },
    ],
    shots: [
      {
        duration: 6.0,
        timeOfDay: 19.3,
        camStart: [86, 13, -26],
        camEnd: [74, 4.6, -40],
        lookStart: [70, 6, -68],
        lookEnd: [70.4, 1.8, -47.2],
        fov: 50,
        titleCard: 'ЧЁРНАЯ БУХГАЛТЕРИЯ',
        titleSub: 'Клуб «Мираж» • Тихий вечер на Неон-Драйв',
        speaker: 'elena',
        speakerName: 'Елена Вега',
        speakerRole: 'Владелица клуба «Мираж»',
        subtitle: 'Проходи, Матео. Знакомься — это Виктория Лоренц. Она вела финансовый аудит в центре, пока не наткнулась на грязные счета.',
        actorCues: {
          elena: { pose: 'point', lookAt: 'viki' },
          mateo: { walkTo: [69.2, -45.6], lookAt: 'viki' },
          viki: { pose: 'nod_agree', lookAt: 'mateo' },
        },
      },
      {
        duration: 6.2,
        camStart: [72.6, 2.15, -44.2],
        camEnd: [71.1, 1.98, -45.5],
        lookStart: [70.0, 1.5, -48.0],
        lookEnd: [70.0, 1.5, -48.0],
        fov: 43,
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        speakerRole: 'Бывший аудитор • Аналитик',
        subtitle: 'Меня уволили за один день, когда я узнала, кто крышует кассы в центре. Мне нужно спокойно объехать три точки и переписать номера фургонов и ведомостей.',
        actorCues: {
          viki: { pose: 'talk_emphatic', lookAt: 'mateo' },
          elena: { pose: 'cross_arms', lookAt: 'viki' },
          mateo: { pose: 'nod_agree', lookAt: 'viki' },
        },
      },
      {
        duration: 5.4,
        camStart: [67.0, 2.0, -44.8],
        camEnd: [68.2, 2.2, -43.6],
        lookStart: [70.1, 1.5, -47.6],
        lookEnd: [70.4, 1.5, -47.2],
        fov: 45,
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        speakerRole: 'Разведка',
        subtitle: 'Поеду сама на обычном седане — так меньше внимания. Никаких перестрелок: подъехать, спокойно осмотреть место 5 секунд и ехать дальше.',
        actorCues: {
          viki: { pose: 'point', lookAt: 'elena' },
          elena: { pose: 'nod_agree', lookAt: 'viki' },
          mateo: { pose: 'lean_cool', lookAt: 'viki' },
        },
      },
    ],
  },

  m4_intro: {
    id: 'm4_intro',
    chapterLabel: 'АКТ II • ТЕНЬ НА УЛИЦАХ',
    actors: [
      { id: 'mateo', x: -140.0, z: 158.0, yaw: 0.2, defaultPose: 'cross_arms' },
      { id: 'danny', x: -136.8, z: 161.2, yaw: -2.4, defaultPose: 'phone_call' },
    ],
    cars: [
      { type: 'suv', color: 0x1e293b, startX: -133.5, startZ: 162.0, yaw: -1.4, headlights: true },
    ],
    shots: [
      {
        duration: 6.0,
        weather: 'rain',
        camStart: [-154, 12, 176],
        camEnd: [-143, 3.0, 163.5],
        lookStart: [-139, 4.5, 150],
        lookEnd: [-139, 1.5, 158.5],
        fov: 50,
        titleCard: 'АКТ II: ДОЛГ ПЕРЕД КВАРТАЛОМ',
        titleSub: 'Дождливый вечер в Морро-Сол',
        speaker: 'danny',
        speakerName: 'Дэнни «Кэш» Ковач',
        speakerRole: 'Брокер',
        subtitle: 'Плохие новости, Матео. Пока мы тихо работали, люди «Красного Прилива» прошлись по твоему кварталу и собрали дань с мелких лавок.',
        actorCues: {
          danny: { walkTo: [-137.9, 159.3], pose: 'talk_emphatic', lookAt: 'mateo' },
          mateo: { pose: 'cross_arms', lookAt: 'danny' },
        },
      },
      {
        duration: 5.6,
        camStart: [-136.4, 2.08, 161.4],
        camEnd: [-137.8, 1.98, 160.6],
        lookStart: [-140.0, 1.5, 158.0],
        lookEnd: [-139.6, 1.5, 158.2],
        fov: 44,
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Морро-Сол',
        subtitle: 'Лавочников я в обиду не дам. Где они держат кассу? Заберём сумки и вернём людям их деньги.',
        actorCues: {
          mateo: { pose: 'aim_standoff', weapon: 'pistol', lookAt: 'danny' },
          danny: { pose: 'nod_agree', lookAt: 'mateo' },
        },
      },
    ],
  },

  m5_intro: {
    id: 'm5_intro',
    chapterLabel: 'АКТ II • МИССИЯ 5',
    actors: [
      { id: 'elena', x: 70.0, z: -48.0, yaw: 0.0, defaultPose: 'lean_cool' },
      { id: 'mateo', x: 70.6, z: -45.4, yaw: Math.PI, defaultPose: 'cross_arms' },
    ],
    cars: [
      { type: 'sports', color: 0xff2a6d, startX: 74.2, startZ: -44.2, yaw: -0.4, headlights: true },
    ],
    shots: [
      {
        duration: 5.8,
        timeOfDay: 22.0,
        weather: 'clear',
        camStart: [280, 22, 18],
        camEnd: [252, 10, -34],
        lookStart: [245, 4, 48],
        lookEnd: [220, 5, -38],
        fov: 54,
        titleCard: 'НОЧНОЙ ЗАЕЗД НЕОН-ДРАЙВ',
        titleSub: 'Уличная гонка за пропуска в порт',
        speaker: 'elena',
        speakerName: 'Елена Вега',
        speakerRole: 'Клуб «Мираж»',
        subtitle: 'По ночам набережную перекрывают стритрейсеры порта. Победишь на их круге — получишь пропуска на причалы и уважение местных.',
        actorCues: {
          elena: { pose: 'point', lookAt: 'mateo' },
          mateo: { pose: 'nod_agree', lookAt: 'elena' },
        },
      },
      {
        duration: 5.2,
        camStart: [73.4, 2.15, -45.0],
        camEnd: [72.0, 2.05, -46.4],
        lookStart: [70.2, 1.48, -46.8],
        lookEnd: [70.2, 1.48, -46.8],
        fov: 45,
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Водитель',
        subtitle: 'Ночной асфальт и хорошая резина — вот это по-нашему. Выезжаю на старт.',
        actorCues: {
          mateo: { pose: 'talk_emphatic', lookAt: 'elena' },
          elena: { pose: 'wave', lookAt: 'mateo' },
        },
      },
    ],
  },

  m6_intro: {
    id: 'm6_intro',
    chapterLabel: 'АКТ II • МИССИЯ 6',
    actors: [
      { id: 'viki', x: -58.0, z: 85.0, yaw: -0.4, defaultPose: 'phone_call' },
      { id: 'dima', x: -56.0, z: 83.4, yaw: 2.5, defaultPose: 'cross_arms' },
    ],
    cars: [
      { type: 'van', color: 0x1e3a5f, startX: LANDMARKS.policeImpoundVan.x, startZ: LANDMARKS.policeImpoundVan.z, yaw: 0, headlights: false },
      { type: 'police', color: 0x0f172a, startX: -78, startZ: 20, yaw: 0.4, headlights: true },
    ],
    shots: [
      {
        duration: 6.0,
        camStart: [-92, 19, 36],
        camEnd: [-70, 8, 26],
        lookStart: [-70, 3.5, 8],
        lookEnd: [-70, 2, 12],
        fov: 50,
        titleCard: 'АРХИВ ШТРАФСТОЯНКИ',
        titleSub: 'Депо инспектора Громова • Валлор-Айленд',
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        speakerRole: 'Аналитик',
        subtitle: 'Комиссар Громов загнал на штрафстоянку фургон с архивными папками и кассовыми книгами. Утром их собираются сжечь.',
        actorCues: {
          viki: { pose: 'talk_emphatic', lookAt: 'dima' },
          dima: { pose: 'cross_arms', lookAt: 'viki' },
        },
      },
      {
        duration: 5.5,
        camStart: [-54.2, 2.15, 86.8],
        camEnd: [-55.5, 2.05, 86.0],
        lookStart: [-57.6, 1.5, 84.8],
        lookEnd: [-57.2, 1.5, 84.4],
        fov: 44,
        speaker: 'dima',
        speakerName: 'Дима «Гаечный»',
        speakerRole: 'Гараж Морро-Сол',
        subtitle: 'Спокойно выгоняй фургон и вези прямо в мою «Перекраску» рядом с гаражом — перебьём номера, и патрули сразу потеряют след.',
        actorCues: {
          dima: { pose: 'point', lookAt: 'viki' },
          viki: { pose: 'nod_agree', lookAt: 'dima' },
        },
      },
    ],
  },

  m7_intro: {
    id: 'm7_intro',
    chapterLabel: 'АКТ II • КУЛЬМИНАЦИЯ',
    actors: [
      { id: 'danny', x: -70.0, z: -120.0, yaw: 0.0, defaultPose: 'talk_emphatic' },
      { id: 'mateo', x: -72.0, z: -119.0, yaw: 0.6, defaultPose: 'cross_arms', weapon: 'rifle' },
      { id: 'viki', x: -68.0, z: -119.0, yaw: -0.6, defaultPose: 'phone_call' },
    ],
    cars: [
      { type: 'suv', color: 0x111827, startX: -58, startZ: -112, yaw: Math.PI, headlights: true },
    ],
    shots: [
      {
        duration: 6.2,
        timeOfDay: 20.6,
        camStart: [-96, 20, -96],
        camEnd: [-70, 8.5, -103],
        lookStart: [-70, 9, -148],
        lookEnd: [-70, 6.5, -140],
        fov: 50,
        titleCard: 'СЕЙФ «САНТА-ВЕРА ФЕДЕРАЛ»',
        titleSub: 'Ячейка №01 • Главный банк центра',
        speaker: 'danny',
        speakerName: 'Дэнни «Кэш» Ковач',
        speakerRole: 'Организатор',
        subtitle: 'В первой ячейке лежат бумаги на все откаты мэрии и общак синдиката Красса. Забираем их — и у города появится шанс вздохнуть свободно.',
        actorCues: {
          danny: { pose: 'point', lookAt: 'mateo' },
          mateo: { pose: 'nod_agree', lookAt: 'danny' },
          viki: { pose: 'phone_call', lookAt: 'danny' },
        },
      },
      {
        duration: 5.8,
        camStart: [-73.2, 2.15, -115.6],
        camEnd: [-66.8, 2.15, -115.6],
        lookStart: [-70.0, 1.5, -119.6],
        lookEnd: [-70.0, 1.5, -119.6],
        fov: 45,
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        speakerRole: 'Взлом сейфа',
        subtitle: 'Мне понадобится 18 секунд у щитка сигнализации, чтобы открыть дверцу. Прикройте вход, а потом спокойно уходим на внедорожнике.',
        actorCues: {
          viki: { pose: 'talk_emphatic', lookAt: 'danny' },
          mateo: { pose: 'aim_standoff', weapon: 'rifle', lookAt: 'danny' },
          danny: { pose: 'nod_agree', lookAt: 'viki' },
        },
      },
    ],
  },

  m8_intro: {
    id: 'm8_intro',
    chapterLabel: 'АКТ III • ОБЛАВА',
    actors: [
      { id: 'mateo', x: -58.0, z: 85.0, yaw: 0.4, defaultPose: 'cross_arms' },
      { id: 'dima', x: -56.2, z: 84.0, yaw: -0.6, defaultPose: 'lean_cool' },
      { id: 'danny', x: -60.6, z: 88.4, yaw: -2.4, defaultPose: 'idle' },
    ],
    cars: [
      { type: 'suv', color: 0x0b0b12, startX: -46, startZ: 112, endX: -52, endZ: 96, yaw: Math.PI, headlights: true },
    ],
    shots: [
      {
        duration: 6.0,
        timeOfDay: 22.4,
        weather: 'rain',
        camStart: [-48, 8.5, 97],
        camEnd: [-54, 2.5, 89],
        lookStart: [-58, 1.8, 85],
        lookEnd: [-58, 1.5, 85.5],
        fov: 48,
        titleCard: 'АКТ III: ЦЕНА ПРЕДАТЕЛЬСТВА',
        titleSub: 'Ночной дождь в Морро-Сол',
        speaker: 'danny',
        speakerName: 'Дэнни «Кэш» Ковач',
        speakerRole: 'Признание',
        subtitle: 'Прости, Матео... Люди Красса вышли на мой старый телефон. Я пытался увести их в сторону, но они уже подъезжают к гаражу!',
        actorCues: {
          danny: { walkTo: [-59.3, 86.8], pose: 'talk_emphatic', lookAt: 'mateo' },
          mateo: { pose: 'cross_arms', lookAt: 'danny' },
          dima: { pose: 'point', lookAt: 'danny' },
        },
      },
      {
        duration: 5.4,
        camStart: [-61.5, 2.15, 85.5],
        camEnd: [-60.2, 2.05, 86.8],
        lookStart: [-57.6, 1.5, 85.0],
        lookEnd: [-57.0, 1.5, 84.4],
        fov: 45,
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Морро-Сол',
        subtitle: 'Поговорим потом, Дэнни! Вон фары за углом — прикроем мастерскую Димы и заберём их маршрутный лист.',
        actorCues: {
          mateo: { pose: 'aim_standoff', weapon: 'rifle', lookAt: 'danny' },
          dima: { pose: 'nod_agree', lookAt: 'mateo' },
          danny: { pose: 'aim_standoff', weapon: 'pistol', lookAt: 'mateo' },
        },
      },
    ],
  },

  m9_intro: {
    id: 'm9_intro',
    chapterLabel: 'АКТ III • МИССИЯ 9',
    actors: [
      { id: 'viki', x: 70.0, z: -48.0, yaw: 0.1, defaultPose: 'cross_arms' },
      { id: 'elena', x: 72.0, z: -47.0, yaw: -1.4, defaultPose: 'talk_emphatic' },
    ],
    cars: [
      { type: 'van', color: 0x374151, startX: 15, startZ: 292, yaw: Math.PI / 2, headlights: true },
    ],
    shots: [
      {
        duration: 6.2,
        timeOfDay: 19.6,
        weather: 'rain',
        camStart: [-26, 30, 242],
        camEnd: [60, 19, 266],
        lookStart: [10, 5, 294],
        lookEnd: [45, 6, 294],
        fov: 52,
        titleCard: 'СКЛАДЫ ПОРТА САН-ЛАЗАРО',
        titleSub: 'Ливень над южными причалами',
        speaker: 'elena',
        speakerName: 'Елена Вега',
        speakerRole: 'Клуб «Мираж»',
        subtitle: 'На город надвигается шторм, и Красс спешно грузит контрабанду и наличные в Порту Сан-Лазаро, чтобы скрыться морем.',
        actorCues: {
          elena: { pose: 'point', lookAt: 'viki' },
          viki: { pose: 'cross_arms', lookAt: 'elena' },
        },
      },
      {
        duration: 5.4,
        camStart: [72.6, 2.15, -44.2],
        camEnd: [71.2, 2.05, -45.4],
        lookStart: [70.2, 1.5, -47.8],
        lookEnd: [70.2, 1.5, -47.8],
        fov: 44,
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        speakerRole: 'Штурм доков',
        subtitle: 'Перекроем ему причалы — сожжём четыре склада с грузом, и ему придётся ехать через город по открытым дорогам.',
        actorCues: {
          viki: { pose: 'talk_emphatic', lookAt: 'elena' },
          elena: { pose: 'nod_agree', lookAt: 'viki' },
        },
      },
    ],
  },

  m10_intro: {
    id: 'm10_intro',
    chapterLabel: 'АКТ III • ГРАНД-ФИНАЛ',
    actors: [
      { id: 'mateo', x: -58.0, z: 85.0, yaw: 0.2, defaultPose: 'cross_arms' },
      { id: 'viki', x: -56.0, z: 85.4, yaw: -0.4, defaultPose: 'phone_call' },
      { id: 'danny', x: -60.0, z: 85.4, yaw: 0.6, defaultPose: 'lean_cool' },
    ],
    cars: [
      { type: 'boss', color: 0x0b0b12, startX: 92, startZ: 286, endX: 98, endZ: 295, yaw: 0.3, headlights: true },
      { type: 'sports', color: 0xfbbf24, startX: -54.0, startZ: 79.0, yaw: 0.15, headlights: true },
    ],
    shots: [
      {
        duration: 6.0,
        timeOfDay: 23.2,
        weather: 'storm',
        camStart: [78, 52, -18],
        camEnd: [36, 36, -34],
        lookStart: [0, 32, -70],
        lookEnd: [0, 26, -70],
        fov: 54,
        titleCard: 'ШТОРМ НАД САНТА-ВЕРОЙ',
        titleSub: 'Финальный рывок в порту',
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        speakerRole: 'Штаб',
        subtitle: 'Все документы уже у журналистов и прокуратуры! Остался последний шаг — Красс пытается вырваться из города через южные доки.',
        actorCues: {
          viki: { pose: 'talk_emphatic', lookAt: 'mateo' },
          mateo: { pose: 'nod_agree', lookAt: 'viki' },
          danny: { pose: 'cross_arms', lookAt: 'viki' },
        },
      },
      {
        duration: 5.8,
        camStart: [118, 16, 268],
        camEnd: [106, 7.5, 282],
        lookStart: [LANDMARKS.docksHelipad.x, 2.2, LANDMARKS.docksHelipad.z],
        lookEnd: [LANDMARKS.docksHelipad.x, 2.2, LANDMARKS.docksHelipad.z],
        fov: 48,
        speaker: 'krass',
        speakerName: 'Виктор Красс',
        speakerRole: 'Глава Синдиката',
        subtitle: 'Думали, пара папок остановит меня?! Мой бронированный «Цербер» уже на пути к катеру в порту. Попробуйте догнать!',
      },
      {
        duration: 5.4,
        camStart: [-58.0, 2.25, 90.2],
        camEnd: [-58.0, 2.05, 88.2],
        lookStart: [-58.0, 1.5, 85.2],
        lookEnd: [-58.0, 1.5, 85.2],
        fov: 45,
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Троица Санта-Веры',
        subtitle: 'Без лишнего пафоса — просто закончим то, что начали в Морро-Сол. Поехали!',
        actorCues: {
          mateo: { pose: 'point', lookAt: 'danny' },
          viki: { pose: 'nod_agree', lookAt: 'mateo' },
          danny: { pose: 'nod_agree', lookAt: 'mateo' },
        },
      },
    ],
  },

  epilogue_sunrise: {
    id: 'epilogue_sunrise',
    chapterLabel: 'ЭПИЛОГ • НОВАЯ САНТА-ВЕРА',
    actors: [
      { id: 'mateo', x: 306, z: 0, yaw: Math.PI / 2, defaultPose: 'lean_cool' },
      { id: 'viki', x: 306, z: -2.2, yaw: Math.PI / 2, defaultPose: 'cross_arms' },
      { id: 'danny', x: 306, z: 2.2, yaw: Math.PI / 2, defaultPose: 'lean_cool' },
    ],
    cars: [
      { type: 'hovercar', color: 0xfbbf24, startX: 298, startZ: 0, yaw: Math.PI / 2, headlights: false },
    ],
    shots: [
      {
        duration: 6.4,
        timeOfDay: 6.4,
        weather: 'clear',
        camStart: [315, 2.4, 7.5],
        camEnd: [317, 4.2, -9.5],
        lookStart: [306, 1.5, 0],
        lookEnd: [358, 5, 0],
        fov: 48,
        titleCard: 'РАССВЕТ НАД САНТА-ВЕРОЙ',
        titleSub: 'Спокойное утро после бури',
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        speakerRole: 'Эпилог',
        subtitle: 'Шторм ушёл в океан. Красс остановлен, комиссар Громов отстранён, а лавки в Морро-Сол снова открыты без поборов.',
        actorCues: {
          viki: { pose: 'talk_emphatic', lookAt: 'mateo' },
          mateo: { pose: 'nod_agree', lookAt: 'viki' },
          danny: { pose: 'lean_cool', lookAt: 'viki' },
        },
      },
      {
        duration: 6.4,
        timeOfDay: 7.2,
        camStart: [362, 20, 26],
        camEnd: [406, 44, -46],
        lookStart: [300, 8, 0],
        lookEnd: [120, 24, -30],
        fov: 54,
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Эпилог',
        subtitle: 'Морро-Сол выстоял, гараж Димы работает, а впереди — целый город, аэропорт, трасса и свободная жизнь.',
        actorCues: {
          mateo: { pose: 'wave' },
          viki: { pose: 'lean_cool' },
          danny: { pose: 'wave' },
        },
      },
    ],
  },
};

interface StagedCutsceneActor {
  id: CharacterId;
  rig: CharacterRig;
  x: number;
  z: number;
  yaw: number;
  defaultPose: IdlePose;
}

interface StagedCutsceneCar {
  rig: VehicleRig;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  yaw: number;
  wheelSpin: number;
}

export class CutsceneManager {
  public active = false;
  private current: CutsceneDef | null = null;
  private shotIdx = 0;
  private shotElapsed = 0;
  private stagedActors: StagedCutsceneActor[] = [];
  private stagedCars: StagedCutsceneCar[] = [];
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

    // Stage 3D actors with full skeletal rigs & weapons
    if (def.actors) {
      for (let i = 0; i < def.actors.length; i++) {
        const a = def.actors[i];
        const rig = createCharacterMesh(mapCharToAppearance(a.id), i + 5);
        rig.root.position.set(a.x, 0, a.z);
        rig.root.rotation.y = a.yaw;
        rig.setWeapon(a.weapon ?? 'fists');
        this.scene.add(rig.root);
        this.stagedActors.push({
          id: a.id,
          rig,
          x: a.x,
          z: a.z,
          yaw: a.yaw,
          defaultPose: (a.defaultPose as IdlePose) ?? 'idle',
        });
      }
    }

    // Stage 3D showcase/moving background cars for grounded cinematic life!
    if (def.cars) {
      for (const c of def.cars) {
        const rig = createVehicleMesh(c.type, c.color);
        rig.root.position.set(c.startX, 0, c.startZ);
        rig.root.rotation.y = c.yaw;
        for (const hl of rig.headlights) {
          hl.emissiveIntensity = c.headlights ? 2.8 : 0.4;
        }
        if (rig.headlightBeams) {
          rig.headlightBeams.visible = Boolean(c.headlights);
        }
        this.scene.add(rig.root);
        this.stagedCars.push({
          rig,
          startX: c.startX,
          startZ: c.startZ,
          endX: c.endX ?? c.startX,
          endZ: c.endZ ?? c.startZ,
          yaw: c.yaw,
          wheelSpin: 0,
        });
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
    if (shot.actorCues) {
      for (const st of this.stagedActors) {
        const cue = shot.actorCues[st.id];
        if (cue?.weapon) {
          st.rig.setWeapon(cue.weapon);
        }
      }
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
    for (const a of this.stagedActors) {
      this.scene.remove(a.rig.root);
    }
    this.stagedActors = [];
    for (const c of this.stagedCars) {
      this.scene.remove(c.rig.root);
    }
    this.stagedCars = [];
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

    // Subtle organic cinema handheld breathing
    const breathX = Math.sin(elapsed * 0.85) * 0.032;
    const breathY = Math.cos(elapsed * 1.15) * 0.025;

    const cx = THREE.MathUtils.lerp(activeShot.camStart[0], activeShot.camEnd[0], smoothT) + breathX;
    const cy = THREE.MathUtils.lerp(activeShot.camStart[1], activeShot.camEnd[1], smoothT) + breathY;
    const cz = THREE.MathUtils.lerp(activeShot.camStart[2], activeShot.camEnd[2], smoothT);

    const lx = THREE.MathUtils.lerp(activeShot.lookStart[0], activeShot.lookEnd[0], smoothT);
    const ly = THREE.MathUtils.lerp(activeShot.lookStart[1], activeShot.lookEnd[1], smoothT);
    const lz = THREE.MathUtils.lerp(activeShot.lookStart[2], activeShot.lookEnd[2], smoothT);

    camera.position.set(cx, cy, cz);
    camera.lookAt(lx, ly, lz);
    const targetFov = activeShot.fov ?? 52;
    if (Math.abs(camera.fov - targetFov) > 0.1) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 4.5));
      camera.updateProjectionMatrix();
    }

    // Animate staged 3D cars smoothly across scene
    const totalProgress = (this.shotIdx + t) / Math.max(1, this.current.shots.length);
    for (const c of this.stagedCars) {
      const dist = Math.hypot(c.endX - c.startX, c.endZ - c.startZ);
      if (dist > 0.2) {
        const nx = THREE.MathUtils.lerp(c.startX, c.endX, totalProgress);
        const nz = THREE.MathUtils.lerp(c.startZ, c.endZ, totalProgress);
        c.rig.root.position.set(nx, 0, nz);
        c.wheelSpin += dt * 11;
        for (const w of c.rig.wheels) {
          w.rotation.x = c.wheelSpin;
        }
      }
    }

    // Rich skeletal acting & walking choreography for EVERY staged 3D actor!
    for (const a of this.stagedActors) {
      const cue: CutsceneActorCue | undefined = activeShot.actorCues?.[a.id];
      let walkSpeed = 0;

      // 1. Walk smoothly toward choreographed mark if assigned
      if (cue?.walkTo) {
        const dx = cue.walkTo[0] - a.x;
        const dz = cue.walkTo[1] - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.12) {
          const stepSpd = 2.6;
          const step = Math.min(dist, stepSpd * dt);
          a.x += (dx / dist) * step;
          a.z += (dz / dist) * step;
          const walkYaw = Math.atan2(dx, dz);
          a.yaw += normalizeAngle(walkYaw - a.yaw) * Math.min(1, dt * 8);
          walkSpeed = stepSpd;
        }
      }

      // 2. Natural eye-contact turning toward target actor or current speaker!
      if (walkSpeed < 0.1) {
        let targetYaw = cue?.yaw ?? a.yaw;
        const lookTargetId = cue?.lookAt ?? (activeShot.speaker && activeShot.speaker !== a.id ? activeShot.speaker : undefined);
        if (lookTargetId) {
          const other = this.stagedActors.find((o) => o.id === lookTargetId);
          if (other) {
            targetYaw = Math.atan2(other.x - a.x, other.z - a.z);
          }
        }
        a.yaw += normalizeAngle(targetYaw - a.yaw) * Math.min(1, dt * 4.5);
      }

      // 3. Choose expressive acting pose: explicit cue > active speaker > natural listener!
      let pose: IdlePose = a.defaultPose;
      if (cue?.pose) {
        pose = cue.pose as IdlePose;
      } else if (activeShot.speaker === a.id) {
        pose = 'talk_emphatic';
      } else if (activeShot.speaker) {
        pose = a.defaultPose === 'idle' ? 'nod_agree' : a.defaultPose;
      }

      const aiming = pose === 'aim_standoff';
      a.rig.root.position.set(a.x, 0, a.z);
      a.rig.root.rotation.y = a.yaw;
      a.rig.animate(dt, walkSpeed, aiming, 0, pose, t);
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
